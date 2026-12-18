import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { Client } from "@dvxch/yandex-music";
import {
  type Song,
  type Entry,
  type List,
  type Collection,
} from "../../../shared/music.js";
import { ensure } from "../../utils/errors.js";
import { hash } from "../../utils/hash.js";
import { read, save, csv } from "../../storage/files.js";
import { log, progress } from "../../utils/log.js";
type Raw = Record<string, any>;
function rows(x: unknown): Raw[] {
  ensure(Array.isArray(x), "Яндекс вернул неполный список");
  return x;
}
function entry(x: Raw): Entry {
  const id = x.id ?? x.track?.id;
  ensure(id != null, "У трека нет ID");
  return { id: String(id), added: x.timestamp ?? x.created ?? x.addedAt };
}
export function song(x: Raw, albumId?: number): Song {
  const a = x.albums?.find((v: Raw) => v.id == albumId) ?? x.albums?.[0];
  return {
    id: String(x.id),
    title: x.title ?? "",
    artists: (x.artists ?? []).map((v: Raw) => v.name).filter(Boolean),
    album: a?.title,
    seconds: x.durationMs ? x.durationMs / 1000 : undefined,
    year: a?.year ?? x.year,
    isrc: x.isrc,
    version: x.version,
    url:
      "https://music.yandex.ru/" +
      (a?.id ? "album/" + a.id + "/" : "") +
      "track/" +
      encodeURIComponent(x.id),
  };
}
export async function source(full = false) {
  const token =
    process.env.YANDEX_TOKEN ||
    (existsSync("data/ym.token") &&
      readFileSync("data/ym.token", "utf8").trim());
  ensure(token, "Нет авторизации Яндекса. Выполни node cli/login.mjs");
  const api = new Client({ token });
  const get = async (path: string): Promise<any> =>
    api.request.get(api.baseUrl + path);
  const status = await get("/account/status");
  const uid = String(status?.account?.uid);
  ensure(
    /^\d+$/.test(uid) && Number(uid) > 0,
    "Яндекс не подтвердил аккаунт. Повтори node cli/login.mjs",
  );
  const root = "/users/" + uid;
  const [a, b] = await Promise.allSettled([
    get(root + "/likes/tracks"),
    get(root + "/playlists/list"),
  ]);
  for (const [name, r] of [
    ["Лайки", a],
    ["Плейлисты", b],
  ] as const) {
    const arr =
      r.status === "fulfilled"
        ? name === "Лайки"
          ? r.value?.library?.tracks
          : r.value
        : null;
    log(
      name +
        " Яндекса — " +
        (Array.isArray(arr) ? arr.length : "нет доступа или изменился формат"),
    );
  }
  ensure(
    a.status === "fulfilled" && b.status === "fulfilled",
    "Проверь права и авторизацию Яндекса",
  );
  const liked = rows(a.value?.library?.tracks),
    playlists = rows(b.value);
  const expected = playlists.find((p) => String(p.kind) === "3")?.trackCount;
  ensure(
    expected == null || expected === liked.length,
    "Число лайков не совпало со счётчиком плейлиста Яндекса",
  );
  if (!full) return;
  const active = read("active.json", { dir: "" });
  ensure(
    !active.dir || !existsSync("data/" + active.dir + "state.json"),
    "Импорт уже начат. Используй resume для активной копии.",
  );
  const albums = rows(await get(root + "/likes/albums?rich=true")),
    artists = rows(await get(root + "/likes/artists?with-timestamps=true"));
  const lists: List[] = [],
    details: Raw[] = [],
    info = new Map<string, Raw>(),
    refs = new Map<string, Raw>();
  function collect(x: Raw) {
    const e = entry(x);
    if (!refs.has(e.id)) refs.set(e.id, x);
    if (x.track?.title) info.set(e.id, x.track);
    return e;
  }
  const likes = liked.map(collect);
  const saved = rows(await get(root + "/likes/playlists"));
  const sources = playlists.map((p) => ({ p, owner: uid, own: true }));
  for (const item of saved) {
    const p = item.playlist;
    const owner = String(p?.uid ?? p?.owner?.uid);
    ensure(
      p && /^\d+$/.test(owner),
      "Неизвестный владелец сохранённого плейлиста",
    );
    if (
      !sources.some(
        (x) => x.owner === owner && String(x.p.kind) === String(p.kind),
      )
    )
      sources.push({ p, owner, own: false });
  }
  for (const { p, owner, own } of sources) {
    if (
      (own && String(p.kind) === "3") ||
      (p.owner?.uid != null && String(p.owner.uid) !== owner)
    )
      continue;
    ensure(p.kind != null, "Неизвестный плейлист");
    const d = await get(
      "/users/" + owner + "/playlists/" + encodeURIComponent(p.kind),
    );
    const tracks = rows(d.tracks ?? (d.trackCount === 0 ? [] : null));
    ensure(
      d.trackCount == null || tracks.length === d.trackCount,
      "Неполный плейлист " + p.kind,
    );
    details.push(d);
    lists.push({
      key: own ? "p" + p.kind : "saved-" + owner + "-" + p.kind,
      title: d.title ?? p.title,
      items: tracks.map(collect),
    });
    log("Экспорт " + p.kind + " — " + tracks.length);
  }
  const checkpoint =
    "cache/export-" + hash({ uid, refs: [...refs.keys()] }) + "-";
  const ids = [...refs.keys()],
    metadata: Raw[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100).map((id) => {
      const aid = refs.get(id)?.albumId;
      return aid ? id + ":" + aid : id;
    });
    const key = checkpoint + hash(batch) + ".json";
    const result = rows(
      read(key, null) ??
        (await api.request.send("POST", api.baseUrl + "/tracks", {
          form: { "track-ids": batch, "with-positions": "true" },
          retry: true,
        })),
    );
    save(key, result);
    for (const x of result) {
      if (x?.title) info.set(String(x.id), x);
    }
    metadata.push(...result);
    progress(Math.min(i + 100, ids.length), ids.length);
  }
  const tracks = ids.map((id) =>
    song(info.get(id) ?? { id }, refs.get(id)?.albumId),
  );
  const c: Collection = { uid, tracks, likes, lists, albums, artists };
  const dir = "backups/" + new Date().toISOString().replaceAll(":", "-") + "/";
  mkdirSync("data/" + dir, { recursive: true, mode: 0o700 });
  save(dir + "raw.json", {
    likes: a.value,
    playlists,
    saved,
    details,
    metadata,
    albums,
    artists,
  });
  save(dir + "collection.json", c);
  csv(dir + "tracks.csv", [
    [
      "id",
      "title",
      "artists",
      "album",
      "seconds",
      "year",
      "isrc",
      "version",
      "url",
    ],
    ...tracks.map((t) => [
      t.id,
      t.title,
      t.artists.join(" | "),
      t.album,
      t.seconds,
      t.year,
      t.isrc,
      t.version,
      t.url,
    ]),
  ]);
  csv(dir + "entries.csv", [
    ["key", "title", "position", "id", "added"],
    ...[
      { key: "likes", title: "Мне нравится", items: likes },
      ...lists,
    ].flatMap((p) =>
      p.items.length
        ? p.items.map((e, i) => [p.key, p.title, i + 1, e.id, e.added])
        : [[p.key, p.title]],
    ),
  ]);
  for (const [key, data] of Object.entries({ albums, artists }))
    csv(dir + key + ".csv", [
      ["id", "name", "added", "youtubeMusicSearch", "json"],
      ...data.map((x) => {
        const v = x.album ?? x.artist ?? x;
        const q = [
          v.title ?? v.name,
          ...(v.artists ?? []).map((a: Raw) => a.name),
        ]
          .filter(Boolean)
          .join(" ");
        return [
          v.id,
          v.title ?? v.name,
          x.timestamp,
          q
            ? "https://music.youtube.com/search?q=" + encodeURIComponent(q)
            : "",
          JSON.stringify(x),
        ];
      }),
    ]);
  save("active.json", { dir, digest: hash(c) });
  log(
    "Бэкап data/" +
      dir +
      " — треков " +
      tracks.length +
      ", без названия " +
      tracks.filter((t) => !t.title).length +
      ", альбомов " +
      albums.length +
      ", исполнителей " +
      artists.length,
  );
}
