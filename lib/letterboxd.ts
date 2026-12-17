import type { MatchResult, WatchaItem } from "./types";

/** Letterboxd 파일 크기 제한(1MB)보다 여유 있게 */
export const MAX_BYTES = 900_000;

export const RATING_FIELDS = ["tmdbID", "Title", "Year", "Rating", "WatchedDate", "Review"];
export const WATCHLIST_FIELDS = ["tmdbID", "Title", "Year"];

/** Letterboxd 안내대로 따옴표는 백슬래시로 이스케이프한다. */
export function csvLine(row: (string | number)[]): string {
  return (
    row
      .map((v) => {
        const s = String(v ?? "");
        if (!/[",\n\r\\]/.test(s)) return s;
        return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
      })
      .join(",") + "\n"
  );
}

export function cleanReview(text: string, spoiler: boolean): string {
  const t = (text ?? "").trim();
  if (!t) return "";
  const esc = t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n|\r|\n/g, "<br>");
  return spoiler ? `[스포일러] ${esc}` : esc;
}

/** 줄 단위로 크기를 재서 파일 여러 개로 나눈다. (각 파일에 헤더 포함) */
export function chunkCsv(fields: string[], rows: (string | number)[][], maxBytes = MAX_BYTES): string[] {
  const enc = new TextEncoder();
  const header = csvLine(fields);
  const headerBytes = enc.encode(header).length;
  const files: string[] = [];
  let cur: string[] = [];
  let size = headerBytes;
  for (const r of rows) {
    const line = csvLine(r);
    const n = enc.encode(line).length;
    if (cur.length > 0 && size + n > maxBytes) {
      files.push(header + cur.join(""));
      cur = [];
      size = headerBytes;
    }
    cur.push(line);
    size += n;
  }
  if (cur.length > 0) files.push(header + cur.join(""));
  return files;
}

export interface ExportOptions {
  /** 연도 일치 검색 결과가 1건뿐인 추정 매칭도 자동 포함 */
  acceptSingle: boolean;
  /** 감상일(다이어리 날짜)을 함께 올림 */
  includeDates: boolean;
  /** 코멘트를 Letterboxd 리뷰로 올림 (공개될 수 있음) */
  includeReviews: boolean;
}

/** 사용자가 후보에서 직접 고른 값: TMDB id, 또는 "skip" */
export type Resolutions = Record<string, number | "skip">;

export interface ExportResult {
  ratingFiles: string[];
  watchlistFiles: string[];
  counts: {
    ratings: number;
    watchlist: number;
    unresolved: number;
    tv: number;
    duplicates: number;
    skipped: number;
    dated: number;
  };
  /** 아직 해결되지 않은 항목 (직접 확인용) */
  unresolvedItems: WatchaItem[];
}

export function matchKey(item: Pick<WatchaItem, "title" | "year">): string {
  return `${item.title}|${item.year ?? ""}`;
}

/** 이 항목에 쓸 TMDB id (자동 매칭 또는 사용자 선택). 없으면 null, 건너뜀이면 "skip". */
export function resolveTmdb(
  item: WatchaItem,
  matches: Record<string, MatchResult>,
  resolutions: Resolutions,
  acceptSingle: boolean,
): number | "skip" | null {
  const chosen = resolutions[item.code];
  if (chosen !== undefined) return chosen;
  const m = matches[matchKey(item)];
  if (!m) return null;
  if (m.kind === "exact") return m.tmdb;
  if (m.kind === "single" && acceptSingle) return m.tmdb;
  return null;
}

export function buildExport(
  items: WatchaItem[],
  matches: Record<string, MatchResult>,
  resolutions: Resolutions,
  opts: ExportOptions,
): ExportResult {
  const ratingRows: (string | number)[][] = [];
  const wishRows: (string | number)[][] = [];
  const seenRating = new Set<number>();
  const seenWish = new Set<number>();
  const unresolvedItems: WatchaItem[] = [];
  const counts = { ratings: 0, watchlist: 0, unresolved: 0, tv: 0, duplicates: 0, skipped: 0, dated: 0 };

  for (const it of items) {
    if (it.type === "TV") {
      counts.tv++;
      continue;
    }
    const tmdb = resolveTmdb(it, matches, resolutions, opts.acceptSingle);
    if (tmdb === "skip") {
      counts.skipped++;
      continue;
    }
    if (tmdb === null) {
      counts.unresolved++;
      unresolvedItems.push(it);
      continue;
    }
    const year = it.year ?? "";
    if (it.kind === "wish") {
      if (seenWish.has(tmdb)) {
        counts.duplicates++;
        continue;
      }
      seenWish.add(tmdb);
      wishRows.push([tmdb, it.title, year]);
    } else {
      if (seenRating.has(tmdb)) {
        counts.duplicates++;
        continue;
      }
      seenRating.add(tmdb);
      const date = opts.includeDates ? it.watchedDate : "";
      if (date) counts.dated++;
      ratingRows.push([
        tmdb,
        it.title,
        year,
        it.rating ?? "",
        date,
        opts.includeReviews ? cleanReview(it.review, it.spoiler) : "",
      ]);
    }
  }
  counts.ratings = ratingRows.length;
  counts.watchlist = wishRows.length;
  return {
    ratingFiles: chunkCsv(RATING_FIELDS, ratingRows),
    watchlistFiles: chunkCsv(WATCHLIST_FIELDS, wishRows),
    counts,
    unresolvedItems,
  };
}

/** 확인이 필요한 항목 목록 CSV (후보 포함) */
export function unresolvedCsv(items: WatchaItem[], matches: Record<string, MatchResult>): string {
  const rows = items.map((it) => {
    const m = matches[matchKey(it)];
    const cands = (m?.cands ?? [])
      .map((c) => `${c.id}: ${c.title === c.originalTitle ? c.title : `${c.title} / ${c.originalTitle}`} (${c.year ?? "?"})`)
      .join(" | ");
    return [it.title, it.year ?? "", it.kind === "rating" ? it.rating ?? "" : "보고싶어요", it.url, cands];
  });
  return csvLine(["Title", "Year", "Rating", "WatchaURL", "TMDB 후보(id: 제목 (연도))"]) + rows.map(csvLine).join("");
}
