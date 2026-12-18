import { type Options } from "../../shared/music.js";
import { read } from "../storage/files.js";
type Target = {
  id?: string;
  marker: string;
  items: string[];
  pending?: string[];
  creating?: boolean;
};
export type State = {
  channel?: string;
  ratings: Record<string, "existing" | "added" | "dislike" | "pending">;
  targets: Record<string, Target>;
  options?: Options;
};
export function state(dir: string): State {
  return read(dir + "state.json", { ratings: {}, targets: {} });
}
