import {
  type Song,
  type Candidate,
  type Match,
} from "../../../shared/music.js";
import { tags, SCORE } from "./constants.js";
import { norm, similarity } from "./normalize.js";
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
    !!(delta && delta > SCORE.maxDelta) ||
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
  if (!best || best.score < SCORE.minimum)
    return { status: "missing", choices };
  if (
    best.score >= SCORE.automatic &&
    (!next || best.score - next.score >= SCORE.gap)
  )
    return { status: "found", choices, selected: best.id };
  return { status: "review", choices };
}
