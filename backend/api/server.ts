import { parseCommand } from "./parse-command.js";
import { LOOPBACK, DEFAULT_PORT, MAX_BODY_BYTES, ASSETS } from "./constants.js";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { job } from "../jobs/status.js";
import { start, cancel } from "../jobs/scheduler.js";
import { snapshot } from "./snapshot.js";
process.umask(0o077);
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
mkdirSync("data/cache", { recursive: true, mode: 0o700 });
const port = Number(process.env.WEB_PORT || DEFAULT_PORT);
let host = "",
  origin = "";
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  const path = req.url || "";
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== origin)
  )
    return res.writeHead(403).end();
  try {
    if (req.method === "GET" && Object.hasOwn(ASSETS, path)) {
      const [file, mime] = ASSETS[path];
      return res
        .writeHead(200, { "Content-Type": mime + "; charset=utf-8" })
        .end(readFileSync(file));
    }
    if (path === "/api" && req.method === "GET") {
      const json = JSON.stringify(snapshot());
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(json);
    }
    if (path !== "/api" || req.method !== "POST")
      return res.writeHead(404).end();
    if (
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return res.writeHead(403).end();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    let input: unknown;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return res.writeHead(400).end();
    }
    const b = parseCommand(input);
    if (!b) return res.writeHead(400).end();
    if (job.busy) return res.writeHead(409).end();
    if (job.waiting && b.action !== "cancel") return res.writeHead(409).end();
    res.writeHead(202).end();
    if (b.action === "cancel") {
      cancel();
      return;
    }
    start(b);
  } catch {
    res.writeHead(500).end();
  }
});
server.listen(port, LOOPBACK, () => {
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Порт недоступен");
  host = LOOPBACK + ":" + addr.port;
  origin = "http://" + host;
  console.log(origin);
  if (process.platform === "darwin" && !process.env.NO_OPEN)
    spawn("open", [origin]).on("error", () => {});
});
