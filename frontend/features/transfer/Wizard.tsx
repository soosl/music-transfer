import { type View, type Action } from "../../../shared/api.js";
import { useState } from "react";
import { ArrowRight, Search, ShieldCheck } from "lucide-react";
import { Route } from "../../components/ServiceRoute.js";
import { Collection } from "./Collection.js";
import { Review } from "./Review.js";
export function Wizard({ data, run }: { data: View; run: Action }) {
  const w = "web" in data ? data.web : null,
    blocked = data.cli?.blocked;
  const { job, google, ym } = data;
  const [dirty, mark] = useState(false);
  const [auto, setAuto] = useState(false);
  return (
    <>
      <h1>{w ? "Моя коллекция" : "Новый перенос"}</h1>
      <Route />
      {blocked && (
        <aside>
          <ShieldCheck />
          Текущий перенос CLI защищён. Можно подготовить новую коллекцию, но
          подключение Google и запись доступны после завершения CLI.
        </aside>
      )}
      {job.waiting && (
        <aside>
          Ожидаем обновления квоты. Оставьте сервер запущенным.
          <button onClick={() => run("cancel")}>Отменить ожидание</button>
        </aside>
      )}
      <fieldset disabled={!!job.busy || job.waiting}>
        {!w && (
          <section className="panel pad">
            <h2>1. Яндекс Музыка</h2>
            <p>
              Подключите Яндекс ID, чтобы сохранить коллекцию локально. Аудио не
              скачивается.
            </p>
            {ym ? (
              <button className="primary" onClick={() => run("export")}>
                Сохранить коллекцию <ArrowRight size={17} />
              </button>
            ) : (
              <button className="primary" onClick={() => run("yandex")}>
                Войти по коду
              </button>
            )}
          </section>
        )}
        {w && !w.started && (
          <Collection
            w={w}
            run={run}
            dirty={mark}
            key={JSON.stringify(w.settings)}
          />
        )}
        {dirty && <aside>Сохраните выбор, чтобы обновить план.</aside>}
        {w && !dirty && (!w.started || w.expanding) && (
          <>
            <section className="panel pad">
              <h2>Поиск в YouTube Music</h2>
              <p>
                Обработано {w.matched} из {w.rows.length} · Выбрано{" "}
                {w.rows.filter((r) => r.selected).length} · Не найдено{" "}
                {w.rows.filter((r) => r.status === "missing").length}
              </p>
              <progress value={w.matched} max={w.rows.length || 1} />
              <button
                className="primary"
                disabled={w.matched === w.rows.length}
                onClick={() => run("match")}
              >
                <Search size={16} /> Найти совпадения
              </button>
              {w.rows.some((r) => r.status === "missing") && (
                <button onClick={() => run("retry")}>Повторить поиск</button>
              )}
            </section>
            {!!w.matched && <Review w={w} run={run} />}
          </>
        )}
        <section className="panel pad">
          <h2>{!w ? "2. " : ""}YouTube Music</h2>
          {!data.configured ? (
            <p>
              Создайте OAuth-клиент Desktop app в{" "}
              <a
                target="_blank"
                rel="noreferrer"
                href="https://console.cloud.google.com/"
              >
                Google Cloud ↗
              </a>
              . Укажите GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в backend/.env и
              перезапустите приложение. Поиск работает без Google.
            </p>
          ) : (
            <>
              <p>
                {google ? "Канал " + google : "Разрешите доступ для переноса."}
              </p>
              <button disabled={blocked} onClick={() => run("google")}>
                {google ? "Повторить вход" : "Подключить Google"}
              </button>
            </>
          )}
        </section>
        {w && !dirty && (
          <section className="panel pad">
            <h2>{w.verified ? "Перенос проверен" : "План переноса"}</h2>
            <p>
              Лайков в плане — {w.selected} · Плейлистов — {w.targets}
            </p>
            <p>
              Осталось поставить лайков — {w.left.likes}, создать списков —{" "}
              {w.left.creations}, добавить в списки —{" "}
              {w.left.playlistItems + w.left.backupItems}.
            </p>
            <p>
              Оценка записи — {w.left.writeUnits} ед. Локальный остаток —{" "}
              {data.budget} ед.
            </p>
            {!w.started && (
              <p>
                Треки без выбранной записи будут пропущены. После начала записи
                выбор фиксируется.
              </p>
            )}
            {!w.verified && (
              <label>
                Продолжать после обновления квоты, пока сервер запущен
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={() => setAuto(!auto)}
                />
              </label>
            )}
            {!w.verified && (
              <button
                className="primary"
                disabled={
                  blocked ||
                  !google ||
                  !w.rows.length ||
                  w.matched !== w.rows.length ||
                  !(w.targets || w.selected)
                }
                onClick={() => {
                  if (
                    confirm(
                      "Перенести выбранные записи на канал " +
                        google +
                        "? Лайки будут видны и в YouTube.",
                    )
                  )
                    run("apply", { confirm: true, auto });
                }}
              >
                {w.started ? "Продолжить перенос" : "Начать перенос"}
              </button>
            )}
            {w.verified && w.settings.limit === 15 && (
              <button onClick={() => run("expand")}>
                Расширить до всей выборки
              </button>
            )}
            {w.started && !w.expanding && (
              <button disabled={blocked} onClick={() => run("verify")}>
                Проверить через API
              </button>
            )}
          </section>
        )}
      </fieldset>
    </>
  );
}
