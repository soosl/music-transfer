import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { budget, channel, pages, yt, Rejected } from "./google.js";
import {
  ensure,
  read,
  save,
  log,
  progress,
  type Matches,
  type Collection,
  type Options,
  type Song,
} from "./core.js";
type Target = {
  id?: string;
  marker: string;
  items: string[];
  pending?: string[];
  creating?: boolean;
};
export type State = {
  channel?: string;
  ratings: Record<string, "existing" | "added" | "dislike" | "pending">;
  targets: Record<string, Target>;
  options?: Options;
};
export function state(dir: string): State {
  return read(dir + "state.json", { ratings: {}, targets: {} });
}
export function plan(c: Collection, tracks: Song[], m: Matches, o: Options) {
  const allowed = new Set(tracks.map((t) => t.id));
  const ids = (items: { id: string }[]) => [
    ...new Set(
      items
        .filter((t) => allowed.has(t.id))
        .map((t) => m[t.id]?.selected)
        .filter((v): v is string => !!v),
    ),
  ];
  const lists =
    o.backup === false
      ? []
      : [{ key: "backup", title: "Яндекс Музыка — импорт", ids: ids(tracks) }];
  if (o.lists)
    for (const p of c.lists) {
      const ordered = p.items
        .filter((e) => allowed.has(e.id))
        .map((e) => m[e.id]?.selected)
        .filter((id): id is string => !!id);
      if (ordered.length || (!p.items.length && !o.limit))
        lists.push({ key: p.key, title: p.title, ids: ordered });
    }
  return { likes: o.likes ? ids(c.likes) : [], lists };
}
const equal = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);
export function additions(current: string[], desired: string[]) {
  // Match occurrences from left to right so deliberate repeats keep their positions.
  let cursor = 0;
  const missing = desired.flatMap((id, position) => {
    if (current[cursor] === id) {
      cursor++;
      return [];
    }
    return [{ id, position }];
  });
  ensure(
    cursor === current.length,
    "Изменился порядок или состав. Остановлено для проверки.",
  );
  return missing;
}
export async function transfer(
  dir: string,
  p: ReturnType<typeof plan>,
  o: Options,
  verify = false,
) {
  const s = state(dir),
    commit = () => save(dir + "state.json", s);
  const user = await channel();
  ensure(!s.channel || s.channel === user, "Изменился канал Google");
  if (!verify) {
    s.channel = user;
    s.options = o;
    commit();
  }
  const mine = !p.lists.length
    ? []
    : await pages("playlists", {
        mine: "true",
        part: "id,snippet,status",
      });
  for (let i = 0; i < p.likes.length; i += 25) {
    const ids = p.likes.slice(i, i + 25);
    const ratings = await yt("videos/getRating", { id: ids.join(",") });
    for (const id of ids) {
      const rating = ratings.items?.find((x: any) => x.videoId === id)?.rating;
      if (verify) {
        ensure(
          rating === "like" ||
            (rating === "dislike" && s.ratings[id] === "dislike"),
          "Лайк не подтверждён " + id,
        );
        continue;
      }
      const previous = s.ratings[id];
      if (rating === "like")
        s.ratings[id] =
          previous === "pending" || previous === "added" ? "added" : "existing";
      else if (rating === "dislike") s.ratings[id] = "dislike";
      else {
        ensure(
          rating === "none" && (!previous || previous === "pending"),
          "Оценка изменилась или недоступна " + id,
        );
        reserveWrite();
        s.ratings[id] = "pending";
        commit();
        // Never treat a 204 as proof of a personal rating.
        for (let attempt = 0; attempt < 2; attempt++) {
          reserveWrite();
          await yt("videos/rate", { id, rating: "like" }, null);
          await delay(800 * 2 ** attempt);
          const actual = await ratingOf(id);
          if (actual === "like") {
            s.ratings[id] = "added";
            break;
          }
          ensure(actual === "none", "Оценка недоступна или изменена " + id);
          if (!attempt) {
            await delay(2600);
            const again = await ratingOf(id);
            if (again === "like") {
              s.ratings[id] = "added";
              break;
            }
            ensure(again === "none", "Оценка изменилась " + id);
          }
        }
        ensure(s.ratings[id] === "added", "Лайк не подтверждён " + id);
      }
      commit();
    }
    progress(Math.min(i + 25, p.likes.length), p.likes.length);
  }
  for (const list of p.lists) {
    if (!list.ids.length && (list.key === "backup" || !list.title)) continue;
    const target = (s.targets[list.key] ??= {
      marker: "music-transfer " + randomUUID(),
      items: [],
    });
    const matches = mine.filter((r) => r.snippet.description === target.marker);
    if (target.id || target.creating) {
      ensure(
        matches.length === 1 &&
          matches[0].status.privacyStatus === "private" &&
          matches[0].snippet.title === list.title &&
          (!target.id || target.id === matches[0].id),
        "Приватный плейлист не подтверждён. Проверь маркер " + target.marker,
      );
      target.id = matches[0].id;
    } else {
      ensure(!verify, "Плейлист ещё не создан");
      commit();
      reserveWrite();
      const created = await yt(
        "playlists",
        { part: "snippet,status" },
        {
          snippet: { title: list.title, description: target.marker },
          status: { privacyStatus: "private" },
        },
        () => {
          target.creating = true;
          commit();
        },
      ).catch((error) => {
        if (error instanceof Rejected) {
          target.creating = false;
          commit();
        }
        throw error;
      });
      ensure(created.id, "Нет ID созданного плейлиста");
      target.id = created.id;
    }
    ensure(target.id, "Нет плейлиста");
    if (!verify) commit();
    console.log("https://music.youtube.com/playlist?list=" + target.id);
    const remote = await readPlaylist(target.id, target.items.length === 0);
    if (verify) {
      ensure(equal(remote, list.ids), "Проверь состав " + list.key);
      continue;
    }
    if (target.pending && equal(remote, target.pending)) target.items = remote;
    ensure(
      equal(remote, target.items),
      "Плейлист изменился извне. Запись остановлена.",
    );
    target.pending = undefined;
    commit();
    for (const { id, position } of additions(remote, list.ids)) {
      reserveWrite();
      target.pending = target.items.toSpliced(position, 0, id);
      commit();
      for (let attempt = 0; ; attempt++) {
        try {
          await yt(
            "playlistItems",
            { part: "snippet" },
            {
              snippet: {
                playlistId: target.id,
                ...(position < target.items.length ? { position } : {}),
                resourceId: { kind: "youtube#video", videoId: id },
              },
            },
          );
          break;
        } catch (e) {
          if (
            !(e instanceof Rejected) ||
            !e.message.includes("HTTP 409") ||
            attempt >= 3
          )
            throw e;
          await delay(2000 * 2 ** attempt);
          const now = await readPlaylist(target.id, false);
          if (equal(now, target.pending)) break;
          ensure(
            equal(now, target.items),
            "Состав плейлиста изменился после конфликта",
          );
          log("Конфликт вставки. Состав сверен, повтор " + (attempt + 1));
        }
      }
      target.items = target.pending;
      target.pending = undefined;
      commit();
      progress(target.items.length, list.ids.length);
    }
    ensure(
      equal(await readPlaylist(target.id, false), list.ids),
      "Не подтверждён порядок " + list.key,
    );
    log("Синхронизирован " + list.key + " — " + target.items.length);
  }
  if (verify)
    log(
      "Оценки и порядок подтверждены YouTube Data API. Проверь отображение в YouTube Music вручную.",
    );
}

async function ratingOf(id: string) {
  const data = await yt("videos/getRating", { id });
  return data.items?.find((x: any) => x.videoId === id)?.rating;
}
async function readPlaylist(
  playlistId: string,
  fresh: boolean,
): Promise<string[]> {
  for (let n = 0; ; n++) {
    try {
      return (
        await pages("playlistItems", { playlistId, part: "snippet" })
      ).map((x) => String(x.snippet.resourceId.videoId));
    } catch (e) {
      if (
        !fresh ||
        n >= 4 ||
        !(e instanceof Rejected) ||
        !e.message.includes("404 playlistNotFound")
      )
        throw e;
      await delay(1000 * 2 ** n);
    }
  }
}

function reserveWrite() {
  ensure(
    budget().remaining >= 100,
    "Остаток бюджета зарезервирован для проверок. Повтори resume после обновления квоты.",
  );
}

type Plan = ReturnType<typeof plan>;
export function stages(p: Plan): Plan[] {
  return [
    ...(p.likes.length ? [{ likes: p.likes, lists: [] }] : []),
    ...p.lists
      .filter((l) => l.key !== "backup")
      .map((l) => ({ likes: [], lists: [l] })),
    ...p.lists
      .filter((l) => l.key === "backup" && l.ids.length)
      .map((l) => ({ likes: [], lists: [l] })),
  ];
}
export function remainingWork(p: Plan, s: State) {
  const likes = p.likes.filter(
    (id) => !s.ratings[id] || s.ratings[id] === "pending",
  ).length;
  const lists = p.lists.filter((l) => l.key !== "backup" || l.ids.length);
  const creations = lists.filter((l) => !s.targets[l.key]?.id).length;
  const missing = (backup: boolean) =>
    lists
      .filter((l) => (l.key === "backup") === backup)
      .reduce(
        (n, l) => n + additions(s.targets[l.key]?.items ?? [], l.ids).length,
        0,
      );
  const playlistItems = missing(false),
    backupItems = missing(true);
  return {
    likes,
    creations,
    playlistItems,
    backupItems,
    writeUnits: 50 * (likes + creations + playlistItems + backupItems),
  };
}
export async function migrate(dir: string, p: Plan, o: Options) {
  for (const stage of stages(p)) {
    log("Этап — " + (stage.lists[0]?.key ?? "лайки"));
    await transfer(dir, stage, o);
    if (stage.likes.length) await transfer(dir, stage, o, true);
  }
  await transfer(dir, p, o, true);
}
