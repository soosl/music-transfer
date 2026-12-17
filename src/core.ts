import * as fs from "node:fs";
import { createHash } from "node:crypto";
export class Stop extends Error {}
export function ensure(x: unknown, msg: string): asserts x {
  if (!x) throw new Stop(msg);
}
export const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function read<T>(name: string, fallback: T): T {
  const path = "data/" + name;
  return fs.existsSync(path)
    ? JSON.parse(fs.readFileSync(path, "utf8"))
    : fallback;
}
export function save(name: string, value: unknown) {
  const path = "data/" + name,
    tmp = path + ".tmp";
  fs.writeFileSync(
    tmp,
    typeof value === "string" ? value : JSON.stringify(value),
    { mode: 0o600 },
  );
  fs.renameSync(tmp, path);
}
export function csv(file: string, rows: unknown[][]) {
  save(
    file,
    "\uFEFF" +
      rows
        .map((row) =>
          row
            .map((value) => {
              let s = String(value ?? "");
              if (/^\s*[=+@-]/.test(s)) s = "'" + s;
              return '"' + s.replaceAll('"', '""') + '"';
            })
            .join(","),
        )
        .join("\r\n") +
      "\r\n",
  );
}
export function log(message: string) {
  console.log(message);
  fs.appendFileSync(
    "data/events.log",
    new Date().toISOString() + " " + message + "\n",
    { mode: 0o600 },
  );
}
export function progress(i: number, n: number) {
  let k = Math.round((i / n) * 20);
  process.stderr.write(
    "\r[" +
      "=".repeat(k) +
      " ".repeat(20 - k) +
      "] " +
      i +
      "/" +
      n +
      (i === n ? "\n" : ""),
  );
}
export type Song = {
  id: string;
  title: string;
  artists: string[];
  album?: string;
  seconds?: number;
  year?: number;
  version?: string;
  isrc?: string;
  url: string;
};
export type Entry = { id: string; added?: string };
export type List = { key: string; title: string; items: Entry[] };
export type Collection = {
  uid: string;
  tracks: Song[];
  likes: Entry[];
  lists: List[];
  albums: unknown[];
  artists: unknown[];
};
export type Candidate = Song & { score: number; blocked: boolean };
export type Match = {
  status: "found" | "review" | "missing" | "skipped";
  choices: Candidate[];
  selected?: string;
};
export type Matches = Record<string, Match>;
export type Options = {
  backup?: boolean;
  likes: boolean;
  lists: boolean;
  limit: number;
};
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
