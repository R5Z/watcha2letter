import { BookmarkletLink } from "@/components/BookmarkletLink";
import { Footer } from "@/components/Footer";

const REPO = process.env.NEXT_PUBLIC_REPO_URL;

export default function Home() {
  return (
    <main>
      <section className="hero">
        <div className="ticket" aria-hidden="true">
          <div className="ticket-from">
            <span className="ticket-site">왓챠피디아</span>
            <span className="ticket-title">이터널 선샤인</span>
            <span className="ticket-stars">★ 5</span>
          </div>
          <div className="ticket-to">
            <span className="ticket-site">Letterboxd</span>
            <span className="ticket-title">Eternal Sunshine of the Spotless Mind</span>
            <span className="ticket-stars">★★★★★</span>
          </div>
        </div>
        <h1>왓챠투레터</h1>
        <div className="en">Watcha2Letter</div>
        <p className="lead">왓챠피디아에 쌓아둔 별점과 보고싶어요를 Letterboxd로.</p>
        <div className="row">
          <a className="btn fill" href="#how">
            왓챠투레터 시작
          </a>
          <a className="btn org" href="/import">
            CSV로 시작
          </a>
        </div>
      </section>

      <section id="how" style={{ marginTop: 112 }}>
        <h2 style={{ margin: "0 0 40px", fontSize: 28 }}>이렇게 하세요</h2>
        <ol className="timeline">
          <li>
            <h3>북마크 설치</h3>
            <p>아래 버튼을 브라우저의 북마크바로 끌어다 놓으세요.</p>
            <div className="tools">
              <BookmarkletLink />
            </div>
          </li>
          <li>
            <h3>왓챠피디아에서 클릭</h3>
            <p>
              <a href="https://pedia.watcha.com" target="_blank" rel="noreferrer">
                pedia.watcha.com
              </a>
              에 로그인한 뒤 화면에서 설치한 북마크를 클릭하세요. 새 탭이 열리고 별점과 보고싶어요 목록을 읽어와요.
            </p>
          </li>
          <li>
            <h3>영화 확인</h3>
            <p>영화 정보(TMDB)와 자동으로 매칭해요. 애매한 작품은 포스터를 보고 직접 선택하세요.</p>
          </li>
          <li>
            <h3>Letterboxd에 올리기</h3>
            <p>
              받은 CSV를{" "}
              <a href="https://letterboxd.com/import/" target="_blank" rel="noreferrer">
                가져오기 페이지
              </a>
              에 올려요. 확정 전 미리보기를 꼭 확인하세요.
            </p>
          </li>
        </ol>
      </section>

      <section className="split">
        <h2>
          안전하게
          <br />
          처리돼요
        </h2>
        <ul className="rules">
          <li>
            <b>비밀번호를 요구하지 않습니다.</b> 데이터는 이미 로그인된 사용자의 브라우저에서만 읽어요.
          </li>
          <li>
            별점과 코멘트는 서버에 저장하지 않고 <b>제목과 연도</b>만 매칭용으로 TMDB로 보내요.
          </li>
          <li>Letterboxd에서 공개 리뷰로 남기고 싶다면 코멘트 옮기기도 옵션에서 켤 수 있어요.</li>
          <li>Letterboxd는 영화 중심 서비스로 TV 시리즈·책·웹툰 별점은 옮기지 않아요.</li>
          {REPO && (
            <li>
              소스 코드가 공개돼 있어서 어떻게 동작하는지 직접 확인할 수 있어요.{" "}
              <a href={REPO} target="_blank" rel="noreferrer">
                GitHub에서 보기
              </a>
            </li>
          )}
        </ul>
      </section>

      <p className="muted small" style={{ marginTop: 40 }}>
        왓챠피디아의 내부 방식이 바뀌면 수집이 동작하지 않을 수 있어요. 그럴 땐{" "}
        {REPO ? (
          <a href={`${REPO}/issues`} target="_blank" rel="noreferrer">
            GitHub 이슈
          </a>
        ) : (
          "이슈"
        )}
        로 알려주세요.
      </p>
      <Footer />
    </main>
  );
}
