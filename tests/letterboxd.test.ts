import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvObjects } from "@/lib/csv";
import { itemsFromCsv } from "@/lib/watcha";
import { buildExport, chunkCsv, cleanReview, csvLine, matchKey, MAX_BYTES } from "@/lib/letterboxd";
import type { MatchResult, WatchaItem } from "@/lib/types";

const item = (o: Partial<WatchaItem>): WatchaItem => ({
  code: "m1",
  url: "https://pedia.watcha.com/ko-KR/contents/m1",
  title: "제목",
  originalTitle: "",
  type: "MOVIE",
  year: 2020,
  directors: "",
  rating: 4,
  watchedDate: "",
  review: "",
  spoiler: false,
  kind: "rating",
  ...o,
});

describe("csv", () => {
  it("따옴표·쉼표·줄바꿈·BOM을 처리한다", () => {
    const text = '\ufeffa,b\n1,"x, ""y""\nz"\r\n2,3\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b"],
      ["1", 'x, "y"\nz'],
      ["2", "3"],
    ]);
    expect(parseCsvObjects("a,b\n1,2")).toEqual([{ a: "1", b: "2" }]);
  });

  it("csvLine은 따옴표를 백슬래시로 이스케이프한다", () => {
    expect(csvLine([1, "a,b", 'say "hi"', "plain"])).toBe('1,"a,b","say \\"hi\\"",plain\n');
  });
});

describe("itemsFromCsv", () => {
  it("별점 CSV를 읽는다", () => {
    const csv =
      "ID,URL,Title,OriginalTitle,Type,Year,Directors,Rating,WatchedDate,RatedDate,Review,Spoiler\n" +
      'm5Zl226,https://x,"유 캔 씨, 에브리씽",,MOVIE,2026,,4.5,2026-12-05,,"좋았다 ""최고""",true\n' +
      "mTV,https://y,드라마,,TV,2021,,3,,,,\n";
    const items = itemsFromCsv(csv);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      code: "m5Zl226",
      title: "유 캔 씨, 에브리씽",
      year: 2026,
      rating: 4.5,
      watchedDate: "2026-12-05",
      review: '좋았다 "최고"',
      spoiler: true,
      kind: "rating",
    });
    expect(items[1].type).toBe("TV");
  });

  it("Rating 열이 없으면 보고싶어요로 읽는다", () => {
    const items = itemsFromCsv("ID,URL,Title,OriginalTitle,Type,Year,Directors\nw1,https://x,영화,,MOVIE,2020,\n");
    expect(items[0]).toMatchObject({ kind: "wish", rating: null });
  });
});

describe("cleanReview", () => {
  it("HTML을 이스케이프하고 줄바꿈을 <br>로, 스포일러를 표시한다", () => {
    expect(cleanReview("a <b>&\nc", false)).toBe("a &lt;b&gt;&amp;<br>c");
    expect(cleanReview("x", true)).toBe("[스포일러] x");
    expect(cleanReview("  ", false)).toBe("");
  });
});

describe("chunkCsv", () => {
  it("크기 제한에 맞게 나누고 모든 파일에 헤더를 넣는다", () => {
    const rows = Array.from({ length: 50 }, (_, i) => [i, `T${i}`, 2000, 3, "", "x".repeat(100)]);
    const files = chunkCsv(["a", "b", "c", "d", "e", "f"], rows, 1500);
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) {
      expect(f.startsWith("a,b,c,d,e,f\n")).toBe(true);
      expect(new TextEncoder().encode(f).length).toBeLessThanOrEqual(1500);
    }
    const total = files.reduce((n, f) => n + f.trim().split("\n").length - 1, 0);
    expect(total).toBe(50);
  });

  it("기본 제한은 1MB보다 작다", () => {
    expect(MAX_BYTES).toBeLessThan(1_000_000);
  });
});

describe("buildExport", () => {
  const A = item({ code: "a", title: "나일 강의 죽음", year: 2022, rating: 3, watchedDate: "2026-11-29", review: "굿" });
  const B = item({ code: "b", title: "대안제목", year: 2019, rating: 4 });
  const C = item({ code: "c", title: "없는영화", year: 2020, rating: 2 });
  const D = item({ code: "d", title: "나일 강의 죽음", year: 2022, rating: 5 }); // A와 같은 영화
  const T = item({ code: "t", title: "드라마", type: "TV" });
  const W = item({ code: "w", title: "나일 강의 죽음", year: 2022, kind: "wish", rating: null });
  const items = [A, B, C, D, T, W];
  const matches: Record<string, MatchResult> = {
    [matchKey(A)]: { kind: "exact", tmdb: 303, cands: [] },
    [matchKey(B)]: { kind: "single", tmdb: 505, cands: [] },
    [matchKey(C)]: { kind: "none", tmdb: null, cands: [] },
  };
  const base = { acceptSingle: false, includeDates: true, includeReviews: false };

  it("exact만 포함하고 single·none은 확인 필요, TV는 제외, 같은 영화는 중복 제외", () => {
    const r = buildExport(items, matches, {}, base);
    expect(r.counts).toMatchObject({ ratings: 1, watchlist: 1, unresolved: 2, tv: 1, duplicates: 1, dated: 1 });
    expect(r.ratingFiles[0]).toBe("tmdbID,Title,Year,Rating,WatchedDate,Review\n303,나일 강의 죽음,2022,3,2026-11-29,\n");
    expect(r.watchlistFiles[0]).toBe("tmdbID,Title,Year\n303,나일 강의 죽음,2022\n");
  });

  it("acceptSingle을 켜면 single도 포함한다", () => {
    const r = buildExport(items, matches, {}, { ...base, acceptSingle: true });
    expect(r.counts.ratings).toBe(2);
    expect(r.counts.unresolved).toBe(1);
  });

  it("사용자 선택(id/skip)이 자동 매칭보다 우선한다", () => {
    const r = buildExport(items, matches, { c: 999, b: "skip" }, base);
    expect(r.counts).toMatchObject({ ratings: 2, skipped: 1, unresolved: 0 });
    expect(r.ratingFiles[0]).toContain("999,없는영화,2020,2,,");
  });

  it("includeDates=false면 날짜를, includeReviews=true면 리뷰를 반영한다", () => {
    const noDate = buildExport([A], matches, {}, { ...base, includeDates: false });
    expect(noDate.ratingFiles[0]).toContain("303,나일 강의 죽음,2022,3,,");
    const withReview = buildExport([A], matches, {}, { ...base, includeReviews: true });
    expect(withReview.ratingFiles[0]).toContain("2026-11-29,굿");
  });
});
