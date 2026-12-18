import { existsSync, readFileSync } from "node:fs";
import { type Collection } from "../../shared/music.js";
import { ensure } from "../utils/errors.js";
import { hash } from "../utils/hash.js";
export function active(base = "data/") {
  const file = base + "active.json";
  if (!existsSync(file)) return;
  const { dir, digest } = JSON.parse(readFileSync(file, "utf8"));
  ensure(/^backups\/[0-9T.Z-]+\/$/.test(dir), "Неверный путь к копии");
  const c: Collection = JSON.parse(
    readFileSync(base + dir + "collection.json", "utf8"),
  );
  ensure(hash(c) === digest, "Копия повреждена");
  return { dir, c };
}
