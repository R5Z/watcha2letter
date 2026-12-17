/** 왓챠피디아에서 수집한 한 항목 (별점 또는 보고싶어요) */
export interface WatchaItem {
  code: string;
  url: string;
  title: string;
  originalTitle: string;
  type: "MOVIE" | "TV";
  year: number | null;
  directors: string;
  rating: number | null;
  watchedDate: string;
  review: string;
  spoiler: boolean;
  kind: "rating" | "wish";
}

export interface TmdbHit {
  id: number;
  title: string;
  original_title: string;
  release_date: string;
  vote_count: number;
  poster_path?: string | null;
}

export interface Candidate {
  id: number;
  title: string;
  originalTitle: string;
  year: number | null;
  votes: number;
  posterPath: string | null;
}

export type MatchKind = "exact" | "single" | "none";

export interface MatchResult {
  kind: MatchKind;
  tmdb: number | null;
  cands: Candidate[];
}

export type SearchFn = (query: string, year?: number) => Promise<TmdbHit[]>;

export type CollectorMessage =
  | { w2l: 1; type: "progress"; text: string; done?: number; total?: number }
  | { w2l: 1; type: "warning"; text: string }
  | { w2l: 1; type: "error"; text: string }
  | { w2l: 1; type: "result"; items: WatchaItem[] };
