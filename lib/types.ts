/** 왓챠피디아에서 수집한 한 항목 (별점 또는 보고싶어요) */
export interface WatchaItem {
  /** 왓챠피디아 콘텐츠 코드 (예: m5Zl226) */
  code: string;
  url: string;
  title: string;
  originalTitle: string;
  type: "MOVIE" | "TV";
  year: number | null;
  directors: string;
  /** 0.5~5 (0.5 단위). 보고싶어요는 null */
  rating: number | null;
  /** YYYY-MM-DD (코멘트를 남긴 경우 등에만 있음) */
  watchedDate: string;
  review: string;
  spoiler: boolean;
  kind: "rating" | "wish";
}

/** TMDB 검색 결과에서 쓰는 최소 필드 */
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
  /** TMDB 포스터 경로 (예: /abc.jpg). 없으면 null */
  posterPath: string | null;
}

export type MatchKind = "exact" | "single" | "none";

export interface MatchResult {
  kind: MatchKind;
  /** exact/single일 때 선택된 TMDB id */
  tmdb: number | null;
  /** 사용자가 고를 수 있는 후보 (최대 5개) */
  cands: Candidate[];
}

export type SearchFn = (query: string, year?: number) => Promise<TmdbHit[]>;

/** 수집 스크립트 ↔ 웹앱 postMessage 규약 */
export type CollectorMessage =
  | { w2l: 1; type: "progress"; text: string; done?: number; total?: number }
  | { w2l: 1; type: "warning"; text: string }
  | { w2l: 1; type: "error"; text: string }
  | { w2l: 1; type: "result"; items: WatchaItem[] };
