import { existsSync, readFileSync } from "node:fs";
import { hash } from "../utils/hash.js";
import { type Plan } from "../transfer/plan.js";
import { type State } from "../transfer/state.js";
import { type Matches, type Song } from "../../shared/music.js";
import { type View, type QueueRow } from "../../shared/api.js";
import { active } from "../storage/active.js";
export const cliBase = (process.env.CLI_DATA_DIR || "../data") + "/";
// Only these files are ever read in the parent project. Never use its paths with save().
export function monitor(): View["cli"] {
  const base = cliBase,
    a = active(base);
  if (!a) return null;
  const get = (key: string) => {
    const f = base + a.dir + key + ".json";
    return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  };
  const p: Plan | null = get("plan"),
    s: State | null = get("state");
  if (!p || !s) return null;
  const m: Matches = get("matches") ?? {},
    byId = new Map<string, Song>();
  for (const t of a.c.tracks) {
    const id = m[t.id]?.selected;
    if (id && !byId.has(id)) byId.set(id, t);
  }
  const rows: QueueRow[] = p.likes.map((id: string) => {
    const t = byId.get(id);
    return {
      id,
      title: t?.title || id,
      artist: t?.artists.join(", "),
      seconds: t?.seconds,
      status: s.ratings[id] || "todo",
    };
  });
  const done = rows.filter((r) =>
    ["existing", "added", "dislike"].includes(r.status),
  ).length;
  const pending = rows.length - done;
  const blocked =
    !!pending ||
    p.lists.some(
      (l) =>
        !s.targets[l.key]?.id || hash(s.targets[l.key].items) !== hash(l.ids),
    );
  return { rows, done, pending, blocked };
}
