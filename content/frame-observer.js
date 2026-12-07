// 채팅 iframe(frame.pingpong.ai) 안에서 돈다.
// 제타의 채팅은 zeta-ai.io 페이지가 아니라 이 iframe 안에 그려지므로, 대사는 여기서 읽는다.
//
// 감지 방식 (셀렉터 없이, 문장 단위):
//   1. MutationObserver 기록에서 "글자가 바뀐 텍스트 노드"를 찾고, 그 노드가 속한 문단(가장 가까운 블록 요소)을 지켜본다.
//   2. 문단마다 "어디까지 내보냈는지"를 기억한다. 글자가 늘면 뒷부분에서 완성된 문장만 잘라 즉시 보낸다.
//      → AI 가 "…문을 두드렸다." 를 쓰는 순간 그 문장이 나간다. 답변 전체가 끝나길 기다리지 않는다.
//   3. 문단이 SETTLE_MS 동안 그대로면, 마침표 없이 끝난 나머지도 보낸다.
//   4. 모든 변화가 TURN_END_MS 동안 멈추면 "턴 끝"을 알린다. 배경·음악 판단은 이때 한다.
//
// 걸러 내는 것:
//   - 방에 들어온 직후 GRACE_MS 동안 그려지는 이전 대화 → 새 대사가 아니라 "초기 맥락"으로 한 번만 보낸다.
//   - 마지막으로 본 문단보다 위에 새로 생긴 문단 → 위로 스크롤해서 불러온 옛 대화.
//   - 입력창·버튼 안의 글자, UI 문구.
(() => {
  const ancestors = [...(location.ancestorOrigins || [])];
  if (!ancestors.some((o) => o.includes("zeta-ai.io"))) return;

  const { splitSentences, isUiLine } = globalThis.ZSD.sentences;

  const SETTLE_MS = 1000;
  const TURN_END_MS = 2500;
  const GRACE_MS = 3000;
  const INITIAL_CONTEXT = 16;
  const SKIP = "textarea, input, button, [contenteditable], [role=button]";

  const tracked = new WeakMap(); // 문단 → { done(보낸 내용), timer, ignore }
  const known = new Set(); // 이미 보낸(또는 초기 화면에 있던) 긴 문장. 다시 그려져도 중복으로 안 보낸다
  const recentShort = new Map(); // 짧은 문장("똑똑.")은 반복될 수 있어서 3초만 막는다
  const startedAt = Date.now();
  let turnTimer = null;
  let outbox = [];
  let outboxTimer = null;
  let debug = false;

  chrome.storage.local.get("debug").then(({ debug: d }) => (debug = !!d));
  chrome.storage.onChanged.addListener((c) => {
    if (c.debug) debug = !!c.debug.newValue;
  });

  const inGrace = () => Date.now() - startedAt < GRACE_MS;

  // 채팅창 안을 누르거나 타자를 치면 바깥 페이지에 알린다 → 소리를 켠다 (배지를 따로 안 눌러도 되게)
  let gestureAt = 0;
  for (const ev of ["pointerdown", "keydown"]) {
    addEventListener(ev, () => {
      if (Date.now() - gestureAt < 3000) return;
      gestureAt = Date.now();
      globalThis.ZSD.send({ type: "zsd:gesture" });
    }, true);
  }

  function send(msg) {
    if (debug) console.log("[ZSD frame]", msg);
    globalThis.ZSD.send(msg);
  }

  function blockOf(node) {
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (el && el !== document.body) {
      const d = getComputedStyle(el).display;
      if (d !== "inline" && d !== "contents") return el;
      el = el.parentElement;
    }
    return null;
  }

  function textBlocksUnder(node) {
    const blocks = new Set();
    if (node.nodeType === Node.TEXT_NODE) {
      const b = blockOf(node);
      if (b) blocks.add(b);
      return blocks;
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.nodeValue.trim()) continue;
      const b = blockOf(walker.currentNode);
      if (b) blocks.add(b);
    }
    return blocks;
  }

  // 마침표 없이 끝난 아주 짧은 줄은 대부분 화자 이름("김복순")이다.
  // 단, "똑똑" "쾅쾅"처럼 같은 글자가 반복되는 의성어는 남긴다.
  function looksLikeName(s) {
    return s.length <= 4 && !/[.!?…~]/.test(s) && !/(.)\1|(..)\2/.test(s);
  }

  // ── 화자 정보 (만화 모드용) ─────────────────────────────────────
  // 제타 클래스 이름에 기대지 않고 생김새로 찾는다:
  //   말풍선 위쪽/왼쪽의 작은 정사각 이미지 = 프로필, 그 근처의 짧은 글자 = 이름.
  //   오른쪽에 붙은 말풍선 = 내 메시지. 프로필이 없으면 지문(나레이션).
  function avatarIn(root, below) {
    let blank = null;
    for (const el of root.querySelectorAll("img, svg, [style*='background-image']")) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.width > 96 || Math.abs(r.width - r.height) > 6 || r.top > below + 8) continue;
      // 프로필 사진이 없는 인물은 회색 기본 아이콘(주소 없는 img 나 svg)이다. 사진이 있는 쪽을 먼저 찾고, 없으면 그것으로 인물로 본다
      // (기본 아이콘을 못 알아봐서 그 인물의 대사가 전부 나레이션으로 나왔다)
      if (el.tagName.toLowerCase() === "svg") {
        blank ||= { src: null, el };
        continue;
      }
      const src = el.tagName === "IMG" ? el.currentSrc || el.src : getComputedStyle(el).backgroundImage.match(/url\("?([^")]+)/)?.[1];
      if (src && !src.startsWith("data:")) return { src, el };
      blank ||= { src: null, el }; // 주소가 비어 있는 기본 프로필 img
    }
    return blank;
  }

  function nameNear(row, bubble, avatarEl) {
    const top = bubble.getBoundingClientRect().top;
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode.nodeValue.trim();
      const p = walker.currentNode.parentElement;
      if (!t || t.length > 24 || bubble.contains(p) || p.closest(SKIP)) continue;
      if (p.getBoundingClientRect().top <= top + 4 || (avatarEl && Math.abs(p.getBoundingClientRect().top - avatarEl.getBoundingClientRect().top) < 30)) return t;
    }
    return "";
  }

  function metaOf(el) {
    const r = el.getBoundingClientRect();
    const firstText = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let italic = false;
    while (firstText.nextNode()) {
      if (!firstText.currentNode.nodeValue.trim()) continue;
      italic = getComputedStyle(firstText.currentNode.parentElement).fontStyle === "italic";
      break;
    }
    if ((r.left + r.right) / 2 > innerWidth * 0.6 && r.left > innerWidth * 0.25) return { kind: "user", italic };
    let row = el.parentElement;
    for (let i = 0; row && row !== document.body && i < 8; i++, row = row.parentElement) {
      const av = avatarIn(row, r.top);
      if (av) {
        // 너무 위로 올라가 다른 사람의 줄까지 품었으면 멈춘다
        // 아이콘(data: 주소의 작은 그림 — 마지막 답 아래 버튼줄에 있다)은 사람이 아니다. 이걸 다른 사람으로 봐서 마지막 답이 늘 나레이션이 됐다
        const others = [...row.querySelectorAll("img")].filter((x) => {
          const xr = x.getBoundingClientRect(), src = x.currentSrc || x.src || "";
          return x !== av.el && xr.width >= 28 && xr.width <= 96 && Math.abs(xr.width - xr.height) <= 6 && !src.startsWith("data:") && src !== av.src;
        });
        if (others.length) break;
        return { kind: "char", italic, avatar: av.src || undefined, speaker: nameNear(row, el, av.el) };
      }
      if (row.getBoundingClientRect().height > innerHeight * 1.5) break;
    }
    return { kind: "narration", italic: true };
  }

  // 문단 하나에 행동 묘사(기울임·흐린 글자)와 대사가 섞여 있으므로 문장마다 따로 본다.
  // 그 문장이 들어 있는 글자 노드의 모양으로 판단한다. 스트리밍 중엔 * 가 날것으로 보이니 그것도 단서.
  const lum = (c) => {
    const [r, g, b] = (c.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  function styleOf(el, raw) {
    const key = raw.replace(/[*\s]/g, "").slice(0, 8);
    const nodes = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (w.currentNode.nodeValue.trim()) nodes.push(w.currentNode);
    if (!nodes.length) return {};
    const hit = nodes.find((n) => n.nodeValue.replace(/[*\s]/g, "").includes(key)) || nodes[0];
    const cs = getComputedStyle(hit.parentElement);
    const brightest = Math.max(...nodes.map((n) => lum(getComputedStyle(n.parentElement).color)));
    const dim = lum(cs.color) < brightest * 0.8;
    const italic = cs.fontStyle === "italic" || /^\s*\*/.test(raw) || hit.parentElement.closest("em, i") !== null;
    return { italic: italic || dim, probe: `${hit.parentElement.tagName.toLowerCase()} ${cs.fontStyle} ${cs.color}${dim ? " dim" : ""}` };
  }

  // 스트리밍 중인 AI 답은 기울임 대신 *행동* 별표가 날것으로 보인다. 별표가 열려 있는 동안은 전부 행동 묘사.
  // "*바라본다* 조건은 하나야." 처럼 한 문장에 섞이면 별표에서 나눈다.
  // open: 이 조각 앞까지 별표가 열려 있었나 (null 이면 별표 없는 완성된 글 → 글자 모양으로 판단)
  function splitStars(raw, open) {
    if (open === null) return { parts: [[raw, null]], open };
    const parts = [];
    let cur = open;
    raw.split("*").forEach((seg, i) => {
      if (i > 0) cur = !cur;
      if (seg.trim()) parts.push([seg, cur]);
    });
    return { parts, open: cur };
  }

  // 문단마다 "어디까지 보냈나"를 글자 위치가 아니라 내용(공백·별표를 뺀 글자)으로 기억한다.
  // 제타가 답을 다 쓰고 문단을 다시 그리면 별표가 빠지고 줄바꿈이 붙어 위치가 몇 칸 어긋난다.
  // 위치로 기억하면 그 어긋난 만큼 끝의 한두 글자("다.")가 새 문장처럼 한 번 더 나갔다.
  const bare = (t) => t.replace(/[\s*]/g, "");
  function offsetAfter(text, done) {
    if (!done) return 0;
    let n = 0;
    for (let i = 0; i < text.length; i++) {
      if (/[\s*]/.test(text[i])) continue;
      if (text[i] !== done[n]) return -1; // 앞부분이 바뀌었다 (리롤 등)
      if (++n === done.length) return i + 1;
    }
    return -1;
  }

  const starsOpenAt = (text, end) => (text.includes("*") ? (text.slice(0, end).match(/\*/g) || []).length % 2 === 1 : null);

  function queue(sentences, meta = null, el = null, open = null) {
    const now = Date.now();
    const pieces = [];
    for (const raw of sentences) {
      const r = splitStars(raw, open);
      open = r.open;
      pieces.push(...r.parts);
    }
    for (const [raw, starItalic] of pieces) {
      let m = meta && el && meta.kind !== "narration" ? { ...meta, ...styleOf(el, raw) } : meta;
      if (m && starItalic !== null && meta.kind !== "narration") m = { ...m, italic: starItalic, probe: `${m.probe || ""} star` };
      // 제타는 스트리밍 중에 이탤릭 표시용 * 를 날것으로 보여 준다
      const s = raw.replace(/\*/g, "").replace(/\s+/g, " ").trim();
      if (!/[가-힣a-zA-Z]/.test(s) || isUiLine(s)) continue;
      // 내 메시지는 같은 말을 다시 칠 수 있다 → 길이와 상관없이 잠깐만 막는다 (전에는 예전에 친 말과 같으면 영영 안 나왔다)
      if (s.length >= 8 && meta?.kind !== "user") {
        if (known.has(s)) continue;
        known.add(s);
      } else {
        // 답이 끝나면 제타가 문단을 다시 그린다 → 짧은 문장이 한 번 더 들어온다. 그 사이(수 초~십여 초)는 막는다
        if (now - (recentShort.get(s) ?? 0) < 15000) continue;
        recentShort.set(s, now);
      }
      outbox.push({ s, meta: m });
    }
    // 같은 순간에 끝난 문장들은 묶어서 보낸다
    if (outbox.length && !outboxTimer) {
      outboxTimer = setTimeout(() => {
        send({ type: "zsd:sentences", sentences: outbox.map((o) => o.s), meta: outbox.map((o) => o.meta) });
        outbox = [];
        outboxTimer = null;
      }, 80);
    }
  }

  function onBlockChanged(el) {
    if (!el || !el.isConnected || el.closest(SKIP)) return;
    let st = tracked.get(el);
    if (!st) {
      // 위로 스크롤해서 불러온 옛 대화는 화면 위쪽(또는 화면 밖 위)에 생긴다. 새 대사는 아래쪽에 생긴다.
      // (처음엔 "마지막으로 바뀐 문단보다 위면 옛 대화"로 봤는데, 답변이 끝날 때 맨 아래에 버튼줄이 그려지면서
      //  그 위의 새 대사를 전부 옛 대화로 오인했다.)
      const isOlder = el.getBoundingClientRect().bottom < innerHeight * 0.25;
      st = { done: "", timer: null, ignore: isOlder && !inGrace() };
      tracked.set(el, st);
    }
    if (st.ignore) return;

    const text = el.innerText || "";
    if (inGrace()) {
      st.done = bare(text); // 이전 대화: 새 대사로 내보내지 않는다
      return;
    }
    let from = offsetAfter(text, st.done);
    if (from < 0) [from, st.done] = [0, ""]; // 다시 쓰였다 (리롤 등). 이미 보낸 긴 문장은 known 이 막는다

    if (!st.meta || (st.meta.kind === "narration" && !st.metaFinal)) {
      st.meta = metaOf(el);
      st.metaFinal = st.meta.kind !== "narration" || text.length > 40; // 프로필이 늦게 그려질 수 있어 잠깐 다시 본다
    }
    const open = starsOpenAt(text, from);
    // 내 메시지는 한 번에 다 그려진다: 마침표 없이 끝나도 1초 기다리지 않고 바로 보낸다
    // (전에는 AI 답처럼 문단이 멈추길 기다려서 늦었고, "좋아"처럼 짧으면 이름으로 보고 버렸다)
    const mine = st.meta.kind === "user";
    const body = text.slice(from);
    const { sentences, consumed } = splitSentences(mine ? body + "\n" : body);
    st.done = bare(text.slice(0, from + Math.min(consumed, body.length)));
    queue(sentences, st.meta, el, open);

    clearTimeout(st.timer);
    st.timer = setTimeout(() => {
      const t = el.innerText || "";
      let at = offsetAfter(t, st.done);
      if (at < 0) [at, st.done] = [0, ""];
      const rest = t.slice(at).trim();
      const open = starsOpenAt(t, at);
      const tail = st.done && bare(rest).length <= 1; // 앞 문장에 붙은 한 글자 찌꺼기
      st.done = bare(t);
      if (rest && !tail && (st.meta?.kind === "user" || !looksLikeName(rest))) queue([rest], st.meta, el, open);
    }, SETTLE_MS);

    clearTimeout(turnTimer);
    turnTimer = setTimeout(() => send({ type: "zsd:turn-end" }), TURN_END_MS);
  }

  const observer = new MutationObserver((records) => {
    if (!globalThis.ZSD.alive()) return observer.disconnect(); // 익스텐션이 새로고침됨: 이 스크립트는 은퇴
    const blocks = new Set();
    for (const r of records) {
      if (r.type === "characterData") {
        const b = blockOf(r.target);
        if (b) blocks.add(b);
      } else {
        for (const n of r.addedNodes) textBlocksUnder(n).forEach((b) => blocks.add(b));
      }
    }
    blocks.forEach(onBlockChanged);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  // ── 제타가 띄우는 창 감지 (광고 예고·결제 시트·프로필 선택 등) ──────────────
  // 보기 방식(만화·노벨…)은 채팅창을 덮으므로, 제타가 창을 띄우면 위쪽에 알려 잠시 비켜서게 한다.
  // 생김새(role=dialog, 고정 위치…)로는 결제 시트를 못 잡았다. 대신 "가운데를 누가 차지했나"를 본다:
  // 평소엔 채팅창 가운데·위쪽 지점에 대화 목록(스크롤 영역)이 있다. 둘 다 다른 것이 덮으면 창이 뜬 것.
  let modalOpen = false;
  let scrollRoot = null;
  function scrollerOf(el) {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const oy = getComputedStyle(e).overflowY;
      if ((oy === "auto" || oy === "scroll") && e.scrollHeight > e.clientHeight + 20) return e;
    }
    return null;
  }
  function covered() {
    if (!scrollRoot || !scrollRoot.isConnected) return false;
    const r = scrollRoot.getBoundingClientRect();
    const pts = [[0.5, 0.5], [0.5, 0.3]].map(([fx, fy]) => document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy));
    return pts.every((e) => e && !scrollRoot.contains(e));
  }
  // 괴도조커 같은 방은 처음에 대화 목록 맨 아래 "프로필을 선택하세요" 카드를 붙이고 입력창을 없앤다.
  // 가운데를 덮지 않아 위 감지에 안 걸렸다 → 노벨·만화가 그 카드와 입력 자리를 다 가려 진행할 수 없었다.
  // 대사 속 "선택하세요"에 걸리지 않게 제타 화면 문구만 좁게 본다. 주 신호는 입력창이 없어진 것
  const ASK = /프로필을 선택|참가자 등록/;
  function inputVisible() {
    for (const el of document.querySelectorAll("textarea, [contenteditable=true], [contenteditable=''], input[type=text]")) {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 8 && r.bottom > innerHeight * 0.6 && r.top < innerHeight) return true;
    }
    return false;
  }
  function askVisible() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode()); ) {
      if (n.data.length > 40 || !ASK.test(n.data)) continue;
      const r = n.parentElement?.getBoundingClientRect();
      if (r && r.height && r.bottom > 0 && r.top < innerHeight) return true;
    }
    return false;
  }
  const needsChoice = () => !inputVisible() || askVisible();
  let pending = false;
  setTimeout(() => {
    setInterval(() => {
      if (!globalThis.ZSD.alive()) return;
      if (!scrollRoot || !scrollRoot.isConnected) {
        const mid = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        scrollRoot = mid && scrollerOf(mid);
      }
      // 창이 가운데를 덮었거나, 제타가 입력창 대신 고를 것을 내밀었으면(프로필 선택·참가자 등록 등) 비켜선다.
      // 두 번 연속(1.2초) 같을 때만 바꾼다: 답이 그려지는 순간 입력창이 잠깐 다시 그려져도 깜빡이지 않게
      const want = covered() || needsChoice();
      if (want === pending) {
        if (want !== modalOpen) send({ type: "zsd:modal", open: (modalOpen = want) });
      }
      pending = want;
    }, 600);
  }, GRACE_MS);

  // 초기 맥락: 화면에 이미 있던 대화의 끝부분으로 현재 장면을 잡는다
  setTimeout(() => {
    const all = splitSentences((document.body.innerText || "") + "\n").sentences.filter((s) => !isUiLine(s));
    all.forEach((s) => s.length >= 8 && known.add(s.replace(/\s+/g, " ").trim()));
    // 문단별로 화자도 같이 보낸다: 처음 들어와서 바로 만화를 눌렀을 때 그 대화로 첫 컷을 그린다
    const ctx = [];
    for (const el of textBlocksUnder(document.body)) {
      if (el.closest(SKIP)) continue;
      const text = el.innerText || "";
      const meta = metaOf(el);
      for (const raw of splitSentences(text + "\n").sentences) {
        const s = raw.replace(/\*/g, "").replace(/\s+/g, " ").trim();
        if (!/[가-힣a-zA-Z]/.test(s) || isUiLine(s) || looksLikeName(s)) continue;
        ctx.push({ s, meta: meta.kind === "narration" ? meta : { ...meta, ...styleOf(el, raw) } });
      }
    }
    const last = (ctx.length ? ctx : all.map((s) => ({ s, meta: null }))).slice(-INITIAL_CONTEXT);
    if (last.length) send({ type: "zsd:initial", sentences: last.map((o) => o.s), meta: last.map((o) => o.meta) });
  }, GRACE_MS);
})();
