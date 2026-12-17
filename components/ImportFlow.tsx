"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildExport, matchKey, resolveTmdb, unresolvedCsv, type ExportOptions, type Resolutions } from "@/lib/letterboxd";
import { itemsFromCsv } from "@/lib/watcha";
import { clearMatchCache, matchAll } from "@/lib/tmdbClient";
import type { CollectorMessage, MatchResult, WatchaItem } from "@/lib/types";

const WATCHA_ORIGIN = "https://pedia.watcha.com";

type Phase = "idle" | "collecting" | "matching" | "review";

function mergeItems(a: WatchaItem[], b: WatchaItem[]): WatchaItem[] {
  const map = new Map<string, WatchaItem>();
  for (const it of [...a, ...b]) map.set(`${it.kind}:${it.code}`, it);
  return [...map.values()];
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const POSTER_BASE = "https://image.tmdb.org/t/p/w185";

/** TMDB 포스터. 경로가 없거나 불러오지 못하면 빈 자리. */
function Poster({ path }: { path: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) return <span className="poster-none">포스터 없음</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={POSTER_BASE + path} alt="" width={92} height={138} loading="lazy" decoding="async" onError={() => setFailed(true)} />
  );
}

function parseTmdbId(v: string): number | null {
  const m = v.match(/movie\/(\d+)/) ?? v.trim().match(/^(\d+)$/);
  return m ? Number(m[1]) : null;
}

export function ImportFlow() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ text: string; done?: number; total?: number } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<WatchaItem[]>([]);
  const [matches, setMatches] = useState<Record<string, MatchResult>>({});
  const [resolutions, setResolutions] = useState<Resolutions>({});
  const [opts, setOpts] = useState<ExportOptions>({ acceptSingle: false, includeDates: true, includeReviews: false });
  const [hasOpener, setHasOpener] = useState(false);

  const itemsRef = useRef<WatchaItem[]>([]);
  const connected = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const startMatching = useCallback(async (all: WatchaItem[]) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("matching");
    setError(null);
    try {
      const m = await matchAll(
        all,
        (done, total) => setProgress({ text: `영화 정보 매칭 중… ${done} / ${total}`, done, total }),
        { signal: ac.signal },
      );
      if (ac.signal.aborted) return;
      setMatches(m);
      setPhase("review");
    } catch (e) {
      if (!ac.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e));
        setPhase("idle");
      }
    }
  }, []);

  const ingest = useCallback(
    (incoming: WatchaItem[]) => {
      const merged = mergeItems(itemsRef.current, incoming);
      itemsRef.current = merged;
      setItems(merged);
      void startMatching(merged);
    },
    [startMatching],
  );

  // 왓챠피디아 탭(수집 스크립트)과의 연결
  useEffect(() => {
    setHasOpener(!!window.opener);

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== WATCHA_ORIGIN) return;
      const d = e.data as CollectorMessage | undefined;
      if (!d || d.w2l !== 1) return;
      connected.current = true;
      if (d.type === "progress") {
        setPhase((p) => (p === "idle" ? "collecting" : p));
        setProgress({ text: d.text, done: d.done, total: d.total });
      } else if (d.type === "warning") {
        setWarnings((w) => [...w, d.text]);
      } else if (d.type === "error") {
        setError(d.text);
        setPhase("idle");
      } else if (d.type === "result") {
        (e.source as Window | null)?.postMessage({ w2l: 1, type: "ack" }, e.origin);
        if (Array.isArray(d.items)) ingest(d.items);
      }
    };
    window.addEventListener("message", onMessage);

    // 수집 스크립트가 로드되는 시점을 모르므로, 연결될 때까지 주기적으로 "준비됨"을 알린다.
    const t = setInterval(() => {
      if (connected.current) return;
      try {
        window.opener?.postMessage({ w2l: 1, type: "ready" }, WATCHA_ORIGIN);
      } catch {
        /* ignore */
      }
    }, 700);

    return () => {
      window.removeEventListener("message", onMessage);
      clearInterval(t);
      abortRef.current?.abort();
    };
  }, [ingest]);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const all: WatchaItem[] = [];
    for (const f of Array.from(files)) all.push(...itemsFromCsv(await f.text()));
    if (all.length === 0) {
      setError("읽을 수 있는 항목이 없어요. 왓챠투레터 수집 스크립트가 만든 CSV인지 확인해주세요.");
      return;
    }
    ingest(all);
  }

  function reset() {
    abortRef.current?.abort();
    itemsRef.current = [];
    setItems([]);
    setMatches({});
    setResolutions({});
    setWarnings([]);
    setError(null);
    setProgress(null);
    setPhase("idle");
  }

  const counts = useMemo(
    () => ({
      ratings: items.filter((i) => i.kind === "rating" && i.type === "MOVIE").length,
      wishes: items.filter((i) => i.kind === "wish" && i.type === "MOVIE").length,
      tv: items.filter((i) => i.type === "TV").length,
    }),
    [items],
  );

  const result = useMemo(() => buildExport(items, matches, resolutions, opts), [items, matches, resolutions, opts]);

  const attention = useMemo(() => {
    const seen = new Set<string>();
    const out: WatchaItem[] = [];
    for (const it of items) {
      if (it.type === "TV" || seen.has(it.code)) continue;
      seen.add(it.code);
      if (resolveTmdb(it, matches, {}, opts.acceptSingle) === null) out.push(it);
    }
    return out;
  }, [items, matches, opts.acceptSingle]);

  const pct = progress?.total ? Math.min(100, Math.round(((progress.done ?? 0) / progress.total) * 100)) : null;

  const handled = attention.filter((it) => resolutions[it.code] !== undefined).length;

  return (
    <main className="narrow">
      <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.04em", margin: "44px 0 4px" }}>가져오기</h1>
      <p className="muted">
        <a href="/">← 처음으로</a>
      </p>

      {error && <div className="msg err">{error}</div>}
      {warnings.map((w, i) => (
        <div key={i} className="msg warn">
          {w}
        </div>
      ))}

      {phase === "idle" && (
        <>
          <div className="card">
            <h3>왓챠피디아에서 수집</h3>
            {hasOpener ? (
              <p className="muted" style={{ marginTop: 6 }}>
                왓챠피디아 탭에서 수집이 시작되면 이곳에 진행 상황이 나와요. 아직이라면 그 탭으로 돌아가 북마크가 동작하는지
                확인하세요.
              </p>
            ) : (
              <p className="muted" style={{ marginTop: 6 }}>
                왓챠피디아에서 북마크를 누르면 이 페이지가 열리고 자동으로 연결돼요. 북마크는 <a href="/">첫 화면</a>에서 설치해요.
              </p>
            )}
          </div>
          <div className="card">
            <h3>CSV 파일로 시작</h3>
            <p className="muted" style={{ marginTop: 6 }}>
              수집 스크립트가 만든 CSV를 올려요. 별점 파일과 보고싶어요 파일을 함께 골라도 돼요. 파일은 이 브라우저에서만 읽어요.
            </p>
            <label className="btn fill" style={{ marginTop: 6 }}>
              CSV 파일 선택
              <input className="sr" type="file" accept=".csv,text/csv" multiple onChange={(e) => void onFiles(e.target.files)} />
            </label>
          </div>
        </>
      )}

      {(phase === "collecting" || phase === "matching") && (
        <div className="card">
          <h3>{phase === "collecting" ? "왓챠피디아에서 수집하는 중" : "영화 정보를 맞춰보는 중"}</h3>
          <div className="progress">
            <div style={{ width: `${pct ?? 5}%` }} />
          </div>
          <p className="muted small">{progress?.text}</p>
          {phase === "collecting" && (
            <p className="muted small">
              왓챠피디아 탭을 닫지 마세요. 요청이 몰리면 자동으로 기다렸다가 이어서 해요.
            </p>
          )}
        </div>
      )}

      {phase === "review" && (
        <>
          <div className="stats">
            <div className="stat">
              <b>{counts.ratings}</b>별점(영화)
            </div>
            <div className="stat">
              <b>{counts.wishes}</b>보고싶어요(영화)
            </div>
            <div className="stat dim">
              <b>{counts.tv}</b>TV (제외)
            </div>
          </div>

          <h2>옵션</h2>
          <div className="options">
            <label className="opt">
              <input
                type="checkbox"
                checked={opts.acceptSingle}
                onChange={(e) => setOpts({ ...opts, acceptSingle: e.target.checked })}
              />
              <span>
                <b>추정 매칭도 자동 포함</b>
                <br />
                <span className="muted small">연도가 같고 후보가 1개뿐인 경우. 번역명이 달라서 놓친 작품을 많이 잡아줘요.</span>
              </span>
            </label>
            <label className="opt">
              <input
                type="checkbox"
                checked={opts.includeDates}
                onChange={(e) => setOpts({ ...opts, includeDates: e.target.checked })}
              />
              <span>
                <b>감상일 포함</b>
                <br />
                <span className="muted small">날짜가 있는 작품은 Letterboxd 다이어리에 그 날짜로 기록돼요.</span>
              </span>
            </label>
            <label className="opt">
              <input
                type="checkbox"
                checked={opts.includeReviews}
                onChange={(e) => setOpts({ ...opts, includeReviews: e.target.checked })}
              />
              <span>
                <b>코멘트를 리뷰로 포함</b>
                <br />
                <span className="muted small">Letterboxd에서 공개 리뷰가 될 수 있어요. 감상일이 없는 작품도 날짜 없는 리뷰로 올라가요.</span>
              </span>
            </label>
          </div>

          <h2>
            확인이 필요한 작품 <span className="muted" style={{ fontWeight: 500 }}>{attention.length ? `${handled} / ${attention.length}` : "0"}</span>
          </h2>
          {attention.length === 0 ? (
            <div className="msg ok">모든 작품이 자동으로 맞춰졌어요.</div>
          ) : (
            <>
              <p className="muted small">
                위가 내 왓챠 기록이고, 아래가 Letterboxd에 올라갈 영화 후보예요. 맞는 포스터를 누르세요. 고르지 않은 작품은 이번 파일에서 빠져요.
              </p>
              <div className="shelf">
                {attention.map((it) => {
                  const m = matches[matchKey(it)];
                  const cur = resolutions[it.code];
                  const set = (v: number | "skip" | undefined) => {
                    const r = { ...resolutions };
                    if (v === undefined) delete r[it.code];
                    else r[it.code] = v;
                    setResolutions(r);
                  };
                  const state = cur === "skip" ? "skipped" : cur !== undefined ? "picked" : "pending";
                  const cands = m?.cands ?? [];
                  return (
                    <div className="review-item" data-state={state} key={it.code}>
                      <div className="review-from">
                        <h4>
                          <a href={it.url} target="_blank" rel="noreferrer">
                            {it.title}
                          </a>
                        </h4>
                        <span className="meta">
                          {it.year ?? "연도 없음"}
                          {it.rating != null ? (
                            <>
                              {" "}
                              <span className="rate">★ {it.rating}</span>
                            </>
                          ) : it.kind === "wish" ? (
                            " 보고싶어요"
                          ) : null}
                          
                        </span>
                        {m?.kind === "single" && <span className="tag">추정</span>}
                        {state === "skipped" && <span className="tag dark">건너뜀</span>}
                      </div>
                      <div className="review-to">
                        {cands.length > 0 ? (
                          <div className="posters">
                            {cands.map((c) => (
                              <div className="poster-wrap" key={c.id}>
                                <label className="poster">
                                  <input
                                    className="sr"
                                    type="radio"
                                    name={`r-${it.code}`}
                                    checked={cur === c.id}
                                    onChange={() => set(c.id)}
                                  />
                                  <span className="poster-img">
                                    <Poster path={c.posterPath} />
                                    <i className="tick" aria-hidden="true">
                                      ✓
                                    </i>
                                  </span>
                                  <span className="poster-title">{c.title}</span>
                                  <span className="poster-meta">
                                    {c.originalTitle !== c.title ? `${c.originalTitle} · ` : ""}
                                    {c.year ?? "?"}
                                  </span>
                                </label>
                                <a className="poster-link" href={`https://www.themoviedb.org/movie/${c.id}`} target="_blank" rel="noreferrer">
                                  TMDB에서 보기
                                </a>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="hint">비슷한 영화를 찾지 못했어요. TMDB 주소를 직접 넣거나 건너뛰세요.</p>
                        )}
                        <div className="chips">
                          <label className="chip">
                            <input className="sr" type="radio" name={`r-${it.code}`} checked={cur === "skip"} onChange={() => set("skip")} />
                            <span>건너뛰기</span>
                          </label>
                          <label className="chip">
                            <input className="sr" type="radio" name={`r-${it.code}`} checked={cur === undefined} onChange={() => set(undefined)} />
                            <span>보류</span>
                          </label>
                          <input
                            className="idinput"
                            placeholder="TMDB 영화 주소나 ID 붙여넣기"
                            aria-label={`${it.title}의 TMDB 영화 주소 또는 ID`}
                            onChange={(e) => {
                              const id = parseTmdbId(e.target.value);
                              if (id) set(id);
                            }}
                          />
                          {typeof cur === "number" && !cands.some((c) => c.id === cur) && (
                            <span className="muted small">TMDB {cur} 선택됨</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <h2>내려받기</h2>
          <div className="stats small-stats">
            <div className="stat">
              <b>{result.counts.ratings}</b>별점
            </div>
            <div className="stat">
              <b>{result.counts.watchlist}</b>워치리스트
            </div>
            <div className="stat warn">
              <b>{result.counts.unresolved}</b>확인 필요(제외)
            </div>
            <div className="stat">
              <b>{result.counts.duplicates}</b>중복 제외
            </div>
          </div>
          <div className="downloads">
            <div className="btn-row">
              {result.ratingFiles.map((f, i) => (
                <button className="primary" key={`r${i}`} onClick={() => download(`watcha2letter-ratings-${i + 1}.csv`, f)}>
                  별점 파일 {result.ratingFiles.length > 1 ? `${i + 1}/${result.ratingFiles.length} ` : ""}받기
                </button>
              ))}
              {result.watchlistFiles.map((f, i) => (
                <button className="primary" key={`w${i}`} onClick={() => download(`watcha2letter-watchlist-${i + 1}.csv`, f)}>
                  워치리스트 파일 {result.watchlistFiles.length > 1 ? `${i + 1}/${result.watchlistFiles.length} ` : ""}받기
                </button>
              ))}
              {result.unresolvedItems.length > 0 && (
                <button className="org" onClick={() => download("watcha2letter-needs-check.csv", unresolvedCsv(result.unresolvedItems, matches))}>
                  확인 필요 목록 받기
                </button>
              )}
            </div>
            {result.counts.ratings + result.counts.watchlist === 0 && (
              <p className="muted small">내려받을 항목이 없어요. 옵션이나 확인이 필요한 작품을 살펴보세요.</p>
            )}
          </div>

          <h2>Letterboxd에 올리기</h2>
          <div className="card">
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              <li>
                별점 파일은 로그인한 상태로{" "}
                <a href="https://letterboxd.com/import/" target="_blank" rel="noreferrer">
                  letterboxd.com/import
                </a>
                에서 올려요. 파일이 여러 개면 하나씩 올려요.
              </li>
              <li>
                워치리스트 파일은{" "}
                <a href="https://letterboxd.com/watchlist/" target="_blank" rel="noreferrer">
                  내 워치리스트
                </a>{" "}
                오른쪽의 &quot;Import films to watchlist&quot;로 올려요.
              </li>
              <li>
                <b>확정하기 전 미리보기</b>에서 엉뚱한 영화가 붙지 않았는지 확인하세요. 확정하면 되돌릴 수 없어요.
              </li>
            </ol>
          </div>

          <div className="row" style={{ marginTop: 18 }}>
            <button onClick={reset}>처음부터 다시</button>
            <button
              onClick={() => {
                clearMatchCache();
                void startMatching(itemsRef.current);
              }}
            >
              매칭 캐시 지우고 다시 맞추기
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            이 탭을 닫으면 수집한 데이터는 사라져요. 맞춘 결과(제목·연도별)만 이 브라우저에 남아서, 다시 할 때 빨라져요.
          </p>
        </>
      )}
    </main>
  );
}
