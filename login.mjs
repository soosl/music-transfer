import { Client } from "@dvxch/yandex-music";
import { mkdirSync, writeFileSync, renameSync } from "node:fs";
process.umask(0o077);
mkdirSync("data", { recursive: true, mode: 0o700 });
try {
  const result = await new Client({}).deviceAuth(
    (code) => {
      if (!code.userCode) throw Error();
      console.log(
        "Открой https://ya.ru/device и введи код",
        code.userCode,
        "только на сайте Яндекса. Подтверди вход для Яндекс Музыки.",
      );
    },
    { deviceName: "LocalMusicTransfer" },
  );
  if (!result?.accessToken) throw Error();
  writeFileSync("data/ym.tmp", result.accessToken, { mode: 0o600 });
  renameSync("data/ym.tmp", "data/ym.token");
  console.log("Токен сохранён локально.");
} catch {
  console.error("Вход не завершён. Повтори node login.mjs");
  process.exitCode = 1;
}
