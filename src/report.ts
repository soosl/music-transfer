import {
  csv,
  save,
  type Collection,
  type Song,
  type Matches,
  type Options,
} from "./core.js";
import { state, plan } from "./import.js";
export function report(
  dir: string,
  c: Collection,
  tracks: Song[],
  m: Matches,
  o: Options,
) {
  const s = state(dir),
    p = plan(c, tracks, m, o);
  const stored = new Map(
    Object.entries(s.targets).map(([key, t]) => [key, new Set(t.items)]),
  );
  const has = (key: string, id: string) => stored.get(key)?.has(id);
  const incomplete = new Set(
    p.lists.flatMap((l) => l.ids.filter((id) => !has(l.key, id))),
  );
  const liked = new Set(p.likes);
  const existing = (id: string) => s.ratings[id] === "existing";
  const completed = tracks.filter((t) => {
    const id = m[t.id]?.selected;
    return (
      id &&
      (!liked.has(id) || existing(id) || s.ratings[id] === "added") &&
      !incomplete.has(id)
    );
  });
  const count = (status: string) =>
    tracks.filter((t) => m[t.id]?.status === status).length;
  const restored = c.lists.filter(
    (l) =>
      o.lists &&
      s.targets[l.key]?.id &&
      s.targets[l.key].items.length === l.items.length &&
      l.items.every((e) => m[e.id]?.selected && has(l.key, m[e.id].selected!)),
  ).length;
  const summary = {
    "Всего уникальных треков": c.tracks.length,
    "В выборке": tracks.length,
    Найдено: count("found"),
    "Лайки на YouTube": p.likes.filter(
      (id) => existing(id) || s.ratings[id] === "added",
    ).length,
    "Осталось оценить": p.likes.filter(
      (id) => !s.ratings[id] || s.ratings[id] === "pending",
    ).length,
    "В резервном списке": s.targets.backup?.items.length ?? 0,
    "Выполнены все действия": completed.length,
    "Уже были лайкнуты": p.likes.filter(existing).length,
    "Сохранены дизлайки": p.likes.filter((id) => s.ratings[id] === "dislike")
      .length,
    "Исключено вручную": count("skipped"),
    "На проверку": count("review"),
    "Не найдены": count("missing"),
    "Без поиска": tracks.filter((t) => !m[t.id]).length,
    "Восстановлено плейлистов": restored,
    "Успех в выборке":
      ((100 * completed.length) / (tracks.length || 1)).toFixed(1) + "%",
  };
  console.table(summary);
  save(dir + "report.json", summary);
  save(dir + "review.html", reviewPage(tracks, m));
  if (!o.limit && o.likes && o.lists) {
    const ids = new Set(c.likes.map((e) => e.id));
    save(
      dir + "review-likes.html",
      reviewPage(
        tracks.filter((t) => ids.has(t.id)),
        m,
      ),
    );
  }
  csv(dir + "unresolved.csv", [
    [
      "id",
      "artists",
      "title",
      "version",
      "url",
      "status",
      "candidate",
      "artists",
      "album",
      "seconds",
      "score",
      "blocked",
      "link",
    ],
    ...tracks.flatMap((t) => {
      const r = m[t.id];
      if (r?.selected || r?.status === "skipped") return [];
      return (r?.choices.length ? r.choices : [undefined]).map((v) => [
        t.id,
        t.artists.join(", "),
        t.title,
        t.version,
        t.url,
        r?.status ?? "unsearched",
        v?.title,
        v?.artists.join(", "),
        v?.album,
        v?.seconds,
        v?.score,
        v?.blocked,
        v?.url,
      ]);
    }),
  ]);
  console.log("data/" + dir + "unresolved.csv");
  return summary;
}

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
function reviewPage(tracks: Song[], m: Matches) {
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
