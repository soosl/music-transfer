import {
  type Song,
  type Collection,
  type Matches,
  type Options,
} from "../../shared/music.js";
import { save, csv } from "../storage/files.js";
import { state } from "../transfer/state.js";
import { plan } from "../transfer/plan.js";
import { reviewPage } from "./html.js";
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
