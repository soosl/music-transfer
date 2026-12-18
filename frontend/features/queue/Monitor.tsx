import { TRACKS_PER_PAGE } from "../../constants.js";
import { type View, type QueueRow } from "../../../shared/api.js";
import { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Disc3,
  LockKeyhole,
  Search,
} from "lucide-react";
import { fmt } from "../../utils/duration.js";
import { Route } from "../../components/ServiceRoute.js";
import { Wave } from "../../components/Wave.js";
export function Monitor({ cli }: { cli: NonNullable<View["cli"]> }) {
  const [filter, set] = useState(0),
    [query, search] = useState(""),
    [page, go] = useState(0);
  const { done, rows, pending } = cli,
    n = rows.length;
  const todo = (r: QueueRow) => ["pending", "todo"].includes(r.status);
  const list = rows.filter(
    (r: QueueRow) =>
      (!filter || todo(r) === (filter === 1)) &&
      (r.title + " " + r.artist).toLowerCase().includes(query.toLowerCase()),
  );
  const pct = n ? Math.round((done * 1000) / n) / 10 : 0;
  return (
    <>
      <div className="heading">
        <h1>Перенос музыки</h1>
        <span className="tag">
          <LockKeyhole size={14} />
          CLI · Только просмотр
        </span>
      </div>
      <section className="hero">
        <Wave />
        <Route />
        <div className="number">
          {done} <span>из {n}</span>
        </div>
        <div className="line">
          <strong>
            {pending ? "Обработано треков" : "Очередь обработана"}
          </strong>
          <b>{pct.toLocaleString("ru")}%</b>
        </div>
        <div className="meter">
          <div style={{ width: pct + "%" }} />
        </div>
        <div className="line sub">
          <Clock3 size={16} />
          {pending ? "Осталось перенести — " + pending : "Очередь пуста"}
          <span>Лайки YouTube</span>
        </div>
      </section>
      <div className="heading">
        <h2>
          Треки <small>{n}</small>
        </h2>
        <label className="search">
          <Search size={18} />
          <input
            placeholder="Трек или исполнитель"
            aria-label="Поиск треков"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              go(0);
            }}
          />
        </label>
      </div>
      <div className="filters">
        {["Все", "В очереди", "Обработаны"].map((t, i) => (
          <button
            className={filter === i ? "selected" : ""}
            key={t}
            onClick={() => {
              set(i);
              go(0);
            }}
          >
            {t} <small>{[n, pending, done][i]}</small>
          </button>
        ))}
      </div>
      <div className="panel table">
        {list
          .slice(
            page * TRACKS_PER_PAGE,
            page * TRACKS_PER_PAGE + TRACKS_PER_PAGE,
          )
          .map((r: QueueRow) => (
            <a
              className="song"
              target="_blank"
              rel="noreferrer"
              href={"https://music.youtube.com/watch?v=" + r.id}
              key={r.id}
            >
              <span
                className="art"
                style={
                  {
                    "--h": (r.id.charCodeAt(2) * 31) % 360,
                  } as React.CSSProperties
                }
              >
                <Disc3 size={24} />
              </span>
              <div className="title">
                <strong>{r.title}</strong>
                <small>{r.artist}</small>
              </div>
              <span className="time">{fmt(r.seconds)}</span>
              <span className={todo(r) ? "waiting" : "ok"}>
                {todo(r) ? <Clock3 size={15} /> : <CheckCircle2 size={15} />}
                {todo(r)
                  ? "В очереди"
                  : r.status === "dislike"
                    ? "Дизлайк сохранён"
                    : r.status === "existing"
                      ? "Уже был лайк"
                      : "Лайк поставлен"}
              </span>
              <ArrowUpRight size={17} />
            </a>
          ))}
        {!list.length && <p>Ничего не найдено</p>}
        {list.length > TRACKS_PER_PAGE && (
          <div className="line pad">
            <button disabled={!page} onClick={() => go(page - 1)}>
              Назад
            </button>
            {page + 1} / {Math.ceil(list.length / TRACKS_PER_PAGE)}
            <button
              disabled={(page + 1) * TRACKS_PER_PAGE >= list.length}
              onClick={() => go(page + 1)}
            >
              Далее
            </button>
          </div>
        )}
      </div>
    </>
  );
}
