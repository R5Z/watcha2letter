import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TMDB = "https://api.themoviedb.org/3/search/movie";
const LIMIT = Number(process.env.PROXY_RATE_LIMIT_PER_MIN) || 240;

/**
 * 아주 단순한 IP별 분당 제한.
 * 서버리스에서는 인스턴스마다 따로 세므로 "대략적인 방어"일 뿐이다.
 * 트래픽이 늘면 Upstash Redis 같은 공유 저장소로 바꾼다.
 */
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): number {
  const now = Date.now();
  const e = hits.get(ip);
  if (!e || e.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return 0;
  }
  e.n++;
  return e.n > LIMIT ? Math.ceil((e.reset - now) / 1000) : 0;
}

function sameSite(req: NextRequest): boolean {
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs) return sfs === "same-origin";
  const ref = req.headers.get("referer");
  if (!ref) return false;
  try {
    return new URL(ref).host === req.headers.get("host");
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  if (!sameSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const wait = limited(ip);
  if (wait > 0) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(wait) } });
  }

  const query = (req.nextUrl.searchParams.get("query") ?? "").trim();
  const year = req.nextUrl.searchParams.get("year");
  if (!query || query.length > 200) return NextResponse.json({ error: "bad_query" }, { status: 400 });
  if (year !== null && !/^\d{4}$/.test(year)) return NextResponse.json({ error: "bad_year" }, { status: 400 });

  const token = process.env.TMDB_READ_TOKEN;
  const apiKey = process.env.TMDB_API_KEY;
  if (!token && !apiKey) return NextResponse.json({ error: "server_not_configured" }, { status: 500 });

  const params = new URLSearchParams({ query, language: "ko-KR", include_adult: "false" });
  if (year) params.set("year", year);
  if (!token && apiKey) params.set("api_key", apiKey);

  let upstream: Response;
  try {
    upstream = await fetch(`${TMDB}?${params}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return NextResponse.json({ error: "upstream_unreachable" }, { status: 502 });
  }

  if (upstream.status === 429) {
    const ra = upstream.headers.get("retry-after") ?? "2";
    return NextResponse.json({ error: "upstream_rate_limited" }, { status: 429, headers: { "Retry-After": ra } });
  }
  if (!upstream.ok) return NextResponse.json({ error: "upstream_error", status: upstream.status }, { status: 502 });

  const data = (await upstream.json()) as { results?: Record<string, unknown>[] };
  // 필요한 필드만 전달한다. TMDB 데이터를 서버나 CDN에 저장하지 않는다(no-store).
  const results = (data.results ?? []).slice(0, 10).map((r) => ({
    id: r.id,
    title: r.title,
    original_title: r.original_title,
    release_date: r.release_date,
    vote_count: r.vote_count,
    poster_path: r.poster_path ?? null,
  }));
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
