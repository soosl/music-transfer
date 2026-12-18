import * as fs from "node:fs";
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
