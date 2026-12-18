export class Stop extends Error {}
export function ensure(x: unknown, msg: string): asserts x {
  if (!x) throw new Stop(msg);
}
