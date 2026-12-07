// 화면: 배경 그라데이션(크로스페이드) + 캔버스 입자 + 짧은 화면 효과(번쩍임·흔들림·맥박·마법 빛).
// 채팅 iframe 은 가운데 480px 이고 좌우가 비어 있어, 배경과 입자는 페이지 맨 뒤에 깔린다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (v) => (Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v);

  const CSS = `
    body.zsd-on { background: transparent !important; }
    #zsd-stage { position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; }
    #zsd-stage .zsd-layer { position: absolute; inset: 0; opacity: 0; transition: opacity 2s ease; }
    #zsd-stage .zsd-layer.on { opacity: 1; }
    #zsd-stage .zsd-layer.pulse { animation: zsd-pulse 1.6s ease-in-out infinite; }
    /* 장소 사진 배경: 살짝 흐리게(인물·대사가 앞에 서도록) + 가장자리 어둡게 + 아주 느린 줌 */
    #zsd-stage .zsd-photo { position: absolute; inset: -3%; background: center / cover no-repeat;
      filter: blur(1.2px) saturate(1.05) brightness(.82); animation: zsd-kenburns 60s ease-in-out infinite alternate; }
    #zsd-stage .zsd-photo + .zsd-vig { position: absolute; inset: 0;
      background: radial-gradient(ellipse at 50% 45%, transparent 35%, rgba(0,0,0,.55) 100%), linear-gradient(180deg, rgba(0,0,0,.15), transparent 30%, transparent 70%, rgba(0,0,0,.35)); }
    @keyframes zsd-kenburns { from { transform: scale(1) translate(0, 0); } to { transform: scale(1.06) translate(-1%, -1%); } }
    @media (prefers-reduced-motion: reduce) { #zsd-stage .zsd-photo { animation: none; } }
    #zsd-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    @keyframes zsd-pulse { 50% { filter: brightness(1.5); } }
    .zsd-fx { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; opacity: 0; }
    .zsd-fx.go { animation: zsd-fade var(--d, .6s) ease-out; }
    #zsd-flash { background: #fff; --d: .6s; }
    #zsd-vignette { background: radial-gradient(ellipse at center, transparent 45%, rgba(170,0,20,.55) 100%); --d: .9s; }
    #zsd-glow { --d: 1.4s; }
    @keyframes zsd-fade { 0% { opacity: var(--o, .35); } 100% { opacity: 0; } }
    #zsd-front { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2147483000; }
    #zsd-slash { position: fixed; pointer-events: none; z-index: 2147483001; height: 3px; opacity: 0;
      background: linear-gradient(90deg, transparent, #fff 25%, #fff 75%, transparent);
      box-shadow: 0 0 12px 3px rgba(255,255,255,.85), 0 0 34px 8px rgba(255,70,70,.35); }
    html.zsd-views #zsd-slash { height: 5px; }
    /* 휙 그어진 뒤 자국이 잠깐 남았다가 사라진다 (그어지자마자 지우면 무엇이 지나갔는지 모른다) */
    #zsd-slash.go { animation: zsd-slash 1.6s ease-out; }
    @keyframes zsd-slash { 0% { opacity: 1; clip-path: inset(0 100% 0 0); } 12% { opacity: 1; clip-path: inset(0 0 0 0); }
      55% { opacity: .9; clip-path: inset(0 0 0 0); } 100% { opacity: 0; clip-path: inset(0 0 0 0); } }
    #zsd-frost { position: fixed; pointer-events: none; z-index: 2147483001; opacity: 0; --d: 2.2s; --o: .9;
      box-shadow: inset 0 0 60px 18px rgba(200,235,255,.75); border-radius: 6px; }
    #zsd-frost.go { animation: zsd-fade var(--d) ease-out; }
    #zsd-stage { transition: filter 2s ease; }
    #zsd-stage.zsd-flashback { filter: sepia(.75) saturate(.7) brightness(.9) blur(.6px); }
    #zsd-memory { position: fixed; inset: 0; pointer-events: none; z-index: 2147482999; opacity: 0; transition: opacity 2s ease;
      background: radial-gradient(ellipse at center, transparent 50%, rgba(60,40,20,.55) 100%); }
    #zsd-memory.on { opacity: 1; }
    .zsd-shake { animation: zsd-shake .35s linear; }
    .zsd-shake-big { animation: zsd-shake-big .55s linear; }
    .zsd-jolt { animation: zsd-jolt .12s ease-out; }
    .zsd-beat { animation: zsd-beat .5s ease-out; }
    .zsd-buzz { animation: zsd-buzz .9s linear; }
    .zsd-blur { animation: zsd-blur 1.2s ease-out; }
    @keyframes zsd-shake { 20% { transform: translate(-6px, 3px); } 40% { transform: translate(5px, -4px); } 60% { transform: translate(-4px, 2px); } 80% { transform: translate(3px, -2px); } }
    @keyframes zsd-shake-big { 10% { transform: translate(-14px, 6px) rotate(-.6deg); } 25% { transform: translate(12px, -8px) rotate(.5deg); } 40% { transform: translate(-10px, 5px); } 55% { transform: translate(8px, -4px); } 70% { transform: translate(-5px, 3px); } 85% { transform: translate(3px, -1px); } }
    @keyframes zsd-jolt { 40% { transform: translateY(3px) scale(.997); } }
    @keyframes zsd-beat { 15% { transform: scale(1.018); } 30% { transform: scale(1); } 50% { transform: scale(1.012); } 70% { transform: scale(1); } }
    @keyframes zsd-buzz { 0%,100% { transform: none; } 5%,15%,25%,40%,50%,60%,75%,85%,95% { transform: translateX(-3px); } 10%,20%,30%,45%,55%,65%,80%,90% { transform: translateX(3px); } }
    @keyframes zsd-blur { 0% { filter: blur(4px) brightness(.6); } 100% { filter: none; } }
  `;

  // 순간 입자 폭발 (효과음에 맞춰 채팅창 가운데서 튄다)
  const BURSTS = {
    magic: { n: 40, color: ["#c9a7ff", "#9be7ff", "#ffffff"], speed: [1.5, 5], gravity: -0.02, life: 1.2, r: [1, 2.5] },
    fire:  { n: 50, color: ["#ff9a3c", "#ff6a1a", "#ffd27a"], speed: [2, 7], gravity: -0.05, life: 1.1, r: [1, 3] },
    blue:  { n: 40, color: ["#bfe9ff", "#7fd0ff", "#ffffff"], speed: [1.5, 5], gravity: 0.02, life: 1.0, r: [1, 2.5] },
    spark: { n: 24, color: ["#fff6c8", "#ffd27a"], speed: [3, 8], gravity: 0.15, life: 0.5, r: [0.8, 1.8] },
    glass: { n: 30, color: ["rgba(230,245,255,.9)", "rgba(200,225,255,.8)"], speed: [2, 6], gravity: 0.25, life: 1.0, r: [1.5, 3.5], square: true },
  };

  // 입자 종류. kind: line(빗줄기) dot(점) glow(번지는 빛) petal(꽃잎·낙엽) ring(거품)
  const PARTICLES = {
    rain:      { n: 160, kind: "line", len: [14, 24], vx: [-2.5, -1.5], vy: [14, 20], color: "rgba(200,210,230,.35)" },
    drizzle:   { n: 70, kind: "line", len: [8, 14], vx: [-1.5, -0.8], vy: [9, 13], color: "rgba(200,210,230,.28)" },
    storm:     { n: 230, kind: "line", len: [18, 30], vx: [-5, -3], vy: [18, 26], color: "rgba(200,210,235,.4)", lightning: true },
    snow:      { n: 130, kind: "dot", r: [1, 3], vx: [-0.3, 0.3], vy: [0.5, 1.6], sway: 0.8, color: "rgba(255,255,255,.85)" },
    stars:     { n: 150, kind: "dot", r: [0.5, 1.6], vx: [0, 0], vy: [0, 0], twinkle: true, color: "rgba(255,255,240,.9)" },
    fog:       { n: 14, kind: "glow", r: [140, 260], vx: [0.15, 0.5], vy: [-0.05, 0.05], color: "rgba(210,215,225,.06)" },
    smoke:     { n: 16, kind: "glow", r: [140, 260], vx: [-0.3, 0.3], vy: [-0.25, -0.05], color: "rgba(90,40,120,.09)" },
    sakura:    { n: 45, kind: "petal", size: [5, 9], vx: [0.3, 0.9], vy: [0.6, 1.3], sway: 1.2, color: ["#ffc6d9", "#ffb0c8", "#ffe0ea"] },
    leaves:    { n: 38, kind: "petal", size: [6, 11], vx: [0.2, 0.8], vy: [0.8, 1.6], sway: 1.5, color: ["#d9762b", "#b8461c", "#e8a33a"] },
    embers:    { n: 95, kind: "dot", r: [1, 2.6], vx: [-0.3, 0.3], vy: [-1.7, -0.6], sway: 0.6, flicker: true, glowing: true, color: ["#ff9a3c", "#ff6a1a", "#ffd27a"] },
    fireflies: { n: 42, kind: "dot", r: [1.8, 3.2], vx: [-0.35, 0.35], vy: [-0.35, 0.35], wander: true, flicker: true, glowing: true, color: "#d8ff7a" },
    sparkles:  { n: 95, kind: "dot", r: [0.8, 2.4], vx: [-0.15, 0.15], vy: [-0.7, -0.2], twinkle: true, glowing: true, color: ["#9be7ff", "#c9a7ff", "#ffffff"] },
    motes:     { n: 60, kind: "dot", r: [0.8, 2], vx: [-0.1, 0.1], vy: [-0.35, -0.08], flicker: true, glowing: true, color: "rgba(255,220,150,.8)" },
    hearts:    { n: 34, kind: "heart", size: [5, 10], vx: [-0.2, 0.2], vy: [-0.9, -0.35], sway: 0.9, flicker: true, color: ["#ff7aa8", "#ff9ec0", "#ffc2d6"] },
    bubbles:   { n: 50, kind: "ring", r: [2, 6], vx: [-0.2, 0.2], vy: [-1.5, -0.5], sway: 0.5, color: "rgba(180,240,255,.5)" },
  };

  class Visuals {
    constructor(assets, { chatSelector = 'iframe[src*="frame.pingpong.ai"]' } = {}) {
      this.assets = assets;
      this.chatSelector = chatSelector; // 쇼케이스 페이지에서는 가짜 채팅창을 가리킨다
      this.front = 0;
      this.current = null;
      this.particles = [];
      this.type = null;
      this.raf = null;
      this.nextLightning = 0;
      this.bursts = [];
      this.weather = { type: null, list: [] }; // 배경과 별개로 덧그리는 비·눈
      this.overlay = { id: null, list: [] }; // 장소와 별개인 분위기: 하트(설렘) · 회상(세피아)
    }

    mount() {
      const style = document.createElement("style");
      style.textContent = CSS + (ZSD.scenery?.css || "");
      document.head.appendChild(style);

      this.stage = document.createElement("div");
      this.stage.id = "zsd-stage";
      this.layers = [0, 1].map(() => {
        const l = document.createElement("div");
        l.className = "zsd-layer";
        this.stage.appendChild(l);
        return l;
      });
      this.canvas = document.createElement("canvas");
      this.stage.appendChild(this.canvas);
      this.g = this.canvas.getContext("2d");
      document.body.prepend(this.stage);

      // 앞 캔버스: 채팅창 위로도 비·눈이 내리게 (옅게, 일부만), 순간 폭발 입자
      this.frontCanvas = document.createElement("canvas");
      this.frontCanvas.id = "zsd-front";
      this.f = this.frontCanvas.getContext("2d");
      document.body.appendChild(this.frontCanvas);

      this.fx = {};
      for (const id of ["slash", "frost", "memory"]) {
        const el = document.createElement("div");
        el.id = `zsd-${id}`;
        document.body.appendChild(el);
        this.fx[id] = el;
      }
      for (const id of ["flash", "vignette", "glow"]) {
        const el = document.createElement("div");
        el.id = `zsd-${id}`;
        el.className = "zsd-fx";
        document.body.appendChild(el);
        this.fx[id] = el;
      }

      const resize = () => {
        const dpr = window.devicePixelRatio || 1;
        this.W = innerWidth;
        this.H = innerHeight;
        for (const [cv, g] of [[this.canvas, this.g], [this.frontCanvas, this.f]]) {
          cv.width = this.W * dpr;
          cv.height = this.H * dpr;
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      };
      resize();
      addEventListener("resize", resize);
      document.addEventListener("visibilitychange", () => (document.hidden ? this.#stop() : this.#start()));
      document.body.classList.add("zsd-on");
    }

    setEnabled(on) {
      document.body.classList.toggle("zsd-on", on);
      this.stage.style.display = on ? "" : "none";
      this.frontCanvas.style.display = on ? "" : "none";
      on ? this.#start() : this.#stop();
    }

    setVisual(id) {
      const v = this.assets.visual[id];
      if (!v || id === this.current) return;
      this.current = id;
      const next = this.layers[1 - this.front];
      const prev = this.layers[this.front];
      next.style.background = v.bg;
      // 장소에 사진(assets/bg)이 있으면 사진을, 없으면 코드로 그린 그림을 깐다
      const photo = this.#photo(v.image);
      next.innerHTML = photo
        ? `<div class="zsd-photo" style="background-image:url('${photo}')"></div><div class="zsd-vig"></div>`
        : ZSD.scenery?.render(id) || ""; // 그라데이션 위에 장면 그림 (창문·횃불·책장…)
      next.classList.toggle("pulse", !!v.pulse);
      requestAnimationFrame(() => {
        next.classList.add("on");
        prev.classList.remove("on");
      });
      // 사라진 쪽의 그림은 페이드가 끝난 뒤 비워서 애니메이션이 계속 돌지 않게
      clearTimeout(this.clearTimer);
      this.clearTimer = setTimeout(() => prev.classList.contains("on") || (prev.innerHTML = ""), 2200);
      this.front = 1 - this.front;
      this.#setParticles(v.particles || null);
    }

    // 낮·저녁·밤 사진이 있으면 지금 시각에 맞는 것 (7–16시 낮, 16–19시 저녁, 그 외 밤). 없으면 있는 것 중 하나
    #photo(image) {
      if (!image) return "";
      const h = new Date().getHours();
      const want = h >= 7 && h < 16 ? ["day", "dusk", "night"] : h >= 16 && h < 19 ? ["dusk", "day", "night"] : ["night", "dusk", "day"];
      const path = want.map((k) => image[k]).find(Boolean);
      return path ? chrome.runtime.getURL(path) : "";
    }

    // 효과음에 맞춘 액션. "+" 로 여러 개를 함께 쓴다. 예: "flash+shake-big+burst-fire"
    //   flash · pulse(붉은 테두리) · glow / glow-red / glow-blue
    //   shake · shake-big · jolt3(노크 박자) · beat(심장 박자) · buzz(진동) · blur(쓰러짐)
    //   slash(베기 섬광) · frost(서리) · burst-magic / burst-fire / burst-blue / burst-spark / burst-glass
    screen(kind) {
      for (const k of kind.split("+")) {
        if (k === "flash") this.#play(this.fx.flash);
        else if (k === "pulse") this.#play(this.fx.vignette);
        else if (k.startsWith("glow")) {
          const color = { "glow-red": "255,90,40", "glow-blue": "120,200,255" }[k] || "170,120,255";
          this.fx.glow.style.background = `radial-gradient(ellipse at center, rgba(${color},.35) 0%, transparent 70%)`;
          this.#play(this.fx.glow);
        } else if (k === "shake" || k === "shake-big" || k === "buzz" || k === "blur") this.#animateChat(`zsd-${k}`);
        else if (k === "jolt3") [0, 180, 360].forEach((d) => setTimeout(() => this.#animateChat("zsd-jolt"), d));
        else if (k === "beat") this.#animateChat("zsd-beat");
        else if (k === "slash") this.#slash();
        else if (k === "frost") this.#overChat(this.fx.frost);
        else if (k.startsWith("burst-")) this.#burst(k.slice(6));
      }
    }

    #chat() {
      return document.querySelector(this.chatSelector);
    }

    // 효과를 띄울 자리: 평소엔 채팅창 위, 노벨로 볼 때는 채팅창이 가려져 있으니 화면 전체
    #area() {
      if (document.documentElement.classList.contains("zsd-views")) return { left: 0, top: 0, width: innerWidth, height: innerHeight };
      return this.#chat()?.getBoundingClientRect();
    }

    // 채팅 iframe 만 움직인다 (body 를 움직이면 fixed 배경까지 어긋난다)
    #animateChat(cls) {
      // 노벨로 볼 때 흐려짐은 노벨 화면에 (흔들림은 노벨이 자기 움직임으로 따로 한다)
      const views = cls === "zsd-blur" && document.documentElement.classList.contains("zsd-views") && document.getElementById("zsd-views");
      const chat = views || this.#chat();
      if (!chat) return;
      chat.classList.remove(cls);
      void chat.offsetWidth;
      chat.classList.add(cls);
      chat.addEventListener("animationend", () => chat.classList.remove(cls), { once: true });
    }

    #overChat(el) {
      const r = this.#area();
      if (!r) return;
      Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      this.#play(el);
    }

    #slash() {
      const r = this.#area();
      if (!r) return;
      const el = this.fx.slash;
      const len = Math.hypot(r.width, r.height * 0.5);
      const angle = (Math.random() < 0.5 ? -1 : 1) * rand(15, 30);
      Object.assign(el.style, {
        left: `${r.left + r.width / 2 - len / 2}px`, top: `${r.top + r.height * rand(0.35, 0.6)}px`,
        width: `${len}px`, transform: `rotate(${angle}deg)`,
      });
      this.#play(el);
    }

    #burst(type) {
      const b = BURSTS[type];
      const r = this.#area() || { left: 0, top: 0, width: this.W, height: this.H };
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.55;
      const now = performance.now();
      for (let i = 0; i < b.n; i++) {
        const a = rand(0, Math.PI * 2);
        const v = rand(...b.speed);
        this.bursts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(...b.r), color: pick(b.color), born: now, cfg: b });
      }
      this.#start();
    }

    #play(el) {
      el.classList.remove("go");
      void el.offsetWidth; // 애니메이션 재시작
      el.classList.add("go");
    }

    // 분위기 덧씌움. "hearts": 하트가 피어오름 / "flashback": 화면이 바래고 가장자리가 흐려짐 / "none"
    setOverlay(id) {
      if (id === this.overlay.id) return;
      const cfg = id === "hearts" ? PARTICLES.hearts : null;
      this.overlay = { id, list: cfg ? Array.from({ length: cfg.n }, () => this.#spawn(cfg, true)) : [] };
      this.stage.classList.toggle("zsd-flashback", id === "flashback");
      this.fx.memory.classList.toggle("on", id === "flashback");
      this.#start();
    }

    // 배경 입자와 같은 종류면 겹쳐 그리지 않는다
    setWeather(type) {
      // 창밖 하늘 색은 배경 입자와 겹쳐도 바꾼다
      for (const w of ["drizzle", "rain", "storm", "snow"]) this.stage.classList.toggle(`zsd-wx-${w}`, type === w);
      if (type === this.type) type = null;
      if (type === this.weather.type) return;
      const cfg = PARTICLES[type];
      this.weather = { type, list: cfg ? Array.from({ length: cfg.n }, () => this.#spawn(cfg, true)) : [] };
      this.#start();
    }

    #setParticles(type) {
      this.type = type;
      const cfg = PARTICLES[type];
      this.particles = cfg ? Array.from({ length: cfg.n }, () => this.#spawn(cfg, true)) : [];
      this.#start();
    }

    #spawn(c, anywhere) {
      const p = {
        x: rand(0, this.W),
        y: anywhere ? rand(0, this.H) : c.vy[0] < 0 ? this.H + 10 : -10,
        vx: rand(...c.vx),
        vy: rand(...c.vy),
        color: pick(c.color),
        phase: rand(0, Math.PI * 2),
      };
      if (c.r) p.r = rand(...c.r);
      if (c.len) p.len = rand(...c.len);
      if (c.size) p.size = rand(...c.size);
      p.rot = rand(0, Math.PI * 2);
      return p;
    }

    #busy() {
      return this.particles.length || this.bursts.length || this.weather.list.length || this.overlay.list.length;
    }

    #start() {
      if (this.raf || !this.#busy() || document.hidden) return;
      const tick = (now) => {
        this.#frame(now);
        this.raf = this.#busy() ? requestAnimationFrame(tick) : null;
        if (!this.raf) {
          this.g.clearRect(0, 0, this.W, this.H);
          this.f.clearRect(0, 0, this.W, this.H);
        }
      };
      this.raf = requestAnimationFrame(tick);
    }

    #stop() {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }

    #frame(now) {
      const g = this.g;
      const f = this.f;
      const c = PARTICLES[this.type];
      g.clearRect(0, 0, this.W, this.H);
      f.clearRect(0, 0, this.W, this.H);
      const t = now / 1000;

      if (c) {
        // 번지는 빛(안개·연기)은 글자를 흐리게 하므로 앞에는 안 그린다
        const front = c.kind !== "glow";
        this.particles.forEach((p, i) => {
          this.#move(p, c, t);
          const alpha = this.#alpha(p, c, t);
          drawParticle(g, c, p, alpha);
          if (front && i % 3 === 0) drawParticle(f, c, p, alpha * 0.55); // 채팅창 위: 3개 중 1개만, 옅게
        });
        if (c.lightning && now > this.nextLightning) {
          if (this.nextLightning) this.screen("flash");
          this.nextLightning = now + rand(4000, 9000);
        }
      }

      const w = PARTICLES[this.weather.type];
      if (w) {
        this.weather.list.forEach((p, i) => {
          this.#move(p, w, t);
          drawParticle(g, w, p, 1);
          if (i % 3 === 0) drawParticle(f, w, p, 0.55);
        });
        if (w.lightning && now > this.nextLightning) {
          if (this.nextLightning) this.screen("flash");
          this.nextLightning = now + rand(4000, 9000);
        }
      }

      // 분위기 하트: 배경에도, 채팅창 위에도 옅게 (채팅창 위는 2개 중 1개)
      if (this.overlay.list.length) {
        const h = PARTICLES.hearts;
        this.overlay.list.forEach((p, i) => {
          this.#move(p, h, t);
          const alpha = this.#alpha(p, h, t) * 0.8;
          drawParticle(g, h, p, alpha);
          if (i % 2 === 0) drawParticle(f, h, p, alpha * 0.6);
        });
      }

      // 순간 폭발 입자
      this.bursts = this.bursts.filter((p) => {
        const age = (now - p.born) / 1000;
        if (age > p.cfg.life) return false;
        p.vx *= 0.97;
        p.vy = p.vy * 0.97 + p.cfg.gravity * 4;
        p.x += p.vx;
        p.y += p.vy;
        f.globalAlpha = 1 - age / p.cfg.life;
        f.fillStyle = p.color;
        f.shadowBlur = p.r * 5;
        f.shadowColor = p.color;
        if (p.cfg.square) f.fillRect(p.x, p.y, p.r * 1.6, p.r);
        else {
          f.beginPath();
          f.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          f.fill();
        }
        f.shadowBlur = 0;
        return true;
      });
      f.globalAlpha = 1;
    }

    #move(p, c, t) {
      if (c.wander) {
        p.vx = Math.max(-0.5, Math.min(0.5, p.vx + rand(-0.03, 0.03)));
        p.vy = Math.max(-0.5, Math.min(0.5, p.vy + rand(-0.03, 0.03)));
      }
      p.x += p.vx + (c.sway ? Math.sin(t * 1.5 + p.phase) * c.sway * 0.5 : 0);
      p.y += p.vy;
      p.rot += 0.02;
      const m = 300;
      if (p.y > this.H + m || p.y < -m || p.x > this.W + m || p.x < -m) Object.assign(p, this.#spawn(c, false));
      if (p.x > this.W + 20) p.x = -20;
      if (p.x < -20 && c.kind !== "glow") p.x = this.W + 20;
    }

    #alpha(p, c, t) {
      if (c.twinkle) return 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + p.phase));
      if (c.flicker) return 0.5 + 0.5 * Math.sin(t * 6 + p.phase * 3);
      return 1;
    }
  }

  function drawParticle(g, c, p, alpha) {
    g.globalAlpha = alpha;
    if (c.kind === "line") {
      g.strokeStyle = p.color;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 1.4, p.y - p.len);
      g.stroke();
    } else if (c.kind === "glow") {
      const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      grd.addColorStop(0, p.color);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grd;
      g.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    } else if (c.kind === "petal") {
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.color;
      g.beginPath();
      g.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else if (c.kind === "heart") {
      const z = p.size;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.sin(p.rot) * 0.3);
      g.fillStyle = p.color;
      g.shadowBlur = z * 1.5;
      g.shadowColor = p.color;
      g.beginPath();
      g.moveTo(0, z * 0.35);
      g.bezierCurveTo(-z * 1.1, -z * 0.45, -z * 0.45, -z * 1.15, 0, -z * 0.45);
      g.bezierCurveTo(z * 0.45, -z * 1.15, z * 1.1, -z * 0.45, 0, z * 0.35);
      g.fill();
      g.restore();
    } else if (c.kind === "ring") {
      g.strokeStyle = p.color;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.stroke();
    } else {
      if (c.glowing) {
        g.shadowBlur = p.r * 6;
        g.shadowColor = p.color;
      }
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
  }

  ZSD.Visuals = Visuals;
})(globalThis);
