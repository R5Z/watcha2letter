import { classify } from "./matching";
import { matchKey } from "./letterboxd";
import type { MatchResult, SearchFn, TmdbHit, WatchaItem } from "./types";

// v2: 후보에 포스터 경로가 추가되어 v1 캐시는 쓰지 않는다.
const CACHE_PREFIX = "w2l:match:v2:";

function cacheGet(key: string): MatchResult | null {
  try {
    const v = localStorage.getItem(CACHE_PREFIX + key);
    return v ? (JSON.parse(v) as MatchResult) : null;
  } catch {
    return null;
  }
}

function cacheSet(key: string, value: MatchResult) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* 저장 공간 부족·차단 시 무시 */
  }
}

export function clearMatchCache() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 프록시 검색 한 번. 429/5xx는 기다렸다가 다시 시도한다. */
export const proxySearch: SearchFn = async (query, year) => {
  const qs = new URLSearchParams({ query });
  if (year != null) qs.set("year", String(year));
  for (let attempt = 0; attempt < 6; attempt++) {
    let res: Response;
    try {
      res = await fetch(`/api/tmdb/search?${qs}`);
    } catch {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep((Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000) * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`검색 실패 (${res.status})`);
    const body = (await res.json()) as { results: TmdbHit[] };
    return body.results;
  }
  throw new Error("TMDB 요청이 계속 실패했어요. 잠시 후 다시 시도해주세요.");
};

/**
 * 영화 항목들의 TMDB 매칭을 동시 요청 수를 제한해서 수행한다.
 * 같은 제목+연도는 한 번만 검색하고, 결과는 이 브라우저(localStorage)에만 캐시한다.
 */
export async function matchAll(
  items: WatchaItem[],
  onProgress: (done: number, total: number) => void,
  opts: { concurrency?: number; search?: SearchFn; signal?: AbortSignal } = {},
): Promise<Record<string, MatchResult>> {
  const { concurrency = 4, search = proxySearch, signal } = opts;
  const unique = new Map<string, WatchaItem>();
  for (const it of items) if (it.type === "MOVIE") unique.set(matchKey(it), it);

  const out: Record<string, MatchResult> = {};
  const todo: [string, WatchaItem][] = [];
  for (const [k, it] of unique) {
    const c = cacheGet(k);
    if (c) out[k] = c;
    else todo.push([k, it]);
  }
  const total = unique.size;
  let done = total - todo.length;
  onProgress(done, total);

  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      if (signal?.aborted) return;
      const [k, it] = todo[next++];
      const m = await classify(search, it.title, it.year);
      out[k] = m;
      cacheSet(k, m);
      onProgress(++done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
  return out;
}
