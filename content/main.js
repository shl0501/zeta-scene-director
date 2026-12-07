// zeta-ai.io 최상위 페이지에서 전체 흐름을 잇는다.
//
//   채팅 iframe ── 문장 ──→ ① 의성어 사전 (0초)        → 효과음
//   (frame-observer)      ② jev 효과음 판단 (문장마다) → 효과음 (확신도 ≥ sfxMin)
//               ── 턴 끝 ─→ ③ jev 장면 판단 (턴마다)   → BGM · 환경음 · 화면
//
//   jev 키가 없거나 실패하면 ②는 건너뛰고, ③은 키워드 규칙(rules.json)으로 대신한다.
(async () => {
  if (window.top !== window) return;
  const { keywords, decide, Stabilizer, Stage, Views } = globalThis.ZSD;
  const load = (f) => fetch(chrome.runtime.getURL(f)).then((r) => r.json());
  const [rules, catalog, assets] = await Promise.all([load("rules.json"), load("catalog.json"), load("assets.json")]);

  const compiled = keywords.compile(rules);
  const stage = new Stage(catalog, assets);
  stage.mount();

  const DEFAULTS = { enabled: true, volume: 0.5, sfxVolume: 1, chatTheme: true, debug: false, view: "vn", viewSpeed: 1 };
  const settings = { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
  // 판단은 항상 jev 로 한다. 의성어 사전은 기다림 없이 먼저 울리는 보조이고, jev 호출이 실패한 턴만 키워드로 장면을 정한다.
  const jevOn = () => true;

  const LAYERS = ["bgm", "ambience", "visual", "overlay"]; // overlay: 장소와 별개인 분위기 (하트·회상)
  // jev: 턴마다 한 번 판단하므로 바로 반영하되, 확신이 낮으면 지금 것을 유지
  // 키워드: 단서가 약하므로 같은 판단이 2번 연속이어야 반영
  const stabilizers = {
    jev: Object.fromEntries(LAYERS.map((l) => [l, new Stabilizer({ confirm: 1, min: rules.jev.sceneMin })])),
    keyword: new Stabilizer(rules.stabilizer),
  };

  const history = []; // 지난 문장들 (키워드 판단과 jev 맥락용)
  let turn = []; // 이번 턴 문장들
  // 노벨은 문장을 늦게 보여 주므로, 연출은 그 문장이 화면에 찍힐 때 낸다 (views.at)
  const seqOf = new Map(); // 문장 → 보기 방식의 문장 번호
  let turnSeq = null; // 이번 턴 첫 문장의 번호. 장면 전환은 이 컷에 맞춘다
  let sinceScene = 0;
  const lastSfxAt = {};

  stage.setEnabled(settings.enabled);
  stage.setVolume(settings.volume);
  stage.setSfxVolume(settings.sfxVolume);
  stage.setChatTheme(settings.chatTheme);
  // 보기 방식 (실험): 채팅창 대신 노벨로. 왼쪽 위 버튼으로 고른다
  const views = new Views({
    onPick: (view) => globalThis.ZSD.alive() && chrome.storage.local.set({ view }),
    onSpeed: (viewSpeed) => globalThis.ZSD.alive() && chrome.storage.local.set({ viewSpeed }),
  });
  views.mount();
  views.setSpeed(settings.viewSpeed);
  // 💬 제타 오리지널: 말 그대로 원본. 소리·배경·입자·채팅창 연출을 모두 걷어 낸다.
  // 장면 판단은 뒤에서 계속 돌아서, 노벨로 돌아오면 그 사이 바뀐 장면에서 바로 이어진다.
  let demo = null;
  let original = null; // 오리지널 보는 중이면 { muted: 들어가기 전 음소거 상태 }
  function setOriginal(on) {
    if (!!on === !!original) return;
    if (on) {
      if (demo) demo.stop = true;
      original = { muted: stage.audio.muted };
      stage.setEnabled(false);
      // 루프를 멈추는 것만으론 페이드 꼬리·불러오는 중이던 음악이 새어 나온다 → 출력 자체를 0으로
      stage.audio.setMuted(true);
    } else {
      stage.audio.setMuted(original.muted);
      original = null;
      stage.setEnabled(settings.enabled);
    }
    document.documentElement.classList.toggle("zsd-original", !!original);
  }
  function applyView() {
    views.setAvailable(settings.enabled);
    const view = settings.enabled ? settings.view : "chat";
    setOriginal(settings.enabled && view === "chat");
    views.setView(view);
  }
  applyView();
  // 방마다 마지막 장면을 기억해 두고, 다시 들어오면 거기서 이어 간다.
  // (입장 때 화면에 남은 대사만으로는 "아까부터 비가 오고 있었다"를 알 수 없다)
  // 기본 장면을 먼저 깔았다가 바꾸면 깜빡이므로, 저장된 장면이 있으면 처음부터 그것으로 시작한다.
  const roomId = () => location.pathname.match(/rooms\/([0-9a-f-]+)/)?.[1];
  async function restoreRoom() {
    const id = roomId();
    if (!id) return false;
    const { zsdRooms = {} } = await chrome.storage.local.get("zsdRooms");
    const saved = zsdRooms[id];
    if (!saved) return false;
    for (const layer of LAYERS) {
      if (!saved[layer]) continue;
      stage.apply(layer, saved[layer], { source: "이전 장면" });
      stabilizers.jev[layer].push({ scene: saved[layer], strength: 1 }, { force: true });
    }
    return true;
  }
  // 처음 로드 때 복원한 방. 첫 입장 판단에서 한 번만 쓴다 (제타 안에서 방을 옮기면 그때 다시 복원)
  let restoredAtLoad = (await restoreRoom()) ? roomId() : null;
  if (!restoredAtLoad) {
    const start = rules.sceneLayers.daily;
    LAYERS.forEach((l) => stage.apply(l, start[l], { source: "시작" }));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const [k, { newValue }] of Object.entries(changes)) if (k in DEFAULTS) settings[k] = newValue;
    if (changes.enabled) stage.setEnabled(settings.enabled && !original);
    if (changes.volume) stage.setVolume(settings.volume);
    if (changes.sfxVolume) stage.setSfxVolume(settings.sfxVolume);
    if (changes.chatTheme) stage.setChatTheme(settings.chatTheme);
    if (changes.viewSpeed) views.setSpeed(settings.viewSpeed);
    if (changes.view || changes.enabled) applyView();
  });

  // 개발용: 페이지에서 window.postMessage({ zsd: "dev-reload" }) → 익스텐션 다시 불러오기 (background 가 개발 버전인지 확인한다)
  addEventListener("message", (e) => {
    if (e.source === window && e.data?.zsd === "dev-reload" && globalThis.ZSD.alive()) globalThis.ZSD.send({ type: "zsd:dev-reload" });
    // 개발용: postMessage({ zsd: "dev-fx", id: "sword_slash" }) → 효과음 하나를 지금 화면에 낸다 (캡처·확인용). 압축 해제 설치에서만
    if (e.source === window && e.data?.zsd === "dev-fx" && !("update_url" in chrome.runtime.getManifest())) {
      const id = String(e.data.id || "");
      stage.playSfx(id, { source: "개발" });
      views.sfx(id, (assets.sfxScreen?.[id] || "").split("+").filter(Boolean));
    }
    // 개발용: postMessage({ zsd: "dev-apply", layer: "visual" | "overlay" | "bgm" | "ambience", id }) → 장면을 바로 바꾼다
    if (e.source === window && e.data?.zsd === "dev-apply" && !("update_url" in chrome.runtime.getManifest())) {
      stage.apply(String(e.data.layer || ""), String(e.data.id || ""));
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    const run = (p) => p.catch((e) => console.warn("[ZSD]", e));
    if (msg?.type === "zsd:sentences") run(onSentences(msg.sentences, msg.meta));
    else if (msg?.type === "zsd:turn-end") run(updateScene("턴 끝"));
    else if (msg?.type === "zsd:initial") run(onInitial(msg.sentences, msg.meta));
    else if (msg?.type === "zsd:theme-request") stage.sendTheme();
    else if (msg?.type === "zsd:gesture") stage.wake();
    else if (msg?.type === "zsd:modal") views.setPaused(msg.open); // 제타가 창을 띄우면 보기 방식은 잠시 비켜선다
  });

  // ── 문장이 완성될 때마다 ─────────────────────────────────────────
  async function onSentences(sentences, meta = []) {
    for (const [i, s] of sentences.entries()) {
      if (settings.debug) console.log("[ZSD] 문장", s, meta[i]);
      const seq = views.push(s, meta[i]);
      if (seq) {
        if (!turn.length && !turnSeq) turnSeq = seq;
        seqOf.set(s, seq);
        if (seqOf.size > 200) seqOf.delete(seqOf.keys().next().value);
      }
      stage.setSource(s);
      remember(s);

      // ① 의성어 사전: 글자만 보므로 "똑똑히 보았다"에서 노크, "한숨을 돌렸다"에서 한숨이 났다.
      //    그래서 사전이 찾은 소리는 jev 가 같은 판단을 할 때만 내고(jev 가 목소리 주인까지 알려 준다), jev 가 실패하면 사전 것을 낸다.
      const dict = keywords.detectEvents(s, compiled);
      if (!jevOn()) for (const ev of dict) playSfx(ev.sfx, { source: "사전", sentence: s });

      // ② jev: 이 문장 하나로 효과음 판단 (문장마다 병렬로 날아간다)
      if (jevOn()) {
        ask({ type: "zsd:jev-sfx", text: s, check: [...new Set(dict.map((ev) => ev.sfx))] }).then((res) => {
          if (!res?.ok) {
            for (const ev of dict) playSfx(ev.sfx, { source: "사전", sentence: s });
            return debugFail("jev 효과음", res);
          }
          // 사전이 찾은 소리 중 jev 가 "정말 난다"고 확인한 것 (한 문장에 소리가 둘 이상일 때 jev 의 고르기 하나로는 빠진다)
          for (const id of res.confirmed || []) if (id !== res.choice) playSfx(id, { source: "사전+jev", sentence: s, who: res.who });
          const agreed = (res.confirmed || []).includes(res.choice);
          const hit = res.choice !== "none" && (res.confidence >= rules.jev.sfxMin || agreed); // 사전과 jev 가 같은 소리를 짚으면 확신도가 조금 낮아도 낸다
          if (hit) {
            // 여럿이 웃었는데 한 사람 웃음을 골랐으면 같은 성격의 단체 웃음으로 (비웃음→단체 비웃음, 피식·수줍음→소곤소곤 킥킥, 나머지→다 같이 웃음)
            const GROUP = { laugh_mock: "laugh_group_mock", evil_laugh: "laugh_group_mock", laugh_chuckle: "laugh_group_giggle", laugh_shy: "laugh_group_giggle", laugh_bright: "laugh_group_fun", laugh_hearty: "laugh_group_fun" };
            const id = res.who === "group" && GROUP[res.choice] ? GROUP[res.choice] : res.choice;
            playSfx(id, { source: "jev", confidence: res.confidence, sentence: s, who: res.who });
          }
        });
      }
    }
    // 턴이 길면 중간에도 장면을 한 번 본다
    sinceScene += sentences.length;
    if (sinceScene >= rules.jev.midTurnSentences) updateScene("턴 중간");
  }

  async function onInitial(sentences, meta = []) {
    views.reset({ room: true });
    views.seedRecent(sentences, meta); // 처음 들어와서 바로 노벨을 눌러도 빈 화면이 아니게
    history.length = 0;
    turn = [];
    sentences.forEach(remember);
    // 처음 로드 때 이미 복원했으면 그 장면을 "지금 연출"로 주고, 대사가 다르면 그때 바꾼다.
    // (방을 옮겨 다닌 경우엔 여기서 복원)
    const hasSaved = restoredAtLoad === roomId() || (await restoreRoom());
    restoredAtLoad = null;
    await updateScene("입장", { force: !hasSaved });
  }

  let saveTimer = null;
  function saveRoom() {
    const id = roomId();
    if (!id || !globalThis.ZSD.alive()) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const { zsdRooms = {} } = await chrome.storage.local.get("zsdRooms");
      zsdRooms[id] = Object.fromEntries(LAYERS.map((l) => [l, stage.state[l]]));
      await chrome.storage.local.set({ zsdRooms });
    }, 1000);
  }

  function remember(s) {
    history.push(s);
    turn.push(s);
    if (history.length > 30) history.shift();
  }

  // 같은 효과음이 사전과 jev 에서 연달아 오면 한 번만 낸다
  function playSfx(id, info) {
    const now = Date.now();
    if (now - (lastSfxAt[id] ?? 0) < 4000) return;
    lastSfxAt[id] = now;
    const kinds = (assets.sfxScreen?.[id] || "").split("+").filter(Boolean);
    views.at(seqOf.get(info.sentence), () => {
      stage.playSfx(id, info);
      views.sfx(id, kinds); // 노벨 컷 움직임 (퍽·두근·똑똑똑)
    }, { sfx: true });
    log({ kind: "sfx", id, source: info.source, confidence: info.confidence ?? 1 });
  }

  // ── 장면: BGM · 환경음 · 화면 ─────────────────────────────────────
  // 장면 판단은 한 번에 하나만. 답변이 길게 스트리밍되면 "턴 중간" 판단이 겹쳐 날아가고
  // 응답이 뒤섞여 도착해 BGM 이 몇 초 새 여러 번 바뀐다. 도는 중에 온 요청은 끝난 뒤 한 번으로 합친다.
  let sceneBusy = false;
  let scenePending = null;
  async function updateScene(when, opts = {}) {
    if (sceneBusy) {
      scenePending = { when, opts: { force: opts.force || scenePending?.opts.force } };
      return;
    }
    sceneBusy = true;
    try {
      await judgeScene(when, opts);
    } finally {
      sceneBusy = false;
      if (scenePending) {
        const { when: w, opts: o } = scenePending;
        scenePending = null;
        updateScene(w, o);
      }
    }
  }

  async function judgeScene(when, { force = false } = {}) {
    if (!turn.length && !force) return;
    const recent = history.slice(-12).join("\n"); // 이번 턴 + 직전 맥락
    const atSeq = force ? null : turnSeq; // 바뀐 장면은 이번 턴 첫 컷이 화면에 나올 때 보여 준다
    turn = [];
    turnSeq = null;
    sinceScene = 0;

    if (jevOn()) {
      // 입장 직후의 "지금 연출"은 판단 결과가 아니라 기본값이라, 알려 주면 jev 를 기본값 쪽으로 끌어당긴다
      const current = force ? {} : Object.fromEntries(LAYERS.map((l) => [l, stage.state[l]]));
      const res = await ask({ type: "zsd:jev-scene", text: recent, current });
      if (res?.ok) {
        for (const layer of LAYERS) {
          const { choice, confidence, probabilities } = res.layers[layer];
          // 분위기(하트·회상)는 순간 연출: 지금 것을 끌고 가지 않고, 이번 턴에 확실할 때만 켠다
          if (layer === "overlay") {
            const want = choice !== "none" && confidence >= rules.jev.overlayMin ? choice : "none";
            if (want !== stage.state.overlay) {
              views.at(atSeq, () => {
                stage.apply(layer, want, { source: `jev · ${when}` });
                saveRoom();
              });
              log({ kind: "scene", layer, id: want, source: "jev", confidence });
            }
            continue;
          }
          // 왔다 갔다 방지: 지금 것도 아직 그럴듯하면(30% 이상) 바꾸지 않는다
          if (!force && choice !== current[layer] && (probabilities?.[current[layer]] ?? 0) >= 0.3) continue;
          const r = stabilizers.jev[layer].push({ scene: choice, strength: confidence }, { force });
          if (r.changed) {
            views.at(atSeq, () => {
              stage.apply(layer, choice, { source: `jev · ${when}` });
              saveRoom();
            });
            log({ kind: "scene", layer, id: choice, source: "jev", confidence });
          }
        }
        return;
      }
      debugFail("jev 장면", res);
    }

    // 키워드 대체
    const { scores, terms } = keywords.extractFeatures(history.slice(-6), compiled);
    const d = decide(scores, rules);
    const r = stabilizers.keyword.push(d, { force });
    if (r.changed) {
      const words = [...new Set(d.keys.flatMap((k) => terms[k] || []))].slice(0, 2);
      const layers = rules.sceneLayers[r.scene];
      views.at(atSeq, () => {
        for (const layer of LAYERS) if (layers[layer]) stage.apply(layer, layers[layer], { source: `키워드 · ${layers.label}${words.length ? ` "${words.join('", "')}"` : ""}` });
        saveRoom();
      });
      log({ kind: "scene", layer: "all", id: r.scene, source: "keyword" });
    }
  }

  // ── ▶ 데모: 메시지를 직접 쓰지 않아도 연출을 볼 수 있게 ─────────────
  // 짧은 이야기를 실제 대사가 들어온 것처럼 같은 흐름(onSentences → updateScene)에 흘린다.
  // 끝나면(또는 멈추면) 원래 장면·보기·맥락으로 돌려놓는다. 제타에는 아무것도 보내지 않는다.
  const DEMO = [
    [null, "수업 종이 울리고, 누군가 교실 문을 똑똑 두드린다."], [null, "문이 벌컥 열린다."], ["바네사", "헤이즈, 큰일 났어!"], "turn",
    [null, "바닥의 마법진이 빛나더니 지하 던전으로 떨어진다. 쿵!"], [null, "어둠 속에서 괴물이 으르렁거린다."], ["헤이즈", "내 뒤로 와!"], "turn",
    [null, "헤이즈가 검을 뽑아 휘두른다. 챙!"], [null, "화염 마법이 터지고, 콰광! 폭발이 던전을 뒤흔든다."], "turn",
    [null, "밖으로 빠져나오자 폭풍우가 몰아친다. 쾅! 천둥이 내리친다."], ["바네사", "뛰어!"], "turn",
    [null, "폭풍이 그치고 별이 뜬 조용한 해변. 잔잔한 파도 소리가 들린다."], ["헤이즈", "…고마워. 네가 있어서 다행이야."], [null, "심장이 두근거린다."], "turn",
  ];
  const demoBtn = document.createElement("button");
  demoBtn.className = "demo";
  demoBtn.title = "메시지를 보내지 않고 연출만 미리 봅니다";
  demoBtn.textContent = "▶ 데모";
  demoBtn.addEventListener("click", () => (demo ? (demo.stop = true) : runDemo()));
  views.pick.appendChild(demoBtn);

  async function runDemo() {
    // 오리지널에선 연출이 꺼져 있으니, 데모 동안만 노벨로 켰다가 끝나면 오리지널로 돌아간다
    const wasOriginal = !!original;
    setOriginal(false);
    const me = (demo = { stop: false });
    stage.wake();
    const before = Object.fromEntries(LAYERS.map((l) => [l, stage.state[l]]));
    const savedHistory = history.slice();
    const savedRecent = views.recent.slice(); // 데모가 끝나면 이 방의 대사로 다시 채운다
    const prevView = views.view;
    if (prevView === "chat") views.setView("vn"); // 오리지널엔 데모 대사를 띄울 곳이 없다
    demoBtn.textContent = "■ 데모 멈춤";
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // 화면(노벨 대사)이 따라올 때까지 기다린다. 넘김 속도·"누를 때만"이어도 밀리지 않게
    const until = async (ok, max) => {
      for (let t = 0; t < max && !me.stop && !ok(); t += 200) await wait(200);
    };
    let fresh = true;
    try {
      for (const step of DEMO) {
        if (me.stop) break;
        if (step === "turn") {
          await updateScene("턴 끝");
          fresh = true;
          continue;
        }
        const [who, text] = step;
        // 데모는 장면마다 장소가 확 바뀌는 짧은 이야기라, 앞 장면 대사를 맥락으로 끌고 가면
        // "근거 없으면 유지" 규칙 때문에 던전에 머문다 → 장면마다 맥락을 새로 시작한다
        if (fresh) {
          history.length = 0;
          fresh = false;
        }
        await until(() => views.backlog === 0, 15000); // 앞 컷이 화면에 나온 뒤에 다음 문장
        await onSentences([text], [who ? { kind: "char", speaker: who, italic: false } : { kind: "narration", italic: true }]);
        await wait(views.view === "chat" ? 2500 : 400);
      }
      await until(() => views.idle, 20000); // 마지막 컷까지 다 보여 주고
      if (!me.stop) await wait(2500);
    } finally {
      // 원래대로
      if (views.view !== prevView) views.setView(prevView);
      views.reset({ room: true }); // 밀려 있던 데모 장면 전환을 지금 다 내고(아래에서 덮어씀), 데모 대사는 잊는다
      // 데모 전 대사로 되돌린다. 안 그러면 데모 뒤 노벨이 빈 화면이었다
      views.seedRecent(savedRecent.map((r) => r.text), savedRecent.map((r) => r.meta));
      history.length = 0;
      history.push(...savedHistory);
      turn = [];
      turnSeq = null;
      for (const l of LAYERS) if (before[l]) {
        stage.apply(l, before[l], { source: "데모 끝 · 원래 장면" });
        stabilizers.jev[l].push({ scene: before[l], strength: 1 }, { force: true });
      }
      saveRoom();
      demo = null;
      demoBtn.textContent = "▶ 데모";
      if (wasOriginal) setOriginal(true);
    }
  }

  function ask(msg) {
    return globalThis.ZSD.send(msg);
  }

  function debugFail(what, res) {
    if (settings.debug) console.warn(`[ZSD] ${what} 실패:`, res?.error);
  }

  // 기록은 기기 밖으로 보내지 않는다. 팝업에서 요약해 보여 준다.
  async function log(entry) {
    if (!globalThis.ZSD.alive()) return;
    const { zsdLog = [] } = await chrome.storage.local.get("zsdLog");
    zsdLog.push({ t: Date.now(), ...entry });
    await chrome.storage.local.set({ zsdLog: zsdLog.slice(-500) });
  }
})();
