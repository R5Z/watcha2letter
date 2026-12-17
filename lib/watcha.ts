import { parseCsvObjects } from "./csv";
import type { WatchaItem } from "./types";

function toYear(v: string | undefined): number | null {
  const s = (v ?? "").trim();
  return /^\d{4}$/.test(s) ? Number(s) : null;
}

function toRating(v: string | undefined): number | null {
  const f = parseFloat((v ?? "").trim());
  if (!Number.isFinite(f)) return null;
  return f >= 0.5 && f <= 5 && Math.round(f * 2) === f * 2 ? f : null;
}

/**
 * 수집 스크립트(또는 이전 콘솔 스크립트)가 만든 CSV를 읽는다.
 * - 별점 CSV: ID,URL,Title,OriginalTitle,Type,Year,Directors,Rating,WatchedDate,RatedDate,Review,Spoiler
 * - 보고싶어요 CSV: ID,URL,Title,OriginalTitle,Type,Year,Directors  ("Rating" 열이 없으면 보고싶어요로 취급)
 */
export function itemsFromCsv(text: string): WatchaItem[] {
  const objs = parseCsvObjects(text);
  if (objs.length === 0) return [];
  const hasRating = "Rating" in objs[0];
  return objs
    .filter((o) => (o.ID ?? "").trim() && (o.Title ?? "").trim())
    .map((o) => ({
      code: o.ID.trim(),
      url: o.URL || `https://pedia.watcha.com/ko-KR/contents/${o.ID.trim()}`,
      title: o.Title.trim(),
      originalTitle: (o.OriginalTitle ?? "").trim(),
      type: ((o.Type ?? "MOVIE").toUpperCase() === "TV" ? "TV" : "MOVIE") as "MOVIE" | "TV",
      year: toYear(o.Year),
      directors: (o.Directors ?? "").trim(),
      rating: hasRating ? toRating(o.Rating) : null,
      watchedDate: /^\d{4}-\d{2}-\d{2}$/.test((o.WatchedDate ?? "").trim()) ? o.WatchedDate.trim() : "",
      review: (o.Review ?? "").trim(),
      spoiler: ["true", "1"].includes((o.Spoiler ?? "").trim().toLowerCase()),
      kind: hasRating ? ("rating" as const) : ("wish" as const),
    }));
}
