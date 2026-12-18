export const fmt = (seconds?: number) =>
  seconds
    ? Math.floor(Math.round(seconds) / 60) +
      ":" +
      String(Math.round(seconds) % 60).padStart(2, "0")
    : "—";
