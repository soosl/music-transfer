import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { ensure, log, read, save, Stop } from "./core.js";
const client_id = process.env.GOOGLE_CLIENT_ID ?? "",
  client_secret = process.env.GOOGLE_CLIENT_SECRET ?? "";
const credentials = { client_id, client_secret };
const secret = () => randomBytes(32).toString("base64url");
let access = "",
  expiry = 0;
async function token(params: Record<string, string>) {
  ensure(
    client_id && client_secret,
    "Заполни GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в .env",
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ ...credentials, ...params }),
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  ensure(
    res.ok,
    "Google OAuth отклонён. Проверь .env и повтори check --google-login",
  );
  const auth = (await res.json()) as any;
  ensure(auth.access_token, "Нет токена Google");
  access = auth.access_token;
  expiry = Date.now() + (auth.expires_in - 90) * 1000;
  if (auth.refresh_token) save("google.json", { refresh: auth.refresh_token });
}
export async function login() {
  ensure(client_id && client_secret, "Заполни данные Google в .env");
  const state = secret(),
    code_verifier = secret();
  const server = createServer();
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const addr = server.address();
  ensure(addr && typeof addr === "object", "Нет порта OAuth");
  const redirect_uri = "http://127.0.0.1:" + addr.port;
  try {
    const code = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Stop("Время входа истекло")),
        300000,
      );
      server.on("close", () => clearTimeout(timeout));
      server.on("request", (req, res) => {
        const q = new URL(req.url ?? "/", redirect_uri).searchParams;
        if (q.get("state") !== state) {
          res.writeHead(400).end();
          return;
        }
        res.end("Return to the terminal.");
        const code = q.get("code");
        if (code) resolve(code);
        else reject(new Stop("Вход отменён"));
      });
      console.log(
        "Открой локально в браузере https://accounts.google.com/o/oauth2/v2/auth?" +
          new URLSearchParams({
            client_id,
            redirect_uri,
            response_type: "code",
            state,
            scope: "https://www.googleapis.com/auth/youtube.force-ssl",
            access_type: "offline",
            prompt: "consent",
            code_challenge_method: "S256",
            code_challenge: createHash("sha256")
              .update(code_verifier)
              .digest("base64url"),
          }),
      );
    });
    await token({
      code,
      code_verifier,
      redirect_uri,
      grant_type: "authorization_code",
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
type Params = Record<string, string>;
export function budget() {
  const day = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Los_Angeles",
  });
  const q = read("quota.json", { day, used: 0 });
  const used = q.day === day ? q.used : 0;
  return {
    day,
    used,
    remaining: Number(process.env.DAILY_BUDGET || 9500) - used,
  };
}
function charge(cost: number) {
  const { day, used, remaining } = budget();
  ensure(
    cost <= remaining,
    "Локальный дневной бюджет исчерпан. Продолжи после полуночи Pacific.",
  );
  save("quota.json", { day, used: used + cost });
}
export class Rejected extends Stop {}
export async function yt(
  path: string,
  params: Params,
  body?: unknown,
  beforeSend?: () => void,
): Promise<any> {
  const write = body !== undefined;
  for (let n = 0; n < 5; n++) {
    if (Date.now() >= expiry) {
      const refresh_token = read("google.json", { refresh: "" }).refresh;
      ensure(refresh_token, "Выполни check --google-login");
      await token({ refresh_token, grant_type: "refresh_token" });
    }
    charge(write ? 50 : 1);
    log("YouTube " + path + " попытка " + (n + 1));
    beforeSend?.();
    let res: Response;
    try {
      res = await fetch(
        "https://www.googleapis.com/youtube/v3/" +
          path +
          "?" +
          new URLSearchParams(params),
        {
          method: write ? "POST" : "GET",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + access,
            "Content-Type": "application/json",
          },
          body: body == null ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(30000),
        },
      );
    } catch {
      if (write)
        throw new Stop(
          "Ответ на запись потерян. Проверь плейлист перед resume.",
        );
      await delay(1000 * 2 ** n);
      continue;
    }
    if (res.ok) return res.status === 204 ? {} : res.json();
    const reason = ((await res.json().catch(() => null)) as any)?.error
      ?.errors?.[0]?.reason;
    if (res.status === 401 && n === 0) {
      expiry = 0;
      continue;
    }
    if (
      !write &&
      (res.status === 429 ||
        res.status >= 500 ||
        reason === "rateLimitExceeded")
    ) {
      await delay(
        Math.max(
          1000 * 2 ** n,
          1000 * Number(res.headers.get("Retry-After") || 0),
        ) +
          Math.random() * 500,
      );
      continue;
    }
    const Failure =
      res.status >= 400 && res.status < 500 && res.status !== 408
        ? Rejected
        : Stop;
    throw new Failure(
      "YouTube HTTP " +
        res.status +
        " " +
        (/^[a-zA-Z]+$/.test(reason ?? "") ? reason : "") +
        " — проверь права, квоту и состояние операции.",
    );
  }
  throw new Stop("YouTube временно недоступен");
}
export async function pages(path: string, params: Params) {
  const out: any[] = [];
  let pageToken = "";
  do {
    const result = await yt(path, {
      ...params,
      maxResults: "50",
      ...(pageToken ? { pageToken } : {}),
    });
    ensure(Array.isArray(result.items), "Некорректная страница YouTube");
    out.push(...result.items);
    pageToken = result.nextPageToken;
  } while (pageToken);
  return out;
}
export async function channel() {
  const items = await pages("channels", { mine: "true", part: "id,snippet" });
  ensure(items.length === 1, "Нужен один выбранный канал YouTube");
  console.log("Канал YouTube", items[0].snippet.title, items[0].id);
  return String(items[0].id);
}
