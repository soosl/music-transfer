import { type Web, type Action } from "../../../shared/api.js";
import { useState, useEffect } from "react";
import { Check, Heart, ListMusic } from "lucide-react";
export function Collection({
  w,
  run,
  dirty,
}: {
  w: Web;
  run: Action;
  dirty: (b: boolean) => void;
}) {
  const [s, set] = useState(w.settings);
  useEffect(
    () => dirty(JSON.stringify(s) !== JSON.stringify(w.settings)),
    [s, w.settings],
  );
  return (
    <section className="panel pad">
      <h2>Что перенести?</h2>
      <label>
        <Heart size={18} />
        Мне нравится <small>{w.likes}</small>
        <input
          type="checkbox"
          checked={s.likes}
          onChange={() => set({ ...s, likes: !s.likes })}
        />
      </label>
      {w.lists.map((l) => (
        <label key={l.key}>
          <ListMusic size={18} />
          {l.title} <small>{l.count}</small>
          <input
            type="checkbox"
            checked={s.keys.includes(l.key)}
            onChange={() =>
              set({
                ...s,
                keys: s.keys.includes(l.key)
                  ? s.keys.filter((k) => k !== l.key)
                  : [...s.keys, l.key],
              })
            }
          />
        </label>
      ))}
      <label>
        Создать приватный плейлист «Яндекс Музыка — импорт»
        <input
          type="checkbox"
          checked={s.backup}
          onChange={() => set({ ...s, backup: !s.backup })}
        />
      </label>
      <label>
        Пробный поиск по первым 15 трекам
        <input
          type="checkbox"
          checked={!!s.limit}
          onChange={() => set({ ...s, limit: s.limit ? 0 : 15 })}
        />
      </label>
      <button
        className="primary"
        disabled={!s.likes && !s.keys.length}
        onClick={() => run("select", s)}
      >
        Сохранить выбор <Check size={17} />
      </button>
    </section>
  );
}
