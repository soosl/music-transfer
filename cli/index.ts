import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import {
  type Collection,
  type Matches,
  type Options,
} from "../shared/music.js";
import { ensure, Stop } from "../backend/utils/errors.js";
import { hash } from "../backend/utils/hash.js";
import { read, save } from "../backend/storage/files.js";
import { log, progress } from "../backend/utils/log.js";
import { select } from "../backend/domain/select.js";
import {
  search,
  find,
  retryMissing,
} from "../backend/integrations/youtube/search.js";
import { channel, login } from "../backend/integrations/youtube/google.js";
import { budget } from "../backend/integrations/youtube/quota.js";
import { source } from "../backend/integrations/yandex/export.js";
import { state } from "../backend/transfer/state.js";
import { plan, remainingWork } from "../backend/transfer/plan.js";
import { transfer, migrate } from "../backend/transfer/migrate.js";
import { report } from "../backend/reports/report.js";
process.umask(0o077);
mkdirSync("data/cache", { recursive: true, mode: 0o700 });
const flag = { type: "boolean" } as const;
async function run() {
  const { positionals, values: v } = parseArgs({
    allowPositionals: true,
    options: {
      limit: { type: "string" },
      "dry-run": flag,
      "likes-only": flag,
      "playlists-only": flag,
      "google-login": flag,
      "retry-missing": flag,
      apply: flag,
      verify: flag,
      help: flag,
    },
  });
  const [cmd] = positionals;
  if (!cmd || v.help) {
    console.log(
      "npm run cli -- check [--google-login] | export | match [--retry-missing] | review | import | resume | report\n[--limit N] [--likes-only | --playlists-only] [--dry-run | --apply | --verify]",
    );
    return;
  }
  ensure(
    positionals.length === 1 &&
      [
        "check",
        "export",
        "match",
        "review",
        "import",
        "resume",
        "report",
      ].includes(cmd),
    "Неизвестная команда",
  );
  ensure(!(v["likes-only"] && v["playlists-only"]), "Выбери один фильтр");
  ensure(
    v.limit === undefined ||
      (/^[1-9]\d*$/.test(v.limit ?? "") &&
        Number.isSafeInteger(Number(v.limit))),
    "Нужен положительный --limit",
  );
  ensure(
    !v.apply ||
      (!v["dry-run"] && !v.verify && ["import", "resume"].includes(cmd)),
    "Несовместимые параметры записи",
  );
  ensure(
    !v["google-login"] || (cmd === "check" && !v["dry-run"]),
    "Для входа используй check --google-login",
  );
  if (cmd === "check") {
    for (const [name, fn] of Object.entries({
      Яндекс: () => source(),
      Поиск: async () => {
        const songs = await search("Coldplay Yellow", false);
        ensure(songs.length, "Пустой ответ");
        log("YouTube Music — найдено песен " + songs.length);
      },
      Google: async () => {
        if (v["google-login"]) await login();
        await channel();
      },
    })) {
      try {
        await fn();
      } catch (e) {
        log(name + " — " + message(e));
        process.exitCode = 1;
      }
    }
    return;
  }
  if (cmd === "export") {
    ensure(
      !v.limit && !v["likes-only"] && !v["playlists-only"],
      "export всегда создаёт полную копию. Фильтры доступны с match.",
    );
    return source(true);
  }
  const active = read("active.json", { dir: "", digest: "" });
  const dir = active.dir;
  ensure(/^backups\/[0-9T.Z-]+\/$/.test(dir), "Сначала выполни export");
  const c = read<Collection | null>(dir + "collection.json", null);
  ensure(
    c && hash(c) === active.digest && existsSync("data/" + dir + "raw.json"),
    "Проверь целостность бэкапа",
  );
  const excluded = read<string[]>(dir + "excluded-playlists.json", []);
  ensure(
    Array.isArray(excluded) &&
      excluded.every(
        (key) => key === "backup" || c.lists.some((list) => list.key === key),
      ),
    "Проверь список исключённых плейлистов",
  );
  // Apply before selection so shared tracks remain available via other sources.
  c.lists = c.lists.filter((list) => !excluded.includes(list.key));
  let o: Options = {
    limit: Number(v.limit ?? 0),
    likes: !v["playlists-only"],
    lists: !v["likes-only"],
  };
  if (cmd === "resume") {
    const previous = state(dir).options;
    ensure(previous, "Нет начатого импорта");
    ensure(
      !v.limit && !v["likes-only"] && !v["playlists-only"],
      "resume использует параметры прошлого запуска",
    );
    o = previous;
  }
  o.backup = !excluded.includes("backup");
  const tracks = select(c, o);
  const m = read<Matches>(dir + "matches.json", {});
  const commit = () => save(dir + "matches.json", m);
  if (cmd === "match") {
    const jobs = tracks.entries();
    let stopped = false,
      done = 0;
    async function worker() {
      for (const [i, t] of jobs) {
        if (stopped) return;
        const previous = m[t.id];
        if (
          !Object.hasOwn(m, t.id) ||
          (v["retry-missing"] && previous?.status === "missing")
        ) {
          try {
            m[t.id] = previous
              ? await retryMissing(t, previous)
              : await find(t);
          } catch (e) {
            stopped = true;
            throw e;
          }
          commit();
          log(
            "Трек " +
              (i + 1) +
              " — " +
              m[t.id].status +
              " " +
              (m[t.id].choices[0]?.score ?? 0),
          );
        }
        progress(++done, tracks.length);
      }
    }
    const results = await Promise.allSettled(Array.from({ length: 3 }, worker));
    for (const r of results) if (r.status === "rejected") throw r.reason;
  }
  if (cmd === "review") {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const queue = tracks
        .filter(
          (t) => m[t.id] && !m[t.id].selected && m[t.id].status !== "skipped",
        )
        .sort(
          (a, b) =>
            Number(m[b.id].status === "review") -
              Number(m[a.id].status === "review") ||
            (m[b.id].choices[0]?.score ?? 0) - (m[a.id].choices[0]?.score ?? 0),
        );
      for (const t of queue) {
        const result = m[t.id];
        if (!result || result.selected) continue;
        const choices = result.choices.filter((x) => !x.blocked);
        console.log(t.artists, t.title, t.version, t.album, t.seconds, t.url);
        choices.forEach((x, i) =>
          console.log(
            i + 1,
            x.score,
            x.artists,
            x.title,
            x.album,
            x.seconds,
            x.url,
          ),
        );
        const answer = await rl.question(
          "Номер, Enter — пропуск, n — не найдено, s — исключить, q — выход > ",
        );
        if (answer === "q") break;
        if (answer === "s") result.status = "skipped";
        else if (answer === "n") result.status = "missing";
        else if (choices[Number(answer) - 1]) {
          result.selected = choices[Number(answer) - 1].id;
          result.status = "found";
        } else continue;
        commit();
      }
    } finally {
      rl.close();
    }
  }
  if (cmd === "import" || cmd === "resume") {
    const p = plan(c, tracks, m, o);
    save(dir + "plan.json", p);
    const left = remainingWork(p, state(dir));
    log(
      `Осталось по локальным данным — лайков ${left.likes}, новых списков ${left.creations}, позиций в подборках ${left.playlistItems}, в резервном списке ${left.backupItems}. Оценка записи без повторов ${left.writeUnits} ед. Остаток бюджета ${budget().remaining} ед.`,
    );
    if (v.apply || v.verify) {
      ensure(
        tracks.every((t) => Object.hasOwn(m, t.id)),
        "Сначала заверши match для всей выборки",
      );
      ensure(
        p.likes.length || p.lists.some((list) => list.ids.length),
        "Нет подтверждённых треков",
      );
      try {
        if (v.verify) await transfer(dir, p, o, true);
        else await migrate(dir, p, o);
      } finally {
        report(dir, c, tracks, m, o);
      }
      return;
    } else log("Dry-run — записи нет");
  }
  report(dir, c, tracks, m, o);
}
function message(e: unknown) {
  return e instanceof Stop
    ? e.message
    : e instanceof Error
      ? e.name + " — проверь сеть, права и авторизацию"
      : "Ошибка";
}
const lock = "data/run.lock";
let locked = false;
try {
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8"));
    try {
      process.kill(pid, 0);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ESRCH") unlinkSync(lock);
    }
  }
  ensure(!existsSync(lock), "CLI уже запущен");
  writeFileSync(lock, String(process.pid), { flag: "wx" });
  locked = true;
  await run();
} catch (e) {
  log(message(e));
  process.exitCode = 1;
} finally {
  if (locked) unlinkSync(lock);
}
