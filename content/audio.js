// 소리: BGM · 환경음 · 효과음 세 버스.
// assets.json 의 files 에 음원 경로가 있으면 그 파일을, 없으면 아래 합성음(임시)을 쓴다.
// 크롬 자동재생 정책 때문에 사용자가 한 번 클릭(unlock)한 뒤에야 소리를 낼 수 있다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});
  const FADE = 2.5;
  const rand = (a, b) => a + Math.random() * (b - a);

  class AudioEngine {
    constructor(assets) {
      this.assets = assets;
      this.ctx = null;
      this.volume = 0.5;
      this.loops = { bgm: null, ambience: null };
      this.want = { bgm: null, ambience: null };
      this.buffers = new Map();
      this.muted = false;
    }

    // 크롬은 사용자가 페이지를 한 번 누르기 전엔 AudioContext 를 멈춰 둔다 (running 이어야 실제로 들린다)
    get ready() {
      return this.ctx?.state === "running";
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        return;
      }
      const ctx = (this.ctx = new AudioContext());
      ctx.onstatechange = () => this.onState?.();
      // 효과음을 크게 키우면 겹칠 때 찢어지므로 마지막에 리미터를 둔다
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.25;
      this.limiter.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume; // 오리지널(음소거)에서 처음 눌러도 새지 않게
      this.master.connect(this.limiter);
      // 효과음이 묻히지 않게 BGM·환경음은 낮게, 효과음은 크게
      this.bus = {};
      for (const [name, level] of Object.entries(this.#levels())) {
        this.bus[name] = ctx.createGain();
        this.bus[name].gain.value = level;
        this.bus[name].connect(this.master);
      }
      this.noise = makeNoiseBuffers(ctx);
      for (const layer of ["bgm", "ambience"]) if (this.want[layer]) this.setLoop(layer, this.want[layer], true);
      // 효과음은 대사와 타이밍이 맞아야 하므로 미리 다 불러 둔다 (전부 1MB 남짓)
      for (const f of Object.values(this.assets.files.sfx || {}).flat()) this.#load(f).catch(() => {});
    }

    setVolume(v) {
      this.volume = v;
      if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
    }

    // 배지를 다시 누르면 음소거. BGM·환경음은 멈추지 않고 소리만 줄여서, 다시 켜면 그 자리에서 이어진다.
    // 꺼진 동안의 효과음은 쌓아 두지 않고 버린다 (켜는 순간 몰아서 터지지 않게)
    setMuted(on) {
      this.muted = !!on;
      if (!this.ctx) return;
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }

    // 효과음 크기 (BGM 대비 배수). 팝업의 "효과음 크기"
    setSfxVolume(v) {
      this.sfxVolume = v;
      if (this.ctx) this.bus.sfx.gain.setTargetAtTime(this.#levels().sfx, this.ctx.currentTime, 0.1);
    }

    #levels() {
      return { bgm: 0.45, ambience: 0.55, sfx: 2.4 * (this.sfxVolume ?? 1) };
    }

    // 덕킹: 효과음이 나는 동안 BGM·환경음을 잠깐 낮췄다가 되돌린다
    #duck() {
      const t = this.ctx.currentTime;
      const lv = this.#levels();
      for (const name of ["bgm", "ambience"]) {
        const g = this.bus[name].gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(lv[name] * 0.35, t + 0.05);
        g.setValueAtTime(lv[name] * 0.35, t + 0.7);
        g.linearRampToValueAtTime(lv[name], t + 1.5);
      }
    }

    stopAll() {
      for (const layer of ["bgm", "ambience"]) {
        this.#seq[layer] = (this.#seq[layer] || 0) + 1; // 불러오는 중이던 곡도 시작하지 않게
        this.loops[layer]?.stop();
        this.loops[layer] = null;
      }
    }

    // layer: "bgm" | "ambience"
    // 층마다 곡은 하나만: 호출마다 번호를 매기고, 불러오는 사이 더 새 호출이 있었으면 시작하지 않는다.
    // (예전엔 "원하는 곡 id"만 비교해서, 같은 곡이 불러오는 중에 한 번 더 불리면 둘 다 시작했고,
    //  먼저 시작한 쪽은 아무도 기억하지 않아 다음 곡으로 바뀐 뒤에도 계속 흘렀다)
    #seq = {};
    async setLoop(layer, id, force = false) {
      if (!force && this.want[layer] === id) return;
      this.want[layer] = id;
      if (!this.ctx) return;
      const seq = (this.#seq[layer] = (this.#seq[layer] || 0) + 1);
      this.loops[layer]?.stop();
      this.loops[layer] = null;
      const out = this.ctx.createGain();
      out.gain.setValueAtTime(0, this.ctx.currentTime);
      out.gain.linearRampToValueAtTime(1, this.ctx.currentTime + FADE);
      out.connect(this.bus[layer]);

      const file = this.#file(layer, id);
      let stopInner;
      if (file) {
        const src = this.ctx.createBufferSource();
        src.buffer = await this.#load(file);
        if (this.#seq[layer] !== seq) return out.disconnect(); // 불러오는 사이에 더 새 호출이 있었다
        src.loop = true;
        src.connect(this.#fileGain(layer, out));
        src.start();
        stopInner = (t) => src.stop(t);
      } else if (layer === "bgm") {
        stopInner = bgmSynth(this.ctx, out, this.assets.bgm[id]);
      } else {
        stopInner = ambienceSynth(this.ctx, out, this.assets.ambience[id] || [], this.noise);
      }
      const ctx = this.ctx;
      this.loops[layer]?.stop(); // 혹시 남은 것이 있으면 확실히 끈다
      this.loops[layer] = {
        stop() {
          const t = ctx.currentTime;
          out.gain.cancelScheduledValues(t);
          out.gain.setValueAtTime(out.gain.value, t);
          out.gain.linearRampToValueAtTime(0, t + FADE);
          stopInner?.(t + FADE + 0.1);
        },
      };
    }

    // who: jev 가 답한 목소리 주인(female·male). 그 판("id@female")이 있으면 그것, 없으면 기본 음원
    async playSfx(id, who = "") {
      if (!this.ctx || this.muted) return false;
      const file = (who && this.#file("sfx", `${id}@${who}`)) || this.#file("sfx", id) || this.#file("sfx", `${id}@female`) || this.#file("sfx", `${id}@male`);
      if (file) {
        const buffer = await this.#load(file);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rand(0.95, 1.05); // 같은 소리가 반복돼도 기계적으로 안 들리게
        src.connect(this.#fileGain("sfx", this.bus.sfx));
        this.#duck();
        src.start();
        return true;
      }
      const t = this.ctx.currentTime + 0.02;
      this.#duck();
      const recipe = RECIPES[this.assets.sfx[id]];
      if (!recipe) return false;
      recipe(this.ctx, this.bus.sfx, t, this.noise);
      return true;
    }

    // 같은 id 에 음원이 여러 개면 무작위로 하나
    #file(layer, id) {
      const f = this.assets.files[layer]?.[id];
      return Array.isArray(f) ? f[Math.floor(Math.random() * f.length)] : f;
    }

    // 음원은 정규화되어 합성음보다 훨씬 크다. 버스 앞에서 맞춘다
    #fileGain(layer, dest) {
      const g = this.ctx.createGain();
      g.gain.value = this.assets.files.gain?.[layer] ?? 1;
      g.connect(dest);
      return g;
    }

    async #load(path) {
      if (!this.buffers.has(path)) {
        const data = await fetch(chrome.runtime.getURL(path)).then((r) => r.arrayBuffer());
        this.buffers.set(path, await this.ctx.decodeAudioData(data));
      }
      return this.buffers.get(path);
    }
  }

  // ── 임시 BGM: 화음 패드 + (선택) 아르페지오 · 트레몰로 · 반짝임 ──────────────
  function bgmSynth(ctx, out, p) {
    if (!p) return () => {};
    const level = 0.05 * (p.gain ?? 1);
    const pad = ctx.createGain();
    pad.gain.value = p.arp ? level * 0.5 : level;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = p.wave === "sine" ? 5000 : 1600;
    pad.connect(lp).connect(out);

    const nodes = p.chord.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = p.wave;
      o.frequency.value = f;
      o.detune.value = (i - 1) * 5;
      o.connect(pad);
      o.start();
      return o;
    });

    if (p.tremolo) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = p.tremolo;
      depth.gain.value = pad.gain.value * 0.6;
      lfo.connect(depth).connect(pad.gain);
      lfo.start();
      nodes.push(lfo);
    }
    if (p.shimmer) {
      p.chord.forEach((f) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        o.frequency.value = f * 2;
        g.gain.value = level * 0.25;
        lfo.frequency.value = rand(0.1, 0.3);
        lg.gain.value = 8;
        lfo.connect(lg).connect(o.detune);
        o.connect(g).connect(out);
        o.start();
        lfo.start();
        nodes.push(o, lfo);
      });
    }

    let timer = null;
    if (p.arp) {
      const step = 60 / p.arp / 2;
      let next = ctx.currentTime + 0.1;
      let i = 0;
      timer = setInterval(() => {
        while (next < ctx.currentTime + 0.2) {
          const f = p.chord[i % p.chord.length] * (i % 8 >= 4 ? 2 : 1);
          pluck(ctx, out, next, f, level * 2.2, p.wave === "square" ? "square" : "triangle");
          next += step;
          i++;
        }
      }, 50);
    }
    return (t) => {
      nodes.forEach((n) => n.stop(t));
      setTimeout(() => clearInterval(timer), (t - ctx.currentTime) * 1000);
    };
  }

  function pluck(ctx, out, t, freq, vol, type = "triangle") {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.4);
  }

  // ── 임시 환경음: 색깔 노이즈 + 필터, 무작위 '톡' 소리, 불 타닥임 ────────────
  function ambienceSynth(ctx, out, layers, noise) {
    const stops = [];
    for (const L of layers) {
      if (L.noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise[L.noise];
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = L.filter;
        f.frequency.value = L.freq;
        if (L.q) f.Q.value = L.q;
        const g = ctx.createGain();
        g.gain.value = L.gain;
        src.connect(f).connect(g).connect(out);
        src.start();
        stops.push((t) => src.stop(t));
        if (L.lfo) stops.push(lfoTo(ctx, g.gain, L.lfo, L.gain * 0.6));
        if (L.sweep) stops.push(lfoTo(ctx, f.frequency, L.sweep, L.freq * 0.5));
      } else if (L.plinks || L.crackle) {
        const rate = L.plinks ? L.rate : L.crackle;
        let next = ctx.currentTime + rand(0, 1 / rate);
        const timer = setInterval(() => {
          while (next < ctx.currentTime + 0.3) {
            if (L.plinks) {
              tone(ctx, out, next, { freq: rand(...L.plinks), dur: L.decay, vol: L.gain, glide: L.chirp ? 1.3 : null });
            } else {
              noiseHit(ctx, out, next, noise, { dur: 0.012, filter: "highpass", freq: 2000, vol: L.gain * rand(0.5, 1.5) });
            }
            next += -Math.log(1 - Math.random()) / rate; // 무작위 간격(포아송)
          }
        }, 100);
        stops.push((t) => setTimeout(() => clearInterval(timer), (t - ctx.currentTime) * 1000));
      }
    }
    return (t) => stops.forEach((s) => s(t));
  }

  function lfoTo(ctx, param, rate, depth) {
    const lfo = ctx.createOscillator();
    const g = ctx.createGain();
    lfo.frequency.value = rate;
    g.gain.value = depth;
    lfo.connect(g).connect(param);
    lfo.start();
    return (t) => lfo.stop(t);
  }

  function makeNoiseBuffers(ctx) {
    const len = ctx.sampleRate * 2;
    const make = (fill) => {
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      fill(b.getChannelData(0));
      return b;
    };
    return {
      white: make((d) => d.forEach((_, i) => (d[i] = Math.random() * 2 - 1))),
      pink: make((d) => {
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < d.length; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029591;
          b1 = 0.985 * b1 + w * 0.032534;
          b2 = 0.95 * b2 + w * 0.048056;
          d[i] = (b0 + b1 + b2 + w * 0.05) * 3;
        }
      }),
      brown: make((d) => {
        let last = 0;
        for (let i = 0; i < d.length; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          d[i] = last * 3.5;
        }
      }),
    };
  }

  // ── 효과음 합성 도구 ─────────────────────────────────────────────────
  // tone: 주파수 freq 에서 to 로 미끄러지는 음 (glide 배수로도 지정 가능)
  function tone(ctx, out, t, { freq, to, glide, dur, type = "sine", vol = 0.3, attack = 0.005, vibrato = 0 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const end = to ?? (glide ? freq * glide : null);
    if (end) o.frequency.exponentialRampToValueAtTime(end, t + dur);
    if (vibrato) {
      const l = ctx.createOscillator();
      const lg = ctx.createGain();
      l.frequency.value = 6;
      lg.gain.value = vibrato;
      l.connect(lg).connect(o.frequency);
      l.start(t);
      l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noiseHit(ctx, out, t, noise, { dur, filter = "lowpass", freq = 800, to, q, vol = 0.4, attack = 0.003, color = "white" }) {
    const src = ctx.createBufferSource();
    src.buffer = noise[color];
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (q) f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // n 번 반복. gap 은 고정 간격(초) 또는 i 번째 다음까지의 간격을 주는 함수
  const repeat = (n, gap, fn) => (c, o, t, z) => {
    let off = 0;
    for (let i = 0; i < n; i++) {
      fn(c, o, t + off, z, i);
      off += typeof gap === "function" ? gap(i) : gap;
    }
  };
  const T = (opts) => (c, o, t) => tone(c, o, t, opts);
  const N = (opts) => (c, o, t, z) => noiseHit(c, o, t, z, opts);
  const all = (...fns) => (c, o, t, z) => fns.forEach((f) => f(c, o, t, z));
  const at = (dt, fn) => (c, o, t, z) => fn(c, o, t + dt, z);

  const thud = all(T({ freq: 90, to: 45, dur: 0.2, vol: 0.9 }), N({ dur: 0.1, freq: 400, vol: 0.8 }));
  const click = all(T({ freq: 2000, dur: 0.03, type: "square", vol: 0.15 }), at(0.05, T({ freq: 1200, dur: 0.03, type: "square", vol: 0.12 })));
  const step = N({ dur: 0.09, freq: 280, vol: 0.9, color: "brown" });
  const clinkOne = (c, o, t) => tone(c, o, t, { freq: rand(2600, 3600), dur: 0.25, vol: 0.08 });
  const sparkle = repeat(6, 0.06, (c, o, t) => tone(c, o, t, { freq: rand(2500, 5500), dur: 0.3, vol: 0.05 }));
  const bellAt = (f, vol = 0.12, dur = 2.5) => all(T({ freq: f, dur, vol }), T({ freq: f * 2.01, dur: dur * 0.6, vol: vol * 0.4 }), T({ freq: f * 3.02, dur: dur * 0.3, vol: vol * 0.2 }));
  const voiceBurst = (f, bp, dur, vol) => (c, o, t, z) => {
    const os = c.createOscillator();
    const fl = c.createBiquadFilter();
    const g = c.createGain();
    os.type = "sawtooth";
    os.frequency.setValueAtTime(f, t);
    os.frequency.linearRampToValueAtTime(f * 0.85, t + dur);
    fl.type = "bandpass";
    fl.frequency.value = bp;
    fl.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    os.connect(fl).connect(g).connect(o);
    os.start(t);
    os.stop(t + dur + 0.05);
  };

  const RECIPES = {
    knock: repeat(3, 0.18, all(T({ freq: 140, to: 70, dur: 0.12, vol: 0.9 }), N({ dur: 0.04, freq: 1200, vol: 0.5 }))),
    slam: all(N({ dur: 0.5, freq: 400, vol: 0.8, color: "brown" }), T({ freq: 70, to: 40, dur: 0.3, vol: 0.7 })),
    creak: T({ freq: 320, to: 170, dur: 0.8, type: "sawtooth", vol: 0.15, vibrato: 12 }),
    click,
    steps: repeat(4, 0.38, step),
    run: repeat(7, 0.17, step),
    heels: repeat(4, 0.32, all(T({ freq: 1800, dur: 0.04, vol: 0.35 }), N({ dur: 0.03, filter: "highpass", freq: 3000, vol: 0.5 }))),
    armor: repeat(4, 0.45, all(step, T({ freq: rand(800, 1000), dur: 0.2, type: "triangle", vol: 0.04 }))),
    draw: all(N({ dur: 0.45, filter: "bandpass", freq: 2000, to: 6000, q: 2, vol: 0.4 }), at(0.3, T({ freq: 3200, dur: 0.9, type: "triangle", vol: 0.06 }))),
    clash: all(T({ freq: 1800, dur: 0.7, type: "triangle", vol: 0.12 }), T({ freq: 2750, dur: 0.5, vol: 0.07 }), T({ freq: 4100, dur: 0.3, vol: 0.04 }), N({ dur: 0.1, filter: "highpass", freq: 3000, vol: 0.4 })),
    slash: N({ dur: 0.25, filter: "bandpass", freq: 900, to: 4500, q: 1.5, vol: 0.5 }),
    gunshot: all(N({ dur: 0.25, freq: 3000, vol: 1 }), T({ freq: 120, to: 40, dur: 0.2, vol: 0.6 })),
    reload: all(click, at(0.25, click)),
    bow: all(T({ freq: 200, to: 110, dur: 0.25, type: "triangle", vol: 0.2 }), N({ dur: 0.3, filter: "bandpass", freq: 1500, to: 400, vol: 0.2 })),
    magic: all(T({ freq: 400, to: 1600, dur: 0.6, vol: 0.12 }), at(0.2, sparkle)),
    fire: N({ dur: 1.1, freq: 900, vol: 0.55, attack: 0.25, color: "brown" }),
    ice: repeat(6, 0.05, (c, o, t) => tone(c, o, t, { freq: rand(2500, 5000), dur: 0.35, type: "triangle", vol: 0.07 })),
    zap: all(repeat(6, 0.05, (c, o, t) => tone(c, o, t, { freq: rand(300, 2000), dur: 0.05, type: "sawtooth", vol: 0.1 })), N({ dur: 0.35, filter: "highpass", freq: 2000, vol: 0.3 })),
    heal: repeat(4, 0.08, (c, o, t, z, i) => tone(c, o, t, { freq: [523.25, 659.25, 783.99, 1046.5][i], dur: 0.6, vol: 0.09 })),
    whoosh: N({ dur: 0.5, filter: "bandpass", freq: 300, to: 3000, q: 1, vol: 0.4, attack: 0.2 }),
    summon: all(T({ freq: 80, to: 160, dur: 1.2, type: "triangle", vol: 0.3, attack: 0.3 }), at(0.4, sparkle)),
    shimmer: repeat(8, 0.06, (c, o, t) => tone(c, o, t, { freq: rand(3000, 6000), dur: 0.4, vol: 0.04 })),
    barrier: all(T({ freq: 330, dur: 1.0, vol: 0.08, attack: 0.1, vibrato: 4 }), T({ freq: 495, dur: 1.0, vol: 0.06, attack: 0.1 })),
    punch: all(N({ dur: 0.15, freq: 600, vol: 0.9 }), T({ freq: 100, to: 50, dur: 0.15, vol: 0.7 })),
    slap: all(N({ dur: 0.08, filter: "highpass", freq: 1500, vol: 0.8 }), N({ dur: 0.1, filter: "bandpass", freq: 800, vol: 0.4 })),
    fall: all(thud, at(0.14, thud)),
    explosion: all(N({ dur: 1.6, freq: 500, vol: 1, color: "brown" }), T({ freq: 60, to: 30, dur: 1, vol: 0.7 })),
    glass: all(N({ dur: 0.4, filter: "highpass", freq: 3000, vol: 0.4 }), repeat(5, 0.04, clinkOne)),
    crash: all(N({ dur: 0.6, filter: "bandpass", freq: 1200, vol: 0.7 }), repeat(4, 0.07, clinkOne)),
    thud,
    giggle: repeat(5, 0.13, (c, o, t, z, i) => voiceBurst(i % 2 ? 380 : 440, 1300, 0.09, 0.45)(c, o, t)),
    evil: repeat(4, 0.26, (c, o, t) => voiceBurst(170, 700, 0.2, 0.5)(c, o, t)),
    sigh: N({ dur: 1.2, filter: "bandpass", freq: 900, to: 450, q: 1, vol: 0.6, attack: 0.3, color: "pink" }),
    gasp: N({ dur: 0.25, filter: "bandpass", freq: 1600, q: 1, vol: 0.3, attack: 0.05 }),
    scream: (c, o, t) => voiceBurst(950, 2200, 0.9, 0.3)(c, o, t),
    sob: repeat(3, 0.3, (c, o, t) => voiceBurst(300, 800, 0.18, 0.35)(c, o, t)),
    cheer: all(N({ dur: 1.6, filter: "bandpass", freq: 900, vol: 0.4, attack: 0.3, color: "pink" }), at(0.2, T({ freq: 2000, to: 2500, dur: 0.3, vol: 0.06 }))),
    applause: repeat(50, () => rand(0.02, 0.05), N({ dur: 0.02, filter: "highpass", freq: 1500, vol: 0.25 })),
    whisper: N({ dur: 0.9, filter: "highpass", freq: 3000, vol: 0.35, attack: 0.2, color: "pink" }),
    cough: all(N({ dur: 0.12, filter: "bandpass", freq: 500, vol: 0.5 }), at(0.2, N({ dur: 0.12, filter: "bandpass", freq: 450, vol: 0.4 }))),
    murmur: N({ dur: 1.6, filter: "bandpass", freq: 600, q: 0.7, vol: 0.6, attack: 0.4, color: "pink" }),
    heartbeat: repeat(2, 0.25, T({ freq: 65, to: 40, dur: 0.18, vol: 0.8 })),
    heartbeat_fast: repeat(6, (i) => (i % 2 ? 0.3 : 0.15), T({ freq: 70, to: 42, dur: 0.14, vol: 0.8 })), // 쿵-쿵 · 쿵-쿵
    kiss: all(T({ freq: 1200, to: 600, dur: 0.06, vol: 0.15 }), N({ dur: 0.04, filter: "highpass", freq: 3000, vol: 0.1 })),
    rustle: N({ dur: 0.35, filter: "highpass", freq: 2000, vol: 0.15, attack: 0.05 }),
    gulp: T({ freq: 300, to: 140, dur: 0.12, vol: 0.3 }),
    snap: N({ dur: 0.03, filter: "highpass", freq: 2500, vol: 0.7 }),
    thunder: N({ dur: 2.5, freq: 300, vol: 0.75, color: "brown" }),
    gust: N({ dur: 1.2, filter: "bandpass", freq: 400, to: 900, q: 1, vol: 0.3, attack: 0.4, color: "pink" }),
    bird: repeat(3, 0.12, T({ freq: 3000, to: 4200, dur: 0.08, vol: 0.08 })),
    crow: repeat(2, 0.4, (c, o, t) => voiceBurst(600, 1200, 0.3, 0.1)(c, o, t)),
    howl: T({ freq: 400, to: 700, dur: 2, vol: 0.12, attack: 0.4, vibrato: 8 }),
    bark: repeat(2, 0.22, (c, o, t) => voiceBurst(500, 1000, 0.1, 0.2)(c, o, t)),
    meow: T({ freq: 700, to: 1000, dur: 0.5, vol: 0.12, attack: 0.08 }),
    roar: all(T({ freq: 90, to: 55, dur: 1.5, type: "sawtooth", vol: 0.25, attack: 0.2 }), N({ dur: 1.5, freq: 400, vol: 0.5, attack: 0.2, color: "brown" })),
    growl: T({ freq: 70, to: 60, dur: 1.0, type: "sawtooth", vol: 0.2, attack: 0.15, vibrato: 18 }),
    neigh: T({ freq: 900, to: 650, dur: 0.8, type: "sawtooth", vol: 0.06, vibrato: 40 }),
    splash: N({ dur: 0.5, filter: "bandpass", freq: 1500, vol: 0.5 }),
    ring: repeat(2, 1.2, repeat(16, 0.05, (c, o, t, z, i) => tone(c, o, t, { freq: i % 2 ? 1000 : 1400, dur: 0.05, type: "square", vol: 0.05 }))),
    buzz: repeat(3, 0.35, T({ freq: 140, dur: 0.25, type: "square", vol: 0.06 })),
    ding: all(T({ freq: 1320, dur: 0.6, vol: 0.12 }), at(0.12, T({ freq: 1760, dur: 0.6, vol: 0.1 }))),
    bell: bellAt(262, 0.15, 3),
    school_bell: repeat(30, 0.05, T({ freq: 1000, dur: 0.05, type: "square", vol: 0.04 })),
    tick: repeat(4, 0.5, T({ freq: 3000, dur: 0.02, type: "square", vol: 0.08 })),
    chime: repeat(4, 0.5, (c, o, t, z, i) => bellAt([659.25, 523.25, 587.33, 392][i], 0.1, 1.5)(c, o, t)),
    clink: all(T({ freq: 3000, dur: 0.3, vol: 0.1 }), T({ freq: 4500, dur: 0.2, vol: 0.05 })),
    pour: N({ dur: 1.2, filter: "bandpass", freq: 1500, to: 2500, q: 2, vol: 0.15, attack: 0.1 }),
    scrape: N({ dur: 0.4, filter: "bandpass", freq: 400, to: 700, q: 3, vol: 0.3, attack: 0.05 }),
    jingle: repeat(8, 0.05, clinkOne),
    coin: all(T({ freq: 2600, dur: 0.1, vol: 0.1 }), at(0.08, T({ freq: 3400, dur: 0.35, vol: 0.1 }))),
    shutter: all(click, N({ dur: 0.05, filter: "highpass", freq: 3000, vol: 0.3 })),
    typing: repeat(8, () => rand(0.07, 0.14), T({ freq: 1800, dur: 0.02, type: "square", vol: 0.06 })),
    engine: T({ freq: 55, to: 80, dur: 1.5, type: "sawtooth", vol: 0.15, attack: 0.3 }),
    brake: all(T({ freq: 1800, to: 1500, dur: 0.8, type: "sawtooth", vol: 0.05 }), N({ dur: 0.8, filter: "bandpass", freq: 2000, vol: 0.2 })),
    train: all(N({ dur: 2, freq: 400, vol: 0.3, attack: 0.3, color: "brown" }), repeat(4, 0.45, thud)),
    gallop: repeat(4, 0.5, repeat(3, 0.09, step)),
    carriage: all(repeat(4, 0.4, step), T({ freq: 260, to: 200, dur: 1.4, type: "sawtooth", vol: 0.03, vibrato: 8 })),
    siren: repeat(2, 1, all(T({ freq: 700, to: 1100, dur: 0.5, vol: 0.08 }), at(0.5, T({ freq: 1100, to: 700, dur: 0.5, vol: 0.08 })))),
  };

  ZSD.AudioEngine = AudioEngine;
})(globalThis);
