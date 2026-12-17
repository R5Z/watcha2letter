import type { Candidate, MatchResult, SearchFn, TmdbHit } from "./types";

/** 비교용 정규화: 유니코드 정규화, 소문자, 글자·숫자 외 제거 (한글 포함) */
export function norm(s: string | undefined | null): string {
  return (s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function releaseYear(c: Pick<TmdbHit, "release_date">): number | null {
  const y = (c.release_date ?? "").slice(0, 4);
  return /^\d{4}$/.test(y) ? Number(y) : null;
}

export function yearDiff(c: Pick<TmdbHit, "release_date">, year: number | null | undefined): number {
  const cy = releaseYear(c);
  if (year == null || cy == null) return 99;
  return Math.abs(cy - year);
}

function toCandidate(c: TmdbHit): Candidate {
  return {
    id: c.id,
    title: c.title,
    originalTitle: c.original_title,
    year: releaseYear(c),
    votes: c.vote_count ?? 0,
    posterPath: c.poster_path ?? null,
  };
}

export async function classify(
  search: SearchFn,
  title: string,
  year: number | null,
): Promise<MatchResult> {
  const tn = norm(title);
  const pool = new Map<number, TmdbHit>();
  let yearHits: TmdbHit[] = [];

  const attempts: (number | undefined)[] = year != null ? [year, undefined] : [undefined];
  for (const y of attempts) {
    const res = await search(title, y);
    if (y !== undefined) yearHits = res;
    for (const c of res) if (!pool.has(c.id)) pool.set(c.id, c);
    const hasExact = [...pool.values()].some(
      (c) => yearDiff(c, year) <= 1 && (norm(c.title) === tn || norm(c.original_title) === tn),
    );
    if (hasExact) break;
  }

  const ranked = [...pool.values()].sort(
    (a, b) => yearDiff(a, year) - yearDiff(b, year) || (b.vote_count ?? 0) - (a.vote_count ?? 0),
  );
  const cands = ranked.slice(0, 5).map(toCandidate);

  const exact = ranked.find(
    (c) => yearDiff(c, year) <= 1 && (norm(c.title) === tn || norm(c.original_title) === tn),
  );
  if (exact) return { kind: "exact", tmdb: exact.id, cands };
  if (yearHits.length === 1 && yearDiff(yearHits[0], year) === 0) {
    return { kind: "single", tmdb: yearHits[0].id, cands };
  }
  return { kind: "none", tmdb: null, cands };
}
