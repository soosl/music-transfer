import {
  type Song,
  type Collection,
  type Matches,
  type Options,
} from "../../shared/music.js";
import { ensure } from "../utils/errors.js";
import { type State } from "./state.js";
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
export type Plan = ReturnType<typeof plan>;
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
