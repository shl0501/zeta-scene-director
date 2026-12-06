// 서비스 워커
//  1) 중계: 채팅 iframe 이 보낸 메시지를 같은 탭의 최상위 페이지(frameId 0)로 넘긴다.
//  2) jev 호출: API 키는 여기서만 쓴다. 제타 페이지에는 키가 노출되지 않는다.

const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const JEV_MODEL = "jev-latest";
const JEV_TIMEOUT_MS = 4000;

// 내장 키: key.js 에 뒤섞어 둔 것을 여기서 푼다 (tools/encode_key.mjs 의 반대).
// 가리기일 뿐 비밀은 아니다. 팝업에 넣은 키가 있으면 그것을 쓴다.
try { importScripts("key.js"); } catch { /* key.js 가 없으면 키 없이 동작 */ }
function builtinKey() {
  const enc = self.JEV_BUILTIN;
  if (!enc) return "";
  const PAD = "zeta-scene-director";
  const bin = atob(enc.split("").reverse().join(""));
  return Array.from(bin, (c, i) => String.fromCharCode(c.charCodeAt(0) ^ PAD.charCodeAt(i % PAD.length))).join("");
}

// 개발용: 저장소에 올라가지 않는 config.local.json 이 있으면 설치·새로고침 때 설정으로 넣는다.
// 채점자는 이 파일 없이 팝업에서 키를 넣으면 된다.
async function loadLocalConfig() {
  try {
    const cfg = await fetch(chrome.runtime.getURL("config.local.json")).then((r) => r.json());
    const patch = {};
    if (cfg.jevKey) patch.jevKey = cfg.jevKey;
    if (typeof cfg.debug === "boolean") patch.debug = cfg.debug;
    await chrome.storage.local.set(patch);
  } catch {
    // 파일이 없으면 아무것도 하지 않는다
  }
}
chrome.runtime.onInstalled.addListener(loadLocalConfig);
// 처음 설치하면 사용법 페이지를 연다 (개발을 몰라도 다음에 뭘 할지 알 수 있게)
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") });
});
chrome.runtime.onStartup.addListener(loadLocalConfig);

// 채팅 iframe 이 보낸 zsd:* 메시지는 같은 탭의 최상위 페이지(frameId 0)로 넘긴다.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg?.type?.startsWith("zsd:")) return;
  if (msg.type === "zsd:jev-sfx") {
    jevSfx(msg.text, msg.check).then(sendResponse);
    return true; // 비동기 응답
  }
  if (msg.type === "zsd:jev-scene") {
    jevScene(msg.text, msg.current).then(sendResponse);
    return true;
  }
  // 개발용: 코드를 고친 뒤 익스텐션을 다시 불러온다. 압축 해제로 설치한 개발 버전에서만 (스토어 배포본엔 update_url 이 있다)
  if (msg.type === "zsd:dev-reload" && !chrome.runtime.getManifest().update_url) return void chrome.runtime.reload();
  if (!sender.tab) return;
  if (sender.frameId !== 0) {
    // iframe → 최상위 페이지
    chrome.tabs.sendMessage(sender.tab.id, msg, { frameId: 0 }).catch(() => {});
  } else if (msg.type === "zsd:theme") {
    // 최상위 페이지 → 탭의 모든 프레임 (채팅 iframe 이 받는다)
    chrome.tabs.sendMessage(sender.tab.id, msg).catch(() => {});
  }
});

// ── jev ─────────────────────────────────────────────────────────────
// 카탈로그(catalog.json)의 선택지를 그대로 jev 에 준다.
// 효과음: 85종을 질문 하나로 (실험 결과 대분류→세부 2단계보다 정확했다. docs/devlog.md)
// 장면: BGM · 환경음 · 화면을 질문 3개로, 요청 한 번에.

let catalogPromise = null;
function catalog() {
  catalogPromise ||= fetch(chrome.runtime.getURL("catalog.json")).then((r) => r.json());
  return catalogPromise;
}

async function jevSfx(text, check = []) {
  const c = await catalog();
  const criteria = { none: "효과음 없음" };
  for (const group of Object.values(c.sfx)) Object.assign(criteria, group.items);
  // 의성어 사전이 글자로 찾은 소리는 "정말 그 소리가 나는가"를 같은 요청에 묻는다 ("똑똑히 보았다" ≠ 노크)
  const checks = {};
  for (const id of check.filter((id) => criteria[id]).slice(0, 4)) {
    checks[`check_${id}`] = {
      type: "choice",
      instructions: `이 문장에서 '${criteria[id]}' 소리가 실제로 나는가? 비슷한 글자가 다른 뜻(예: 똑똑히=분명히, 한숨 돌리다=안심하다)이면 no.`,
      criteria: { yes: "실제로 그 소리가 난다", no: "소리가 나지 않거나 다른 뜻의 말이다" },
    };
  }
  const res = await jev(text, {
    ...checks,
    sfx: {
      type: "choice",
      instructions:
        "이 문장에서 방금 실제로 일어난 소리 중 효과음으로 넣을 것은? " +
        "따옴표 없이 짧게 말한 대사 자체(예: '야.', '저거 뭐야.')는 말일 뿐 소리 사건이 아니므로 none. " +
        "웃음·한숨·속삭임 같은 목소리 효과음은 서술에서 그 행동이 분명히 나올 때만 고른다. " +
        "웃음은 한 사람인지 여럿인지, 어떤 웃음(수줍음·즐거움·빵 터짐·피식·비웃음·사악함)인지 구분해 고른다. 소리가 날 사건이 없으면 none.",
      criteria,
    },
    // 목소리 효과음(웃음·비명·한숨…)을 여자/남자/여럿 판으로 고르려고. 같은 요청에 묻는다 (실측: 정확도·지연 차이 없음, 입력 토큰 +6%)
    who: {
      type: "choice",
      instructions: "그 소리를 낸 사람은? 이름만 있으면 앞뒤의 그녀/그·말투로 판단. 사람 목소리가 아니면 none.",
      criteria: { female: "여성 한 명", male: "남성 한 명", group: "여러 사람", none: "사람 목소리가 아님 또는 효과음 없음" },
    },
  }, "sfx");
  if (!res.ok) return res;
  const a = res.answers.sfx;
  const confirmed = Object.keys(checks).filter((k) => res.answers[k]?.choice === "yes").map((k) => k.slice(6));
  // 따로 물었을 때 "아니다"였으면 고르기 쪽도 버린다: 고르기는 글자에 끌려 "한숨을 돌렸다"에 한숨(확신 1.00)을 골랐지만 따로 물으면 no 였다
  const vetoed = Object.keys(checks).map((k) => k.slice(6)).includes(a.choice) && !confirmed.includes(a.choice);
  return { ok: true, choice: vetoed ? "none" : a.choice, vetoed: vetoed ? a.choice : undefined, confidence: a.confidence, who: res.answers.who?.choice, confirmed, ms: res.ms };
}

// current: 지금 틀고 있는 연출 {bgm, ambience, visual}. jev 에 함께 알려 줘서
// 대사에 바뀔 근거가 없으면 유지하게 한다 (비가 온다는 말이 대화창 밖으로 밀려나도 비는 계속 와야 한다).
async function jevScene(text, current = {}) {
  const c = await catalog();
  const now = {};
  for (const k of ["bgm", "ambience", "visual", "overlay"]) if (current[k]) now[k] = c[k][current[k]] ?? current[k];
  const keep = " 대사에 바뀔 근거가 없으면 '지금 연출'과 같은 것을 고른다.";
  const res = await jev({ "지금 연출": now, "최근 대사": text }, {
    // BGM 은 분위기를 따라가야 하므로 "유지" 쪽으로 덜 끌어당긴다 (유지 지시를 그대로 주면 설렘 BGM 이 비명 장면까지 남았다)
    bgm: {
      type: "choice",
      instructions: "장소보다 지금 이 순간의 감정과 긴장감에 맞는 배경음악은? 최근 대사의 분위기가 '지금 연출'과 달라졌으면 바꾼다. 분위기가 그대로일 때만 '지금 연출'을 유지한다.",
      criteria: c.bgm,
    },
    ambience: { type: "choice", instructions: "이 장면에서 계속 들리는 환경음은? 비·눈·폭풍은 그쳤다는 말이 없으면 계속되고, '그쳤다'·'멎었다'·'개었다' 같은 말이 있거나 장소가 바뀌면 바뀐다. 특별히 없으면 none." + keep, criteria: c.ambience },
    visual: { type: "choice", instructions: "지금 인물들이 있는 장소에 가장 어울리는 배경 화면은?" + keep, criteria: c.visual },
    overlay: {
      type: "choice",
      instructions: "장소와 별개로, 맨 마지막 대사들의 순간에 덧씌울 분위기 연출은? 두 사람 사이의 설렘이 분명하거나 지금 회상·꿈 속일 때만 고른다. 긴장·초조는 설렘이 아니고, 회상이 끝나 현재로 돌아왔으면 none. 애매하면 none.",
      criteria: c.overlay,
    },
  }, "scene");
  if (!res.ok) return res;
  const layers = {};
  for (const k of ["bgm", "ambience", "visual", "overlay"]) {
    const a = res.answers[k];
    layers[k] = { choice: a.choice, confidence: a.confidence, probabilities: a.probabilities };
  }
  return { ok: true, layers, ms: res.ms };
}

// 사용량 계측: 호출 수·토큰·지연을 종류별로 쌓는다 (팝업에서 보여 주고, 비용을 계산한다).
// 서비스 워커는 언제든 잠들 수 있어서 메모리가 아니라 storage 에 바로 더한다. 쓰기가 겹치지 않게 줄 세운다.
let usageQueue = Promise.resolve();
function recordUsage(kind, usage, ms, ok) {
  usageQueue = usageQueue.then(async () => {
    const { zsdUsage: u = { since: Date.now(), kinds: {} } } = await chrome.storage.local.get("zsdUsage");
    const k = (u.kinds[kind] ||= { calls: 0, fails: 0, inTok: 0, outTok: 0, ms: 0 });
    k.calls++;
    if (!ok) k.fails++;
    k.inTok += usage?.input_tokens || 0;
    k.outTok += usage?.output_tokens || 0;
    k.ms += ms;
    await chrome.storage.local.set({ zsdUsage: u });
  });
}

async function jev(state, questions, kind = "other") {
  const jevKey = (await chrome.storage.local.get("jevKey")).jevKey || builtinKey();
  if (!jevKey) return { ok: false, error: "no-key" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), JEV_TIMEOUT_MS);
  const t0 = Date.now();
  try {
    const res = await fetch(JEV_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jevKey}` },
      body: JSON.stringify({ model: JEV_MODEL, state, questions }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      recordUsage(kind, null, Date.now() - t0, false);
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const { answers, usage } = await res.json();
    recordUsage(kind, usage, Date.now() - t0, true);
    return { ok: true, answers, ms: Date.now() - t0 };
  } catch (e) {
    recordUsage(kind, null, Date.now() - t0, false);
    return { ok: false, error: String(e) };
  } finally {
    clearTimeout(timer);
  }
}
