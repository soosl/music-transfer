import * as fs from "node:fs";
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
