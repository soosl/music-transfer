import { type Song, type Matches } from "../../shared/music.js";
function escapeText(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function songLink(t: Song) {
  const url = /^https:\/\/(music\.youtube\.com|music\.yandex\.ru)\//.test(t.url)
    ? t.url
    : "#";
  const duration = t.seconds
    ? Math.floor(Math.round(t.seconds) / 60) +
      ":" +
      String(Math.round(t.seconds) % 60).padStart(2, "0")
    : "—";
  return `<a href="${escapeText(url)}" target="_blank" rel="noreferrer">${escapeText([t.title, t.version].filter(Boolean).join(" · "))}</a><br>${escapeText(t.artists.join(", "))}<small>${duration} · ${escapeText(t.album ?? "")}</small>`;
}
export function reviewPage(tracks: Song[], m: Matches) {
  const parts = ["review", "missing"].map((status, i) => {
    const subset = tracks
      .filter((t) => m[t.id]?.status === status)
      .sort(
        (a, b) =>
          (m[b.id].choices[0]?.score ?? 0) - (m[a.id].choices[0]?.score ?? 0),
      );
    return (
      `<h2 id="${status}">${i ? "Не найдены" : "Нужна проверка"} · ${subset.length}</h2>` +
      subset
        .map((t) => {
          const candidates = m[t.id].choices
            .filter((x) => !x.blocked && x.score >= 50)
            .slice(0, 3);
          const query = encodeURIComponent(
            [t.title, ...t.artists, t.version].filter(Boolean).join(" "),
          );
          return `<article><section>${songLink(t)}<a class="search" href="https://music.youtube.com/search?q=${query}" target="_blank" rel="noreferrer">Поиск в YouTube Music ↗</a></section><section>${candidates.map((x, i) => `<div><b>${x.score}/100</b>${i + 1}. ${songLink(x)}</div>`).join("") || "Нет подходящих кандидатов"}</section></article>`;
        })
        .join("")
    );
  });
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Проверка треков</title>
<style>body{margin:30px auto;padding:0 20px;max-width:1000px;font:16px/1.5 system-ui;color:#202630;background:#f4f5f9}article{display:grid;grid-template-columns:1fr 1fr;gap:18px;background:white;border-radius:14px;padding:18px;margin:10px 0}section{overflow-wrap:anywhere}a{color:#254cab;text-decoration:none;font-weight:600}a:hover{text-decoration:underline}small{display:block;color:#5d6573}.search{display:inline-block;font-size:13px;margin-top:10px}div+div{padding-top:10px;border-top:1px solid #eee;margin-top:10px}b{float:right;color:#23614a;font-size:14px;margin-left:8px}@media(max-width:650px){article{grid-template-columns:1fr}}</style>
<h1>Проверка треков</h1><p><a href="#review">Нужна проверка</a> · <a href="#missing">Не найдены</a></p>
<p>Сравни оригинал в Яндексе с кандидатами в YouTube Music. Показано до трёх вариантов от 50 баллов. Ссылки открывают записи. Для подтверждения используй команду <code>npm run cli -- review</code> и сверяй название и ссылку перед выбором.</p>${parts.join("")}</html>`;
}
