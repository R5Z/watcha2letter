"use client";

import { useEffect, useRef, useState } from "react";

export function bookmarkletCode(appOrigin: string): string {
  return (
    "javascript:(function(){" +
    `var a=${JSON.stringify(appOrigin)};` +
    "window.__w2l_win=window.open(a+'/import','watcha2letter');" +
    "var s=document.createElement('script');" +
    "s.src=a+'/collector.js?t='+Date.now();" +
    "document.body.appendChild(s)})()"
  );
}

export function BookmarkletLink() {
  const ref = useRef<HTMLAnchorElement>(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const c = bookmarkletCode(window.location.origin);
    setCode(c);
    ref.current?.setAttribute("href", c);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
    }
  }

  return (
    <div>
      <div className="row">
        <a
          ref={ref}
          className="bookmarklet"
          draggable
          onClick={(e) => {
            e.preventDefault();
            alert("이 버튼은 클릭하지 말고, 브라우저 북마크바로 끌어다 놓으세요.");
          }}
        >
          왓챠투레터 수집
        </a>
        <button type="button" onClick={copy} disabled={!code}>
          {copied ? "복사됨" : "북마크 주소 복사"}
        </button>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        북마크바가 안 보이면 <code>Cmd/Ctrl + Shift + B</code>. 끌어다 놓기가 안 되면 &quot;북마크 주소 복사&quot; 후 새 북마크의
        URL 칸에 붙여넣으세요.
      </p>
    </div>
  );
}
