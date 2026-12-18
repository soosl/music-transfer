export type Song = {
  id: string;
  title: string;
  artists: string[];
  album?: string;
  seconds?: number;
  year?: number;
  version?: string;
  isrc?: string;
  url: string;
};
export type Entry = { id: string; added?: string };
export type List = { key: string; title: string; items: Entry[] };
export type Collection = {
  uid: string;
  tracks: Song[];
  likes: Entry[];
  lists: List[];
  albums: unknown[];
  artists: unknown[];
};
export type Candidate = Song & { score: number; blocked: boolean };
export type Match = {
  status: "found" | "review" | "missing" | "skipped";
  choices: Candidate[];
  selected?: string;
};
export type Matches = Record<string, Match>;
export type Options = {
  backup?: boolean;
  likes: boolean;
  lists: boolean;
  limit: number;
};
