import { useState } from "react";
import { AudioLines, RefreshCw, ShieldCheck } from "lucide-react";
import { Monitor } from "./features/queue/Monitor.js";
import { Wizard } from "./features/transfer/Wizard.js";
import { useTransfer } from "./api/useTransfer.js";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
function App() {
  const [tab, nav] = useState("");
  const { data, error, run } = useTransfer();
  if (!data) return <main>{error || "Загрузка…"}</main>;
  const { cli, job } = data;
  const monitor = cli && tab !== "web";
  return (
    <>
      <header>
        <nav>
          <div className="word">
            <AudioLines />
            Music Transfer
          </div>
          {cli && (
            <div className="tabs">
              <button
                className={monitor ? "active" : ""}
                onClick={() => nav("cli")}
              >
                Очередь CLI
              </button>
              <button
                className={!monitor ? "active" : ""}
                onClick={() => nav("web")}
              >
                {"web" in data ? "Коллекция" : "Новый перенос"}
              </button>
            </div>
          )}
          <span className="local">
            <i />
            Локально
          </span>
        </nav>
      </header>
      <main>
        {error && <aside role="alert">{error}</aside>}
        {!monitor && (job.busy || job.error || job.notice) && (
          <aside className="job" role="status">
            {job.busy ? (
              <>
                <RefreshCw className="spin" />
                {job.code ? (
                  <a
                    href="https://ya.ru/device"
                    rel="noreferrer"
                    target="_blank"
                  >
                    Введите код {job.code} на ya.ru/device ↗
                  </a>
                ) : job.url ? (
                  <a href={job.url} rel="noreferrer" target="_blank">
                    Продолжить вход в Google ↗
                  </a>
                ) : job.total ? (
                  "Поиск · " + job.done + " / " + job.total
                ) : (
                  "Выполняется операция…"
                )}
              </>
            ) : (
              job.error || job.notice
            )}
          </aside>
        )}
        {monitor ? <Monitor cli={cli} /> : <Wizard data={data} run={run} />}
        <footer>
          <ShieldCheck size={17} /> Данные хранятся на этом компьютере
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
