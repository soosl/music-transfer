import { existsSync } from "node:fs";
import { hash } from "../utils/hash.js";
import { read } from "../storage/files.js";
import { budget } from "../integrations/youtube/quota.js";
import { remainingWork } from "../transfer/plan.js";
import { type View } from "../../shared/api.js";
import { monitor } from "../workspace/monitor.js";
import { workspace } from "../workspace/current.js";
import { job } from "../jobs/status.js";
export function snapshot(): View {
  const w = workspace(),
    cli = monitor();
  const common = {
    cli,
    job,
    ym: !!process.env.YANDEX_TOKEN || existsSync("data/ym.token"),
    google: read("account.json", ""),
    budget: budget().remaining,
    configured: !!(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ),
  };
  if (!w) return common;
  const { dir, c, settings, tracks, m, s, p } = w;
  const rows = tracks.map((t) => ({
    ...t,
    status: m[t.id] ? m[t.id].status : ("new" as const),
    selected: m[t.id]?.selected,
    choices: m[t.id]?.choices.filter((a) => !a.blocked) || [],
  }));
  const matched = rows.filter((t) => t.status !== "new").length;
  const left = remainingWork(p, s);
  return {
    ...common,
    web: {
      settings,
      likes: c.likes.length,
      lists: c.lists.map((l) => ({
        key: l.key,
        title: l.title,
        count: l.items.length,
      })),
      rows,
      matched,
      left,
      started: !!s.channel,
      expanding: read(dir + "expanded.json", false),
      selected: p.likes.length,
      targets: p.lists.length,
      revision: hash([dir, settings, p, common.google]),
      verified: read(dir + "verified.json", false),
    },
  };
}
