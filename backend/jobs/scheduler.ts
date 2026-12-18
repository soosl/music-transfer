import type { Command } from "../../shared/api.js";
import { Stop } from "../utils/errors.js";
import { budget } from "../integrations/youtube/quota.js";
import { job } from "./status.js";
import { run } from "./commands.js";
let queued: { day: string; revision: string } | undefined;
export function cancel() {
  queued = undefined;
  job.waiting = false;
}
export function start(b: Command) {
  Object.assign(job, {
    busy: b.action,
    error: "",
    notice: "",
    done: 0,
    total: 0,
  });

  run(b)
    .then((msg) => (job.notice = msg))
    .catch((e) => {
      if (
        b.action === "apply" &&
        b.auto === true &&
        e instanceof Stop &&
        /Остаток бюджета|Локальный дневной бюджет/.test(e.message)
      ) {
        queued = { day: budget().day, revision: b.revision };
        job.waiting = true;
        return;
      }

      job.error =
        e instanceof Stop
          ? e.message
          : "Проверьте подключение, авторизацию и настройки backend/.env";
    })
    .finally(() => Object.assign(job, { busy: "", code: "", url: "" }));
}
setInterval(() => {
  if (!queued || job.busy || budget().day === queued.day) return;
  const revision = queued.revision;
  queued = undefined;
  job.waiting = false;
  start({ action: "apply", confirm: true, auto: true, revision });
}, 30000).unref();
