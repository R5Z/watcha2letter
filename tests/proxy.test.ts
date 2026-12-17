import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const url = (qs: string) => `http://localhost:3000/api/tmdb/search?${qs}`;
const req = (qs: string, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
  new NextRequest(url(qs), { headers });

describe("TMDB 프록시", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.TMDB_READ_TOKEN = "test-token";
    delete process.env.TMDB_API_KEY;
    process.env.PROXY_RATE_LIMIT_PER_MIN = "3";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("다른 사이트에서 온 요청은 403", async () => {
    const { GET } = await import("@/app/api/tmdb/search/route");
    const r = await GET(req("query=a", { "sec-fetch-site": "cross-site" }));
    expect(r.status).toBe(403);
  });

  it("검증 실패는 400, 키가 없으면 500", async () => {
    const { GET } = await import("@/app/api/tmdb/search/route");
    expect((await GET(req("query="))).status).toBe(400);
    expect((await GET(req("query=" + "a".repeat(201)))).status).toBe(400);
    expect((await GET(req("query=a&year=20x"))).status).toBe(400);
    delete process.env.TMDB_READ_TOKEN;
    expect((await GET(req("query=a", { "sec-fetch-site": "same-origin", "x-forwarded-for": "9.9.9.9" }))).status).toBe(500);
  });

  it("TMDB에 토큰과 필터를 붙여 전달하고, 필요한 필드만 돌려주며 캐시하지 않는다", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        results: [{ id: 1, title: "T", original_title: "O", release_date: "2020-01-01", vote_count: 5, overview: "숨김", poster_path: "/x" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/tmdb/search/route");
    const r = await GET(req("query=%EB%82%98%EC%9D%BC&year=2022", { "sec-fetch-site": "same-origin", "x-forwarded-for": "1.1.1.1" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({
      results: [{ id: 1, title: "T", original_title: "O", release_date: "2020-01-01", vote_count: 5, poster_path: "/x" }],
    });
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toContain("language=ko-KR");
    expect(calledUrl).toContain("year=2022");
    expect(calledUrl).not.toContain("api_key");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
  });

  it("업스트림 429는 Retry-After와 함께 전달한다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429, headers: { "retry-after": "7" } })));
    const { GET } = await import("@/app/api/tmdb/search/route");
    const r = await GET(req("query=a", { "sec-fetch-site": "same-origin", "x-forwarded-for": "2.2.2.2" }));
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("7");
  });

  it("IP별 분당 제한을 넘으면 429", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [] })));
    const { GET } = await import("@/app/api/tmdb/search/route");
    const h = { "sec-fetch-site": "same-origin", "x-forwarded-for": "3.3.3.3" };
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await GET(req("query=a", h))).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
});
