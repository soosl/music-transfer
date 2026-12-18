import { type Collection, type Options } from "../../shared/music.js";
export function select(c: Collection, o: Options) {
  const ids = new Set(
    [
      ...(o.likes ? c.likes : []),
      ...(o.lists ? c.lists.flatMap((p) => p.items) : []),
    ]
      .map((x) => x.id)
      .slice(0),
  );
  return c.tracks.filter((t) => ids.has(t.id)).slice(0, o.limit || Infinity);
}
