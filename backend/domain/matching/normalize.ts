import { letters } from "./constants.js";
export function norm(s = "") {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(
      /[а-яё]/g,
      (x) => letters["абвгдеёжзийклмнопрстуфхцчшщъыьэюя".indexOf(x)],
    )
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function similarity(a: string, b: string) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (
    a.replaceAll("j", "y") === b.replaceAll("j", "y") &&
    /[aeiou][jy]/.test(a)
  )
    return 0.96;
  const words = new Set(a.split(" ")),
    other = new Set(b.split(" "));
  return (
    (2 * [...words].filter((x) => other.has(x)).length) /
    (words.size + other.size)
  );
}
