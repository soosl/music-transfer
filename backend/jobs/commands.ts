import { existsSync } from "node:fs";
import { Client } from "@dvxch/yandex-music";
import { ensure, Stop } from "../utils/errors.js";
import { hash } from "../utils/hash.js";
import { read, save } from "../storage/files.js";
import { find, retryMissing } from "../integrations/youtube/search.js";
import { channel, login } from "../integrations/youtube/google.js";
import { source } from "../integrations/yandex/export.js";
import { transfer, migrate } from "../transfer/migrate.js";
import { report } from "../reports/report.js";
import { monitor, cliBase } from "../workspace/monitor.js";
import { workspace } from "../workspace/current.js";
import { job } from "./status.js";
import type { Command } from "../../shared/api.js";
export async function run(b: Command) {
  if (b.action === "cancel") return "Ожидание отменено";
  if (b.action === "apply") ensure(b.confirm, "Подтвердите запись");
  const w = workspace();
  if (["google", "apply", "verify"].includes(b.action))
    ensure(
      !monitor()?.blocked && !existsSync(cliBase + "run.lock"),
      "Дождитесь завершения переноса CLI",
    );
  if (b.action === "google") {
    await login((url) => {
      job.url = url;
    });
    save("account.json", JSON.stringify(await channel()));
    return "Канал подключён";
  }
  if (b.action === "yandex") {
    ensure(
      !process.env.YANDEX_TOKEN,
      "Используется YANDEX_TOKEN из backend/.env",
    );
    const auth = await new Client({}).deviceAuth(
      (code) => {
        job.code = String(code.userCode || "");
      },
      { deviceName: "MusicTransferWeb" },
    );
    ensure(auth?.accessToken, "Не удалось войти в Яндекс");
    save("ym.token", auth.accessToken);
    return "Яндекс подключён";
  }
  if (b.action === "export") {
    ensure(!w, "Копия уже создана");
    await source(true);
    return "Коллекция сохранена";
  }
  ensure("revision" in b && w, "Сначала выполните экспорт");
  const { dir, c, tracks, m, s, p, settings, o, subset } = w;
  ensure(
    b.revision === hash([dir, settings, p, read("account.json", "")]),
    "План изменился. Обновите страницу.",
  );
  if (b.action === "apply" || b.action === "verify") {
    const account = read("account.json", "");
    ensure(
      account && account === (await channel()),
      "Проверьте подключённый канал",
    );
    ensure(
      tracks.every((t) => m[t.id]) &&
        (p.likes.length || p.lists.some((l) => l.ids.length)),
      "Нет готового плана",
    );
    if (b.action === "apply") {
      save(dir + "expanded.json", false);
    }
    save(dir + "plan.json", p);
    try {
      if (b.action === "verify") await transfer(dir, p, o, true);
      else await migrate(dir, p, o);
      save(dir + "verified.json", true);
    } finally {
      report(dir, subset, tracks, m, o);
    }
    return "Перенос проверен через YouTube API";
  }
  if (b.action === "expand") {
    ensure(
      settings.limit === 15 && read(dir + "verified.json", false),
      "Сначала завершите пробный перенос",
    );
    save(dir + "verified.json", false);
    save(dir + "settings.json", { ...settings, limit: 0 });
    save(dir + "expanded.json", true);
    return "Можно продолжить поиск по всей коллекции";
  }
  const expanding = read(dir + "expanded.json", false);
  ensure(!s.channel || expanding, "После начала переноса выбор зафиксирован");
  if (b.action === "select") {
    ensure(!s.channel, "Выбор зафиксирован");
    const { likes, keys, backup, limit } = b;
    ensure(
      keys.every((k) => c.lists.some((l) => l.key === k)) &&
        (likes || keys.length) &&
        [0, 15].includes(limit),
      "Проверьте выбор",
    );
    save(dir + "settings.json", { likes, keys, backup, limit });
    return "Выбор сохранён";
  }
  if (b.action === "match" || b.action === "retry") {
    const todo = tracks.filter((t) =>
      b.action === "match" ? !m[t.id] : m[t.id]?.status === "missing",
    );
    job.total = todo.length;
    for (const t of todo) {
      m[t.id] = m[t.id] ? await retryMissing(t, m[t.id]) : await find(t);
      save(dir + "matches.json", m);
      job.done++;
    }
    return "Поиск завершён";
  }
  if (b.action === "choose") {
    const t = tracks.find((t) => t.id === b.track);
    ensure(t && m[t.id], "Трек не найден");
    ensure(!s.channel || !m[t.id].selected, "Запись уже переносилась");
    const e = m[t.id];
    if (b.skip === true) {
      delete e.selected;
      e.status = "skipped";
    } else {
      ensure(
        e.choices.some((a) => a.id === b.id && !a.blocked) || b.manual === true,
        "Проверьте кандидата",
      );
      e.selected = b.id;
      e.status = "found";
    }
    save(dir + "matches.json", m);
    return "Решение сохранено";
  }
  throw new Stop("Неизвестное действие");
}
