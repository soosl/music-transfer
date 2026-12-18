import { Innertube, Log, YTNodes } from "youtubei.js";
import { type Song, type Match } from "../../../shared/music.js";
import { ensure, Stop } from "../../utils/errors.js";
import { hash } from "../../utils/hash.js";
import { read, save } from "../../storage/files.js";
import { norm } from "../../domain/matching/normalize.js";
import { decide } from "../../domain/matching/rank.js";
import { setTimeout as sleep } from "node:timers/promises";
Log.setLevel(Log.Level.NONE);
let client: Innertube | undefined;
export async function search(query: string, cache = true): Promise<Song[]> {
  const key = "cache/" + hash(query) + ".json";
  const hit = cache && read<Song[] | null>(key, null);
  if (hit) return hit;
  for (let n = 0; n < 4; n++) {
    try {
      await sleep(550 + Math.random() * 250);
      client ??= await Innertube.create({
        retrieve_player: false,
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(25000) }),
      });
      const result = await client.music.search(query, { type: "song" });
      const shelves = result.contents?.filterType(YTNodes.MusicShelf);
      const songs: Song[] = [];
      for (const shelf of shelves ?? [])
        for (const item of shelf.contents) {
          if (
            !item.is(YTNodes.MusicResponsiveListItem) ||
            item.item_type !== "song" ||
            !item.title ||
            !item.id
          )
            continue;
          songs.push({
            id: item.id,
            title: item.title,
            artists: item.artists?.map((a) => a.name) ?? [],
            album: item.album?.name,
            seconds: item.duration?.seconds,
            url: "https://music.youtube.com/watch?v=" + item.id,
          });
        }
      ensure(
        songs.length || result.message,
        "Формат поиска YouTube Music изменился",
      );
      if (cache) save(key, songs);
      return songs;
    } catch (e) {
      if (e instanceof Stop) throw e;
      if (/429|403|401/.test(String(e)))
        throw new Stop("YouTube Music ограничил поиск. Повтори позже.");
      await sleep(1000 * 2 ** n);
    }
  }
  throw new Stop("Поиск YouTube Music недоступен. Повтори match позже.");
}
export async function find(t: Song) {
  if (!t.title) return decide(t, []);
  const q = [...t.artists, t.title, t.version].filter(Boolean).join(" ");
  const results = await search(q);
  if (decide(t, results).status !== "found") {
    const alt = t.isrc || (t.album ? q + " " + t.album : norm(q));
    if (alt !== q && alt) results.push(...(await search(alt)));
  }
  return decide(t, [...new Map(results.map((x) => [x.id, x])).values()]);
}

// A recording can be credited to fewer performers in the catalog.
// Simplify only the query, retaining every original field for ranking.
export async function retryMissing(t: Song, previous: Match): Promise<Match> {
  if (previous.status !== "missing" || previous.selected || !t.title)
    return previous;
  const query = [t.title, t.artists[0]].filter(Boolean).join(" ");
  const more = await search(query);
  const candidates = [
    ...new Map([...previous.choices, ...more].map((x) => [x.id, x])).values(),
  ];
  return decide(t, candidates);
}
