import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        // 수집 스크립트는 왓챠피디아 페이지에서 불러가므로 항상 최신본을 받게 한다.
        source: "/collector.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      {
        // 가져오기 화면은 왓챠피디아 탭이 window.open으로 연다.
        // opener 관계가 끊기면 postMessage가 안 되므로 COOP를 걸지 않는다.
        source: "/import",
        headers: [{ key: "Referrer-Policy", value: "same-origin" }],
      },
    ];
  },
};

export default nextConfig;
