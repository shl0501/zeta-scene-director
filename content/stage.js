// 연출 묶음: 소리(audio.js) + 화면(visuals.js) + 상태 배지.
// 배지는 지금 무엇이 왜 나오는지 보여 준다. 판단 근거를 보여 주는 것 자체가 기능이다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  const CSS = `
    #zsd-badge {
      /* 오른쪽 위 여백. 아래쪽은 제타 전송 버튼과 겹친다. */
      position: fixed; right: 12px; top: 12px; z-index: 2147483647;
      font: 12px/1.5 -apple-system, "Pretendard", sans-serif; color: #fff;
      background: rgba(18,18,26,.82); border: 1px solid rgba(255,255,255,.14);
      border-radius: 12px; padding: 8px 11px; width: 196px; cursor: pointer;
      backdrop-filter: blur(6px); box-sizing: border-box;
    }
    #zsd-badge .row { display: flex; gap: 6px; white-space: nowrap; overflow: hidden; }
    #zsd-badge .row b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
    #zsd-badge .dim { opacity: .55; font-size: 11px; }
    #zsd-badge .hint { color: #ffd27a; }
  `;

  class Stage {
    constructor(catalog, assets) {
      this.catalog = catalog;
      this.assets = assets;
      this.audio = new ZSD.AudioEngine(assets);
      this.visuals = new ZSD.Visuals(assets);
      this.enabled = true;
      this.wokeAt = 0;
      this.state = { bgm: null, ambience: null, visual: null, overlay: null, source: "", sfx: null };
      this.sfxLabels = Object.fromEntries(Object.values(catalog.sfx).flatMap((c) => Object.entries(c.items)));
    }

    mount() {
      const style = document.createElement("style");
      style.textContent = CSS;
      document.head.appendChild(style);
      this.visuals.mount();
      this.badge = document.createElement("div");
      this.badge.id = "zsd-badge";
      // 처음 누르면 소리 켜기(크롬 자동재생 정책: 사용자 클릭이 있어야 소리를 낼 수 있다), 그다음부터는 끄기·켜기
      this.badge.addEventListener("click", () => {
        // 이 클릭의 pointerdown 으로 막 켜졌으면 끄지 않는다 (켜자마자 꺼지는 것 방지)
        if (!this.audio.ready || Date.now() - this.wokeAt < 1500) this.audio.unlock();
        else this.audio.setMuted(!this.audio.muted);
        this.#render();
      });
      document.body.appendChild(this.badge);
      // 배지를 몰라도 되게: 페이지 어디든 처음 누르거나 타자를 치면 소리를 켠다.
      // 채팅 iframe 안에서 누른 것은 frame-observer 가 zsd:gesture 로 알려 온다 (→ wake)
      for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => this.wake(), true);
      this.audio.onState = () => this.#render();
      this.#render();
    }

    wake() {
      if (this.audio.ready) return;
      this.wokeAt = Date.now();
      this.audio.unlock();
    }

    setEnabled(on) {
      this.enabled = on;
      this.visuals.setEnabled(on);
      this.badge.style.display = on ? "" : "none";
      this.sendTheme();
      if (on) {
        // 꺼져 있는 동안 바뀐 장면도 다시 켤 때 그대로 보여 준다 (원래 제타 비교 → 다시 켜기)
        for (const layer of ["bgm", "ambience", "visual", "overlay"]) if (this.state[layer]) this.apply(layer, this.state[layer], { source: this.state.source });
        if (this.state.bgm) this.audio.setLoop("bgm", this.state.bgm, true);
        if (this.state.ambience) this.audio.setLoop("ambience", this.state.ambience, true);
      } else this.audio.stopAll();
    }

    setVolume(v) {
      this.audio.setVolume(v);
    }

    setSfxVolume(v) {
      this.audio.setSfxVolume(v);
    }

    // 채팅창 안쪽까지 장면을 비칠지
    setChatTheme(on) {
      this.chatTheme = on;
      this.sendTheme();
    }

    sendTheme() {
      const on = this.enabled && this.chatTheme !== false;
      this.#hostTransparent(on);
      const tint = this.assets.visual[this.state.visual]?.tint;
      ZSD.send({ type: "zsd:theme", on, tint });
    }

    // 채팅 iframe 을 감싼 바깥 요소들의 불투명 배경을 잠시 걷어 낸다
    #hostTransparent(on) {
      const frame = document.querySelector('iframe[src*="frame.pingpong.ai"]');
      if (!frame) return;
      for (let el = frame.parentElement; el && el !== document.body; el = el.parentElement) {
        if (on) {
          if (el.dataset.zsdHostBg === undefined) el.dataset.zsdHostBg = el.style.backgroundColor;
          el.style.setProperty("background-color", "transparent", "important");
        } else if (el.dataset.zsdHostBg !== undefined) {
          el.style.backgroundColor = el.dataset.zsdHostBg;
          delete el.dataset.zsdHostBg;
        }
      }
    }

    // layer: "bgm" | "ambience" | "visual"
    apply(layer, id, { source = "" } = {}) {
      this.state[layer] = id;
      this.state.source = source;
      if (this.enabled) {
        if (layer === "visual") {
          this.visuals.setVisual(id);
          this.sendTheme();
        } else if (layer === "overlay") {
          this.visuals.setOverlay(id);
        } else {
          this.audio.setLoop(layer, id);
          // 실내 배경이어도 밖에 비·눈이 오면 화면에 덧그린다
          if (layer === "ambience") this.visuals.setWeather({ rain_light: "drizzle", rain_heavy: "rain", thunderstorm: "storm", blizzard: "snow" }[id] || null);
        }
      }
      this.#render();
    }

    // sentence: 이 효과음을 고르게 한 문장. jev 답은 비동기로 늦게 오므로,
    // "방금 들어온 문장"이 아니라 이 문장을 근거로 보여 줘야 한다
    async playSfx(id, { source = "", confidence = 1, sentence = "", who = "" } = {}) {
      if (!this.enabled) return;
      const played = await this.audio.playSfx(id, who);
      const screen = this.assets.sfxScreen[id];
      if (screen) this.visuals.screen(screen);
      this.state.sfx = { id, who, source, confidence, played, sentence, at: Date.now() };
      if (sentence) this.badge.title = `이 효과음의 근거:\n${sentence.slice(0, 400)}`;
      this.badge.dataset.sfxSentence = sentence;
      this.#render();
      clearTimeout(this.sfxTimer);
      this.sfxTimer = setTimeout(() => this.#render(), 4100);
    }

    setSource(text) {
      this.badge.title = `방금 판단한 문장:\n${text.slice(0, 400)}`;
    }

    #render() {
      const s = this.state;
      const c = this.catalog;
      const rows = [];
      if (!this.audio.ready) rows.push(`<div class="row hint">🔇 화면을 한 번 누르면 소리가 켜져요</div>`);
      else if (this.audio.muted) rows.push(`<div class="row hint">🔇 소리 꺼짐 · 눌러서 켜기</div>`);
      if (s.bgm) rows.push(`<div class="row">🎵 <b>${c.bgm[s.bgm] ?? s.bgm}</b></div>`);
      if (s.ambience && s.ambience !== "none") rows.push(`<div class="row">🌧 <b>${c.ambience[s.ambience] ?? s.ambience}</b></div>`);
      if (s.visual) rows.push(`<div class="row">🖼 <b>${c.visual[s.visual] ?? s.visual}</b></div>`);
      if (s.overlay && s.overlay !== "none") rows.push(`<div class="row">✨ <b>${c.overlay?.[s.overlay] ?? s.overlay}</b></div>`);
      if (s.sfx && Date.now() - s.sfx.at < 4000) {
        const conf = s.sfx.source === "jev" ? ` ${Math.round(s.sfx.confidence * 100)}%` : " 사전";
        rows.push(`<div class="row">🔊 <b>${this.sfxLabels[s.sfx.id] ?? s.sfx.id}</b><span class="dim">${conf}</span></div>`);
      }
      if (s.source) rows.push(`<div class="dim">판단: ${s.source}</div>`);
      if (this.audio.ready && !this.audio.muted) rows.push(`<div class="dim">누르면 소리 끄기</div>`);
      this.badge.innerHTML = rows.join("");
    }
  }

  ZSD.Stage = Stage;
})(globalThis);
