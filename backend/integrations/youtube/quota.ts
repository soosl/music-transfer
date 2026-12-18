import { ensure } from "../../utils/errors.js";
import { read, save } from "../../storage/files.js";
export function budget() {
  const day = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Los_Angeles",
  });
  const q = read("quota.json", { day, used: 0 });
  const used = q.day === day ? q.used : 0;
  return {
    day,
    used,
    remaining: Number(process.env.DAILY_BUDGET || 9500) - used,
  };
}
export function charge(cost: number) {
  const { day, used, remaining } = budget();
  ensure(
    cost <= remaining,
    "Локальный дневной бюджет исчерпан. Продолжи после полуночи Pacific.",
  );
  save("quota.json", { day, used: used + cost });
}
