import { type Matches } from "../../shared/music.js";
import { read } from "../storage/files.js";
import { select } from "../domain/select.js";
import { state } from "../transfer/state.js";
import { plan } from "../transfer/plan.js";
import { type Selection } from "../../shared/api.js";
import { active } from "../storage/active.js";
export function workspace() {
  const a = active();
  if (!a) return;
  const { c, dir } = a;
  const settings = read<Selection>(dir + "settings.json", {
    likes: true,
    keys: [],
    limit: 0,
    backup: false,
  });
  const o = {
    likes: settings.likes,
    lists: !!settings.keys.length,
    backup: settings.backup,
    limit: settings.limit,
  };
  const subset = {
    ...c,
    lists: c.lists.filter((l) => settings.keys.includes(l.key)),
  };
  const tracks = select(subset, o),
    m = read<Matches>(dir + "matches.json", {}),
    s = state(dir),
    p = plan(subset, tracks, m, o);
  return { dir, c, subset, settings, o, tracks, m, s, p };
}
