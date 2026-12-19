import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "왓챠투레터",
  description: "왓챠피디아 별점과 보고싶어요를 Letterboxd로 옮기는 비상업 도구",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ecebe7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&family=Space+Grotesk:wght@500;700&display=swap"
        />
      </head>
      <body>
        <div className="wrap">
          <p className="pc-notice" role="note">
            <b>PC 브라우저에서 이용해주세요.</b> 북마크로 수집하는 방식이라 모바일에서는 동작하지 않아요.
          </p>
          <div className="topbar">
            <a className="brand" href="/">
              Watcha2Letter
            </a>
            <span className="side">PC 전용 · 비상업 · 비공식</span>
          </div>
          {children}
        </div>
        <Analytics />
      </body>
    </html>
  );
}
