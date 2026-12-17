/*
 * 왓챠투레터 수집 스크립트
 *
 * 북마클릿이 왓챠피디아(pedia.watcha.com) 페이지에서 이 파일을 불러와 실행한다.
 * - 로그인된 본인 브라우저 세션으로 본인 별점·보고싶어요를 읽는다.
 * - 비밀번호·쿠키·토큰은 읽거나 전송하지 않는다.
 * - 결과는 이 스크립트를 내려준 웹앱 창으로만 postMessage 한다. (그 외 서버로 전송하지 않음)
 * - 웹앱 창과 연결되지 않으면 CSV 파일 두 개를 내려받는다.
 */
(function () {
  "use strict";

  var ME = document.currentScript;
  var APP = null;
  try {
    APP = new URL(ME.src).origin;
  } catch (e) {
    /* ignore */
  }
  if (!APP) {
    alert("왓챠투레터: 수집 스크립트 주소를 확인할 수 없어요.");
    return;
  }
  if (location.hostname !== "pedia.watcha.com") {
    alert("왓챠투레터: 왓챠피디아(pedia.watcha.com)에 로그인한 상태에서 실행해주세요.");
    return;
  }
  if (window.__w2l_running) {
    alert("왓챠투레터: 이미 수집 중이에요. 진행 상황은 화면 위쪽 바를 확인하세요.");
    return;
  }
  window.__w2l_running = true;

  var appWin = window.__w2l_win || null;
  var CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  var PAGE_DELAY_MS = 400;

  function randomId() {
    var a = crypto.getRandomValues(new Uint8Array(30));
    var s = "web-";
    for (var i = 0; i < a.length; i++) s += CHARS[a[i] % 62];
    return s;
  }

  var HEADERS = {
    accept: "application/vnd.frograms+json;version=2.1.0",
    "x-frograms-app-code": "Galaxy",
    "x-frograms-client": "Galaxy-Web-App",
    "x-frograms-client-version": "2.1.0",
    "x-frograms-device-identifier": randomId(),
    "x-frograms-galaxy-language": "ko",
    "x-frograms-galaxy-region": "KR",
    "x-frograms-version": "2.1.0",
  };

  function sleep(ms) {
    return new Promise(function (r) {
      setTimeout(r, ms);
    });
  }

  /* ---------- 웹앱 창과의 통신 ---------- */
  // 웹앱 창이 "ready"를 보내기 전에는 아무것도 보내지 않는다.
  // (보낸 메시지가 있으면 웹앱이 "연결됨"으로 보고 ready 신호를 멈추기 때문)
  var ready = false;
  var acked = false;
  var lastProgress = null;
  var queue = [];

  function rawPost(msg) {
    msg.w2l = 1;
    try {
      if (appWin && !appWin.closed) appWin.postMessage(msg, APP);
    } catch (e) {
      /* ignore */
    }
  }

  function post(msg) {
    if (ready) return rawPost(msg);
    if (msg.type === "progress") lastProgress = msg;
    else queue.push(msg);
  }

  window.addEventListener("message", function (e) {
    if (e.origin !== APP || !e.data || e.data.w2l !== 1) return;
    if (e.data.type === "ready") {
      if (!ready) {
        ready = true;
        queue.forEach(rawPost);
        queue = [];
        if (lastProgress) rawPost(lastProgress);
      }
    } else if (e.data.type === "ack") {
      acked = true;
    }
  });

  /* ---------- 진행 표시 바 ---------- */
  var oldBar = document.getElementById("w2l-bar");
  if (oldBar) oldBar.remove();
  var bar = document.createElement("div");
  bar.id = "w2l-bar";
  bar.style.cssText =
    "position:fixed;left:0;top:0;right:0;z-index:2147483647;padding:12px 20px;background:#fff;color:#222;" +
    "font:14px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;border-bottom:1px solid #ddd;display:flex;gap:12px;align-items:center";
  var barText = document.createElement("span");
  barText.style.flex = "1";
  var barClose = document.createElement("button");
  barClose.textContent = "닫기";
  barClose.style.cssText = "border:1px solid #ccc;background:#f6f6f6;border-radius:6px;padding:4px 10px;cursor:pointer";
  barClose.onclick = function () {
    bar.remove();
  };
  bar.appendChild(barText);
  bar.appendChild(barClose);
  document.body.appendChild(bar);

  function say(text, done, total) {
    barText.textContent = "왓챠투레터: " + text;
    post({ type: "progress", text: text, done: done, total: total });
  }

  /* ---------- API ---------- */
  async function api(path) {
    var url = path.indexOf("http") === 0 ? path : location.origin + path;
    for (var attempt = 0; ; attempt++) {
      var r = await fetch(url, { credentials: "include", headers: HEADERS });
      if (r.status === 429 && attempt < 6) {
        var wait = 15000 * (attempt + 1);
        say("요청 제한(429) — " + wait / 1000 + "초 대기 후 재시도 (" + (attempt + 1) + "/6)");
        await sleep(wait);
        continue;
      }
      if (!r.ok) throw new Error(r.status + " " + path + " " + (await r.text()).slice(0, 160));
      return r.json();
    }
  }

  /** 첫 페이지가 성공하는 주소를 찾아 끝까지 읽는다. */
  async function collect(bases, label, onCount) {
    var lastErr = "";
    for (var i = 0; i < bases.length; i++) {
      var base = bases[i];
      var first;
      try {
        first = await api(base + "?size=30");
      } catch (e1) {
        if (/^429/.test(e1.message)) throw e1;
        try {
          first = await api(base);
        } catch (e2) {
          if (/^429/.test(e2.message)) throw e2;
          lastErr = e2.message;
          continue;
        }
      }
      var out = [];
      var body = first;
      var prev = null;
      var cur = base;
      for (;;) {
        var page = body.result || body;
        var items = page.result || [];
        out.push.apply(out, items);
        onCount(out.length);
        var next = page.next_uri || null;
        if (!next || next === prev || next === cur) break;
        prev = cur;
        cur = next;
        await sleep(PAGE_DELAY_MS);
        body = await api(next);
      }
      return out;
    }
    throw new Error(label + " API 주소를 찾지 못했어요 (" + lastErr + ")");
  }

  function fmtDate(d) {
    if (!d) return "";
    var x = new Date(d);
    if (isNaN(x)) return "";
    return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2);
  }

  function toYear(v) {
    var n = parseInt(v, 10);
    return isFinite(n) ? n : null;
  }

  function baseItem(c, type, kind) {
    return {
      code: c.code,
      url: "https://pedia.watcha.com/ko-KR/contents/" + c.code,
      title: c.title || "",
      originalTitle: c.original_title || "",
      type: type,
      year: toYear(c.year),
      directors: (c.director_names || []).join(", "),
      rating: null,
      watchedDate: "",
      review: "",
      spoiler: false,
      kind: kind,
    };
  }

  /* ---------- CSV (연결 실패 시 대체 경로) ---------- */
  function csvEsc(v) {
    return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  }
  function toCsv(items, kind) {
    var head =
      kind === "rating"
        ? "ID,URL,Title,OriginalTitle,Type,Year,Directors,Rating,WatchedDate,RatedDate,Review,Spoiler"
        : "ID,URL,Title,OriginalTitle,Type,Year,Directors";
    var rows = items
      .filter(function (it) {
        return it.kind === kind;
      })
      .map(function (it) {
        var base = [it.code, it.url, it.title, it.originalTitle, it.type, it.year, it.directors];
        if (kind === "rating") base = base.concat([it.rating, it.watchedDate, "", it.review, it.spoiler]);
        return base.map(csvEsc).join(",");
      });
    return "\ufeff" + head + "\n" + rows.join("\n");
  }
  function download(name, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8;" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------- 메인 ---------- */
  (async function main() {
    try {
      var link = document.querySelector('a[href*="/users/"]');
      var m = link && link.href.match(/\/users\/([^\/?#]+)/);
      if (!m) throw new Error("프로필 링크를 못 찾았어요. 왓챠피디아 홈에서 로그인한 상태로 실행해주세요.");
      var uid = m[1];

      var total = 0;
      try {
        var u = await api("/api/users/" + uid);
        total = (u.result || u).ratings_count || 0;
      } catch (e) {
        if (/^(401|403)/.test(e.message)) throw new Error("로그인이 필요하거나 접근이 거부됐어요: " + e.message);
      }

      var items = [];
      var counts = { ratings: 0, wishes: 0 };
      var progress = function () {
        say("별점 " + counts.ratings + (total ? " / 약 " + total : "") + " · 보고싶어요 " + counts.wishes, counts.ratings, total);
      };
      say("수집을 시작합니다…");

      var cats = [
        ["movies", "MOVIE"],
        ["tv_seasons", "TV"],
      ];

      // 1) 별점 + 코멘트(감상일·리뷰)
      for (var i = 0; i < cats.length; i++) {
        var cat = cats[i][0];
        var type = cats[i][1];
        var base = "/api/users/" + uid + "/contents/" + cat;
        var before = counts.ratings;
        var ratings = await collect([base + "/ratings"], "별점", function (n) {
          counts.ratings = before + n;
          progress();
        });
        var comments = await collect([base + "/comments"], "코멘트", function () {
          progress();
        });
        var cmap = {};
        comments.forEach(function (c) {
          if (c.content && c.content.code) cmap[c.content.code] = c;
        });
        ratings.forEach(function (it) {
          var c = it.content || {};
          var a = it.user_content_action || {};
          if (!c.code) return;
          var cm = cmap[c.code];
          var x = baseItem(c, type, "rating");
          x.rating = a.rating != null ? a.rating / 2 : null;
          x.watchedDate = fmtDate((cm && cm.user_content_action && cm.user_content_action.watched_at) || a.watched_at);
          x.review = ((cm && cm.text) || it.text || "").trim();
          x.spoiler = !!(cm && cm.spoiler);
          items.push(x);
        });
      }

      // 2) 보고싶어요 (실패해도 별점은 계속 진행)
      var warning = "";
      for (var j = 0; j < cats.length; j++) {
        var wcat = cats[j][0];
        var wtype = cats[j][1];
        var wbase = "/api/users/" + uid + "/contents/" + wcat;
        var wbefore = counts.wishes;
        try {
          var wishes = await collect([wbase + "/wishes", wbase + "/wishlist", wbase + "/wanted"], "보고싶어요", function (n) {
            counts.wishes = wbefore + n;
            progress();
          });
          wishes.forEach(function (it) {
            var c = it.content || it;
            if (c && c.code) items.push(baseItem(c, wtype, "wish"));
          });
        } catch (e) {
          if (/^429/.test(e.message)) throw e;
          warning = "보고싶어요(" + wcat + ")를 가져오지 못했어요: " + e.message;
        }
      }
      if (warning) post({ type: "warning", text: warning });

      var nR = items.filter(function (x) {
        return x.kind === "rating";
      }).length;
      var nW = items.length - nR;
      say("수집 완료 — 별점 " + nR + "건, 보고싶어요 " + nW + "건");

      // 웹앱 창으로 전달 (연결 확인 후), 안 되면 CSV 다운로드
      var deadline = Date.now() + 6000;
      while (!ready && Date.now() < deadline && appWin && !appWin.closed) await sleep(300);
      if (ready) {
        for (var tries = 0; tries < 3 && !acked; tries++) {
          post({ type: "result", items: items });
          var t0 = Date.now();
          while (!acked && Date.now() - t0 < 2500) await sleep(200);
        }
      }
      if (acked) {
        barText.textContent = "왓챠투레터: 완료! 열린 왓챠투레터 탭에서 이어서 진행하세요. (이 바는 닫아도 돼요)";
      } else {
        download(uid + "-watchapedia.csv", toCsv(items, "rating"));
        if (nW) download(uid + "-watchapedia-wishes.csv", toCsv(items, "wish"));
        barText.textContent =
          "왓챠투레터: 웹앱과 연결되지 않아 CSV 파일을 내려받았어요. 왓챠투레터 페이지에서 파일을 올려주세요.";
      }
    } catch (e) {
      var msg = (e && e.message) || String(e);
      barText.textContent = "왓챠투레터: 실패 — " + msg;
      post({ type: "error", text: msg });
      console.error("[왓챠투레터]", e);
    } finally {
      window.__w2l_running = false;
    }
  })();
})();
