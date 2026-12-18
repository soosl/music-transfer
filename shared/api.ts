import type { Match, Song } from "./music.js";
export type QueueRow = {
  id: string;
  title: string;
  artist?: string;
  seconds?: number;
  status: string;
};
export type Job = {
  busy: string;
  code: string;
  url: string;
  error: string;
  notice: string;
  done: number;
  total: number;
  waiting: boolean;
};
export type Web = {
  settings: Selection;
  likes: number;
  lists: { key: string; title: string; count: number }[];
  rows: (Song & {
    status: Match["status"] | "new";
    choices: Match["choices"];
    selected?: string;
  })[];
  matched: number;
  left: {
    likes: number;
    creations: number;
    playlistItems: number;
    backupItems: number;
    writeUnits: number;
  };
  started: boolean;
  expanding: boolean;
  selected: number;
  targets: number;
  revision: string;
  verified: boolean;
};
export type View = {
  cli: null | {
    rows: QueueRow[];
    done: number;
    pending: number;
    blocked: boolean;
  };
  job: Job;
  ym: boolean;
  google: string;
  budget: number;
  configured: boolean;
} & ({ web: Web } | {});
export type Selection = {
  likes: boolean;
  keys: string[];
  limit: number;
  backup: boolean;
};
export type Command =
  | { action: "google" | "yandex" | "export" | "cancel" }
  | ({ revision: string } & (
      | { action: "apply"; confirm: boolean; auto: boolean }
      | { action: "match" | "retry" | "verify" | "expand" }
      | ({ action: "select" } & Selection)
      | ({ action: "choose"; track: string } & (
          { skip: true } | { skip?: false; id: string; manual: boolean }
        ))
    ));
export type Action = (
  action: Command["action"],
  options?: Record<string, unknown>,
) => Promise<void>;
