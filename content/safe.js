// 익스텐션을 새로고침하면, 이미 열려 있던 탭의 이전 스크립트는 익스텐션과 연결이 끊긴다.
// 그 상태에서 chrome.runtime.sendMessage 를 부르면 Promise 거부가 아니라 즉시 예외(Extension context invalidated)가
// 던져져서 .catch() 로는 못 막는다. 모든 전송을 여기로 모은다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});
  ZSD.alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };
  ZSD.send = (msg) => {
    if (!ZSD.alive()) return Promise.resolve({ ok: false, error: "context-invalidated" });
    try {
      return chrome.runtime.sendMessage(msg).catch((e) => ({ ok: false, error: String(e) }));
    } catch (e) {
      return Promise.resolve({ ok: false, error: String(e) });
    }
  };
})(globalThis);
