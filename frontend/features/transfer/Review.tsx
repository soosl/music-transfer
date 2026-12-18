import { type Web, type Action } from "../../../shared/api.js";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { fmt } from "../../utils/duration.js";
import { Brand } from "../../components/ServiceRoute.js";
export function Review({ w, run }: { w: Web; run: Action }) {
  const [filter, set] = useState("open"),
    [index, go] = useState(0),
    [link, change] = useState("");
  const rows = w.rows.filter(
    (r) =>
      r.status !== "new" &&
      (!w.expanding || !r.selected) &&
      (filter === "all" ||
        (filter === "open"
          ? ["missing", "review"].includes(r.status)
          : r.status === filter)),
  );
  const i = Math.min(index, rows.length - 1),
    t = rows[i];
  function choose(data: Record<string, unknown>) {
    change("");
    run("choose", { track: t.id, ...data });
  }
  const id = link.match(
    /^https:\/\/(?:(?:music\.|www\.)?youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})(?:[?&#].*)?$/,
  )?.[1];
  return (
    <section className="panel pad">
      <div className="line">
        <h2>Проверка совпадений</h2>
        <select
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            go(0);
            change("");
          }}
        >
          <option value="open">На проверку</option>
          <option value="found">Выбраны</option>
          <option value="skipped">Пропущены</option>
          <option value="all">Все</option>
        </select>
      </div>
      {t ? (
        <>
          <div className="line">
            <button
              disabled={!i}
              onClick={() => {
                go(i - 1);
                change("");
              }}
            >
              Назад
            </button>
            {i + 1} из {rows.length}
            <button
              disabled={i === rows.length - 1}
              onClick={() => {
                go(i + 1);
                change("");
              }}
            >
              Далее
            </button>
          </div>
          <a className="song" href={t.url} target="_blank" rel="noreferrer">
            <Brand />
            <div className="title">
              <strong>
                {t.title} {t.version}
              </strong>
              <small>
                {t.artists.join(", ")} · {t.album}
              </small>
            </div>
            {fmt(t.seconds)} <ArrowUpRight />
          </a>
          {t.selected && (
            <a
              href={"https://music.youtube.com/watch?v=" + t.selected}
              target="_blank"
              rel="noreferrer"
            >
              Открыть выбранную запись ↗
            </a>
          )}
          {t.choices.map((a) => (
            <div className="song" key={a.id}>
              <Brand yt />
              <a
                className="title"
                target="_blank"
                rel="noreferrer"
                href={"https://music.youtube.com/watch?v=" + a.id}
              >
                <strong>{a.title} ↗</strong>
                <small>
                  {a.artists.join(", ")} · {fmt(a.seconds)} · {a.score}/100
                </small>
              </a>
              <button onClick={() => choose({ id: a.id })}>
                {t.selected === a.id ? "Выбрано" : "Выбрать"}
              </button>
            </div>
          ))}
          <p>
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://music.youtube.com/search?q=" +
                encodeURIComponent([...t.artists, t.title, t.version].join(" "))
              }
            >
              Найти вручную в YouTube Music ↗
            </a>
          </p>
          <div className="line">
            <input
              type="url"
              placeholder="Ссылка на запись YouTube"
              value={link}
              onChange={(e) => change(e.target.value.trim())}
            />
            <button disabled={!id} onClick={() => choose({ id, manual: true })}>
              Выбрать по ссылке
            </button>
          </div>
          <button onClick={() => choose({ skip: true })}>Исключить трек</button>
        </>
      ) : (
        <p>В этом разделе треков нет.</p>
      )}
    </section>
  );
}
