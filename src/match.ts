import { Innertube, Log, YTNodes } from "youtubei.js";
import { setTimeout as sleep } from "node:timers/promises";
import {
  ensure,
  hash,
  read,
  save,
  Stop,
  type Song,
  type Candidate,
  type Match,
} from "./core.js";
Log.setLevel(Log.Level.NONE);
const letters =
  "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya".split(
    " ",
  );
export function norm(s = "") {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(
      /[а-яё]/g,
      (x) => letters["абвгдеёжзийклмнопрстуфхцчшщъыьэюя".indexOf(x)],
    )
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function similarity(a: string, b: string) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (
    a.replaceAll("j", "y") === b.replaceAll("j", "y") &&
    /[aeiou][jy]/.test(a)
  )
    return 0.96;
  const words = new Set(a.split(" ")),
    other = new Set(b.split(" "));
  return (
    (2 * [...words].filter((x) => other.has(x)).length) /
    (words.size + other.size)
  );
}
const tags = [
  /cover|kaver|tribute/,
  /karaoke|minusovka/,
  /slowed|slow version|zamedlenn\w*/,
  /sped up|speed up|nightcore|uskorenn\w*/,
  /live|kontsert\w*|concert|layv|zhivoy/,
  /remix|remiks|mix|mixed|mashup|bootleg/,
  /remaster(?:ed)?|remastering/,
  /acoustic|akustika|akustichesk\w*/,
  /instrumental/,
  /demo/,
  /radio edit|extended|edit/,
  /reverb/,
  /clean|censored/,
  /re recorded|taylor s version|taylors version/,
];
function parts(t: Song) {
  const raw = norm(t.title + " " + (t.version ?? ""));
  const [base, ...guests] = raw.split(/\b(?:feat|ft|featuring)\b/);
  const versions = tags
    .map((re) =>
      new RegExp("\\b(?:" + re.source + ")\\b").test(raw + " " + norm(t.album)),
    )
    .map(Number)
    .join("");
  return {
    versions,
    title: base.trim(),
    artists: norm([...t.artists, ...guests].join(" "))
      .replace(/\b(feat|ft|featuring)\b/g, " ")
      .replace(/ +/g, " ")
      .trim(),
  };
}
export function rank(a: Song, b: Song): Candidate {
  const x = parts(a),
    y = parts(b);
  const title = similarity(x.title, y.title),
    artist = similarity(x.artists, y.artists);
  const delta =
    a.seconds && b.seconds ? Math.abs(a.seconds - b.seconds) : undefined;
  const codes = !!(a.isrc && b.isrc),
    same = codes && norm(a.isrc) === norm(b.isrc);
  const blocked =
    (artist === 0 && !!x.artists && !!y.artists && !same) ||
    (/\bremaster(ed)?\b/.test(norm(b.album)) &&
      !/\bremaster(ed)?\b/.test(norm(a.album + " " + x.title))) ||
    x.versions !== y.versions ||
    (codes && !same) ||
    !!(delta && delta > 12) ||
    (/\b(karaoke|tribute|covers?)\b/.test(norm(b.album + " " + y.artists)) &&
      !/\b(karaoke|tribute|covers?)\b/.test(
        norm(a.album + " " + x.artists + " " + x.title),
      ));
  let score =
    42 * title +
    33 * artist +
    10 * similarity(norm(a.album), norm(b.album)) +
    (delta === undefined
      ? 0
      : delta <= 2
        ? 15
        : delta <= 5
          ? 11
          : delta <= 9
            ? 4
            : 0);
  if (same) score += 15;
  if (title < 1 || artist < 1 || (!same && (delta === undefined || delta > 5)))
    score = Math.min(score, 88);
  return {
    ...b,
    blocked,
    score: Math.min(blocked ? 49 : 100, Math.round(score)),
  };
}
export function decide(a: Song, items: Song[]): Match {
  const choices = items
    .map((t) => rank(a, t))
    .sort((a, b) => b.score - a.score);
  const [best, next] = choices;
  if (!best || best.score < 50) return { status: "missing", choices };
  if (best.score >= 91 && (!next || best.score - next.score >= 5))
    return { status: "found", choices, selected: best.id };
  return { status: "review", choices };
}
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
