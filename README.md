# 왓챠투레터 (watcha2letter)

왓챠피디아의 **별점**과 **보고싶어요**를 [Letterboxd](https://letterboxd.com) 가져오기용 CSV로 바꿔주는 비상업 도구예요.
Letterboxd에 올리는 마지막 단계는 사용자가 직접 해요. (Letterboxd 공식 가져오기가 CSV 업로드 방식이에요.)

> 비공식 프로젝트예요. 왓챠피디아·Letterboxd·TMDB와 무관해요.

## 동작 방식

```
왓챠피디아 탭                         왓챠투레터 탭 (이 앱)                    TMDB
─────────────                         ─────────────────────                    ────
북마크 클릭
  ├─ window.open(/import) ──────────▶ 열림, "ready" 신호를 주기적으로 보냄
  └─ /collector.js 로드·실행
      로그인된 세션으로 별점·보고싶어요 수집
      (비밀번호·쿠키는 읽지 않음)
      └─ postMessage(결과) ─────────▶ 결과 수신 → "ack"
                                       제목+연도로 매칭 ──▶ /api/tmdb/search ──▶ 검색
                                       애매한 작품은 후보에서 선택
                                       Letterboxd CSV 생성(1MB 단위 분할)
                                       └─ 사용자가 다운로드해서 Letterboxd에 업로드
```

- 별점·코멘트는 **서버에 저장하지 않아요.** 모두 브라우저 안에서만 처리돼요.
- 서버는 TMDB 키를 숨기는 프록시(`app/api/tmdb/search`) 하나뿐이고, 제목과 연도만 받아요.
- 연결이 안 되면(팝업 차단 등) 수집 스크립트가 CSV를 내려받고, `/import`에서 그 파일을 올리면 같은 과정을 이어가요.

## 시작하기

```bash
npm install
cp .env.example .env.local   # TMDB 키 입력 (아래 참고)
npm run dev                  # http://localhost:3000
```

TMDB 키: [themoviedb.org](https://www.themoviedb.org) → 설정 → API 에서 발급하고, `TMDB_READ_TOKEN`(Read Access Token) 또는 `TMDB_API_KEY`(v3 키) 중 하나를 넣어요.
공개 서비스로 낼 때는 개인용 키와 **별도로 서비스용 키**를 신청하세요. (앱 이름, URL, 비상업적 용도를 정확히 기재)

### 로컬에서 북마클릿 시험하기

`http://localhost:3000`은 http라서, https인 왓챠피디아 페이지에서 스크립트를 불러올 때 **혼합 콘텐츠로 차단**돼요.
로컬 개발 중에 실제 왓챠피디아로 시험하려면 https 터널(예: Cloudflare Tunnel, ngrok)을 열고 그 주소에서 첫 화면을 열어 북마크를 설치하세요.
북마크는 설치한 페이지의 주소(origin)를 기억해요.

### 배포 (Vercel)

1. 저장소를 Vercel에 연결해요.
2. 환경변수 `TMDB_READ_TOKEN`을 설정해요.
3. 배포된 주소에서 첫 화면을 열어 북마크를 설치하고 실제 왓챠피디아에서 시험해요.

## 명령어

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` / `npm start` | 프로덕션 빌드 / 실행 |
| `npm test` | 단위 테스트 (매칭, CSV, 프록시) |
| `npm run typecheck` | 타입 검사 |

## 구조

```
public/collector.js          왓챠피디아에서 실행되는 수집 스크립트 (순수 JS, 의존성 없음)
components/BookmarkletLink   북마클릿 주소 생성 (이 사이트 주소를 심음)
components/ImportFlow        수집 수신 → 매칭 → 검토 → 내보내기 화면
lib/matching.ts              TMDB 후보 중 정답 고르기 (exact / single / none)
lib/letterboxd.ts            Letterboxd CSV 생성·분할, 내보내기 옵션
lib/tmdbClient.ts            동시 요청 제한, 429 재시도, 브라우저 캐시
lib/csv.ts, lib/watcha.ts    CSV 읽기
app/api/tmdb/search          TMDB 프록시 (키 은닉, 출처 확인, IP별 제한, 필요한 필드만 전달)
tests/                       vitest
```

### 매칭 규칙

보수적으로 판단해요. 잘못된 영화가 조용히 들어가는 것보다, 사람이 한 번 확인하는 편이 낫기 때문이에요.

- **exact**: 제목(한글 또는 원제)이 정확히 일치하고 개봉연도 차이가 1년 이내 → 자동 포함
- **single**: 연도가 같은 검색 결과가 1건뿐이지만 제목이 다름 → 옵션을 켜면 포함
- **none**: 그 외 → 후보 5개를 보여주고 사용자가 선택, 건너뛰기, TMDB 주소 직접 입력

## 알아둘 점 · 유지보수

- **왓챠피디아 내부 API에 의존해요.** 공식 API가 없어서, 로그인된 웹앱이 쓰는 주소와 헤더를 그대로 써요.
  바뀌면 수집이 깨져요. 고칠 곳은 `public/collector.js`의 `HEADERS`(`x-frograms-*`, `accept` 버전)와 API 주소들이에요.
  깨졌을 때는 왓챠피디아에서 F12 → Network → Fetch/XHR로 실제 요청의 헤더와 주소를 확인하면 돼요.
- 서버가 요청 빈도를 제한해요(429). 수집은 요청 간 0.4초 간격 + 자동 대기·재시도로 조절해요.
- 왓챠피디아가 외부 스크립트 로드(CSP)나 `window.open` 연결(COOP)을 막으면 북마클릿이 동작하지 않을 수 있어요.
  그때는 CSV 대체 경로로 이어져요. 필요하면 수집 코드를 북마크 안에 직접 넣는 방식이나 확장 프로그램으로 바꿀 수 있어요.
- 코멘트는 **기본적으로 옮기지 않아요.** Letterboxd에서 공개 리뷰가 될 수 있어서, 사용자가 옵션을 켰을 때만 포함해요.
- TV 시리즈·책·웹툰은 옮기지 않아요. Letterboxd가 영화 중심이에요.
- Letterboxd 가져오기는 확정 후 **되돌릴 수 없어요.** 안내 화면에서 미리보기 확인을 강조하고 있어요.

## 공개 전 체크리스트

- [ ] 왓챠피디아 이용약관에서 자동 수집 관련 조항 확인
- [ ] TMDB API 이용약관 확인 (비상업 조건, **캐싱 조항**) — 현재 구현은 서버·CDN에 TMDB 데이터를 저장하지 않고(`no-store`), 매칭 결과는 사용자 브라우저에만 캐시해요
- [ ] TMDB 서비스용 API 키 발급, 출처 표기에 **TMDB 공식 로고** 추가 (`components/Footer.tsx`, About/Credits 영역)
- [ ] TMDB 요청 한도 확인 후 필요하면 프록시 제한을 공유 저장소(Redis 등) 기반으로 교체
- [ ] 개인용으로 쓰던 TMDB 키 재발급
- [ ] 이슈 템플릿에 "수집 실패 시 확인할 것"(콘솔 에러, 요청 헤더 이름) 안내 추가

## 라이선스

MIT — `LICENSE` 참고.
