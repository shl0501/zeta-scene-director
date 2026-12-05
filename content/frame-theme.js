// 채팅 iframe 안쪽 연출: 채팅창 배경 패널을 장면 색으로 반투명하게 만들어,
// 뒤에 깔린 장면 배경과 입자(비·벚꽃·불씨…)가 채팅창 안까지 비쳐 보이게 한다.
// 말풍선은 건드리지 않아 글자는 그대로 읽힌다.
//
// 제타의 클래스 이름에 기대지 않는다: "가로로 거의 꽉 차는 불투명 배경 요소"를 패널로 보고 표시해 둔다.
(() => {
  const ancestors = [...(location.ancestorOrigins || [])];
  if (!ancestors.some((o) => o.includes("zeta-ai.io"))) return;

  const style = document.createElement("style");
  style.textContent = `
    html.zsd-theme, html.zsd-theme body { background: transparent !important; }
    html.zsd-theme [data-zsd-panel] {
      background-color: var(--zsd-tint, rgba(14,16,24,.74)) !important;
      transition: background-color 1.8s ease;
    }
  `;
  document.documentElement.appendChild(style);

  let on = false;
  let scanTimer = null;

  function isOpaque(el) {
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    const parts = m[1].split(",").map(Number);
    return parts.length < 4 || parts[3] > 0.9;
  }

  function scan() {
    if (!on) return;
    const minW = innerWidth * 0.9;
    for (const el of document.body.querySelectorAll("*")) {
      if (el.hasAttribute("data-zsd-panel")) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= minW && r.height >= 40 && isOpaque(el)) el.setAttribute("data-zsd-panel", "");
    }
  }

  // 제타는 화면을 다시 그리므로 바뀔 때마다 (묶어서) 다시 찾는다
  new MutationObserver(() => {
    if (!on || scanTimer || !globalThis.ZSD.alive()) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 800);
  }).observe(document.body, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== "zsd:theme") return;
    on = !!msg.on;
    document.documentElement.classList.toggle("zsd-theme", on);
    if (msg.tint) document.documentElement.style.setProperty("--zsd-tint", msg.tint);
    if (on) scan();
  });

  // 채팅 iframe 이 늦게 뜨거나 다시 그려지면 지금 테마를 다시 받는다
  globalThis.ZSD.send({ type: "zsd:theme-request" });
})();
