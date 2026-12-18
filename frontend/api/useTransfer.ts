import { REFRESH_MS } from "../constants.js";
import { type View, type Action } from "../../shared/api.js";
import { useState, useEffect } from "react";
export function useTransfer() {
  const [data, set] = useState<View>(),
    [error, fail] = useState("");
  async function refresh() {
    try {
      const r = await fetch("/api");
      if (!r.ok) throw Error();
      set(await r.json());
      fail("");
    } catch {
      fail("Нет связи с локальным сервером. Проверьте терминал.");
    }
  }
  useEffect(() => {
    refresh();
    const id = setInterval(
      refresh,
      data?.job.busy ? REFRESH_MS.active : REFRESH_MS.idle,
    );
    return () => clearInterval(id);
  }, [!!data?.job.busy]);
  const run: Action = async (action, options = {}) => {
    try {
      const res = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...options,
          action,
          revision: data && "web" in data ? data.web.revision : null,
        }),
      });
      if (!res.ok) throw Error();
      await refresh();
    } catch {
      fail("Команда не выполнена. Обновите страницу.");
    }
  };
  return { data, error, run };
}
