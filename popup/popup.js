const DEFAULTS = { enabled: true, volume: 0.5, sfxVolume: 1, chatTheme: true, mode: "keyword", debug: false, jevKey: "", view: "chat", viewSpeed: 1 };
const $ = (id) => document.getElementById(id);

(async () => {
  const s = { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
  $("enabled").checked = s.enabled;
  $("volume").value = s.volume;
  $("sfxVolume").value = s.sfxVolume;
  $("chatTheme").checked = s.chatTheme;
  $("mode").value = s.mode;
  $("jevKey").value = s.jevKey;
  $("debug").checked = s.debug;
  $("view").value = s.view;
  $("viewSpeed").value = String(s.viewSpeed);

  const save = (k, v) => chrome.storage.local.set({ [k]: v });
  $("enabled").onchange = (e) => save("enabled", e.target.checked);
  $("volume").oninput = (e) => save("volume", parseFloat(e.target.value));
  $("sfxVolume").oninput = (e) => save("sfxVolume", parseFloat(e.target.value));
  $("chatTheme").onchange = (e) => save("chatTheme", e.target.checked);
  $("mode").onchange = (e) => save("mode", e.target.value);
  // 키를 넣으면 바로 jev 모드로, 지우면 키워드 모드로 (심사할 때 한 단계 줄이기)
  $("jevKey").onchange = async (e) => {
    const key = e.target.value.trim();
    const mode = key ? "jev" : "keyword";
    await chrome.storage.local.set({ jevKey: key, mode });
    $("mode").value = mode;
  };
  $("view").onchange = (e) => save("view", e.target.value);
  $("viewSpeed").onchange = (e) => save("viewSpeed", parseFloat(e.target.value));
  $("debug").onchange = (e) => save("debug", e.target.checked);
  $("clearLog").onclick = async () => {
    await chrome.storage.local.set({ zsdLog: [], zsdUsage: { since: Date.now(), kinds: {} } });
    renderStats();
  };

  $("help").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") }); };
  renderStats();
})();

// 기록 요약: 장면 전환과 효과음이 어디서(jev·사전·키워드) 나왔는지
async function renderStats() {
  const { zsdLog = [] } = await chrome.storage.local.get("zsdLog");
  const count = (f) => zsdLog.filter(f).length;
  const scenes = count((e) => e.kind === "scene");
  const sfxJev = count((e) => e.kind === "sfx" && e.source === "jev");
  const sfxDict = count((e) => e.kind === "sfx" && e.source === "사전");
  $("stats").textContent = `장면 전환 ${scenes}회 · 효과음 jev ${sfxJev}회 / 사전 ${sfxDict}회`;

  // jev 사용량: 호출 수 · 토큰 · 추정 비용 (입력 $0.042 / 100만 토큰, 출력 무료 — 공개된 요금 기준, 바뀔 수 있음)
  const { zsdUsage } = await chrome.storage.local.get("zsdUsage");
  const k = zsdUsage?.kinds || {};
  const sum = (f) => Object.values(k).reduce((a, x) => a + x[f], 0);
  const calls = sum("calls");
  if (calls) {
    const usd = (sum("inTok") / 1e6) * 0.042;
    const avgMs = Math.round(sum("ms") / calls);
    $("usage").textContent =
      `jev 호출 ${calls}회 (효과음 ${k.sfx?.calls || 0} · 장면 ${k.scene?.calls || 0}${sum("fails") ? ` · 실패 ${sum("fails")}` : ""}) · ` +
      `입력 ${sum("inTok").toLocaleString()} 토큰 · 평균 ${avgMs}ms · 약 $${usd.toFixed(4)}`;
  } else $("usage").textContent = "jev 호출 기록 없음";
}
