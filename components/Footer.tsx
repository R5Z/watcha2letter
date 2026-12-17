import { existsSync } from "node:fs";
import { join } from "node:path";

export function Footer() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const name = process.env.NEXT_PUBLIC_CONTACT_NAME;
  const repo = process.env.NEXT_PUBLIC_REPO_URL;
  const hasLogo = existsSync(join(process.cwd(), "public", "tmdb-logo.svg"));

  return (
    <footer>
      <p>
        Watcha2Letter(왓챠투레터)는 개인이 만든 <b>비상업·비공식</b> 도구입니다. 왓챠피디아, Letterboxd와 무관하며 광고·결제·후원이 없습니다.
      </p>
      {(name || email || repo) && (
        <p>
          만든이 {name ?? ""}
          {email && (
            <>
              {" · "}
              <a href={`mailto:${email}`}>{email}</a>
            </>
          )}
          {repo && (
            <>
              {" · "}
              <a href={repo} target="_blank" rel="noreferrer">
                GitHub
              </a>
              {" · "}
              <a href={`${repo}/issues`} target="_blank" rel="noreferrer">
                오류 제보
              </a>
            </>
          )}
        </p>
      )}
      <div className="tmdb">
        {hasLogo && (
          <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" aria-label="TMDB">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/tmdb-logo.svg" alt="TMDB" height={12} />
          </a>
        )}
        <span>
          This product uses the TMDB API but is not endorsed or certified by TMDB. 영화 정보 매칭에 TMDB API를 사용합니다.
        </span>
      </div>
    </footer>
  );
}
