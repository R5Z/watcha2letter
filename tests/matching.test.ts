import { describe, expect, it } from "vitest";
import { classify, norm } from "@/lib/matching";
import type { SearchFn, TmdbHit } from "@/lib/types";

const hit = (id: number, title: string, original: string, date: string, votes = 10): TmdbHit => ({
  id,
  title,
  original_title: original,
  release_date: date,
  vote_count: votes,
});

const DB: Record<string, TmdbHit[]> = {
  "나일 강의 죽음": [hit(303, "나일 강의 죽음", "Death on the Nile", "2022-02-09", 3000)],
  "유 캔 씨 에브리씽": [
    hit(202, "유 캔 씨 에브리씽", "You Can See Everything", "2026-03-01", 10),
    hit(203, "유 캔 씨 에브리씽", "Other", "1999-01-01", 900),
  ],
  대안제목영화: [hit(505, "전혀 다른 한국어 제목", "Alt Title Film", "2019-05-05", 100)],
  연도다른영화: [hit(808, "연도다른영화", "Wrong Year", "2010-01-01", 100)],
  "레지던트 이블: 0번째 밤": [hit(909, "레지던트 이블 0번째 밤", "Resident Evil: Night 0", "2026-09-01")],
};

const calls: [string, number | undefined][] = [];
const search: SearchFn = async (q, y) => {
  calls.push([q, y]);
  const all = DB[q] ?? [];
  return y === undefined ? all : all.filter((c) => c.release_date.startsWith(String(y)));
};

describe("norm", () => {
  it("한글을 지우지 않고 기호·공백만 제거한다", () => {
    expect(norm("레지던트 이블: 0번째 밤")).toBe("레지던트이블0번째밤");
    expect(norm("  Spider-Man!  ")).toBe("spiderman");
  });
});

describe("classify", () => {
  it("제목이 같고 연도 차이가 1 이하면 exact", async () => {
    const r = await classify(search, "나일 강의 죽음", 2022);
    expect(r).toMatchObject({ kind: "exact", tmdb: 303 });
  });

  it("같은 제목이 여러 개여도 연도가 맞는 쪽을 고른다", async () => {
    const r = await classify(search, "유 캔 씨 에브리씽", 2026);
    expect(r).toMatchObject({ kind: "exact", tmdb: 202 });
  });

  it("exact를 찾으면 연도 없는 재검색을 하지 않는다", async () => {
    calls.length = 0;
    await classify(search, "나일 강의 죽음", 2022);
    expect(calls).toHaveLength(1);
  });

  it("제목은 다르지만 연도 일치 결과가 1건이면 single", async () => {
    const r = await classify(search, "대안제목영화", 2019);
    expect(r.kind).toBe("single");
    expect(r.tmdb).toBe(505);
  });

  it("연도가 맞지 않으면 none (후보는 제공)", async () => {
    const r = await classify(search, "연도다른영화", 2015);
    expect(r.kind).toBe("none");
    expect(r.cands[0]).toMatchObject({ id: 808, year: 2010 });
  });

  it("검색 결과가 없으면 none", async () => {
    const r = await classify(search, "없는 영화", 2020);
    expect(r).toMatchObject({ kind: "none", tmdb: null, cands: [] });
  });

  it("연도가 없으면 연도 없이만 검색한다", async () => {
    calls.length = 0;
    await classify(search, "나일 강의 죽음", null);
    expect(calls).toEqual([["나일 강의 죽음", undefined]]);
  });
});
