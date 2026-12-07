// 장면 배경 그림: 그라데이션 위에 얹는 SVG 실루엣 + 느린 움직임(빛줄기·횃불·구름·네온).
// 외부 이미지를 쓰지 않고 코드로 그린다 → 용량 0, 라이선스 걱정 없음, 장면 색과 정확히 맞음.
//
// 채팅창은 화면 가운데를 덮으므로, 눈에 띄는 요소(창문·횃불·책장·기둥)는 좌우에 둔다.
// viewBox 1600×1000, slice: 화면 비율이 달라도 가운데 기준으로 잘린다.
// 무작위 요소(별·건물·책)는 장면마다 시드를 고정해 들어올 때마다 같은 그림이 나온다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});
  const W = 1600;
  const H = 1000;

  const CSS = `
    .zsd-scenery { position: absolute; inset: 0; width: 100%; height: 100%; }
    .zsd-sc-flicker { animation: zsd-sc-flicker 2.8s infinite; }
    .zsd-sc-flicker.b { animation-duration: 3.4s; animation-delay: -1.1s; }
    .zsd-sc-breathe { animation: zsd-sc-breathe 7s ease-in-out infinite alternate; }
    .zsd-sc-breathe.b { animation-delay: -3.5s; }
    .zsd-sc-drift { animation: zsd-sc-drift 160s linear infinite; }
    .zsd-sc-drift.b { animation-duration: 240s; }
    .zsd-sc-sway { animation: zsd-sc-sway 6s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: top center; }
    .zsd-sc-spin { animation: zsd-sc-spin 140s linear infinite; transform-box: fill-box; transform-origin: center; }
    .zsd-sc-spin.r { animation-direction: reverse; animation-duration: 90s; }
    .zsd-sc-neon { animation: zsd-sc-neon 5s infinite; }
    .zsd-sc-neon.b { animation-delay: -2.2s; animation-duration: 7s; }
    .zsd-sc-bolt { opacity: 0; animation: zsd-sc-bolt 9s infinite; }
    .zsd-sc-sweep { animation: zsd-sc-sweep 7s ease-in-out infinite alternate; }
    .zsd-sc-sweep.b { animation-duration: 9s; animation-delay: -4s; }
    .zsd-sc-sweep.c { animation-duration: 11s; animation-delay: -2s; }
    .zsd-sc-wave { animation: zsd-sc-wave 9s ease-in-out infinite alternate; }
    @keyframes zsd-sc-flicker { 0%,100% { opacity: 1; } 12% { opacity: .82; } 25% { opacity: .95; } 41% { opacity: .75; } 58% { opacity: 1; } 77% { opacity: .86; } }
    @keyframes zsd-sc-breathe { from { opacity: .45; } to { opacity: 1; } }
    @keyframes zsd-sc-drift { from { transform: translateX(0); } to { transform: translateX(-${W}px); } }
    @keyframes zsd-sc-sway { from { transform: rotate(-1.6deg); } to { transform: rotate(1.6deg); } }
    @keyframes zsd-sc-spin { to { transform: rotate(360deg); } }
    @keyframes zsd-sc-neon { 0%,100% { opacity: 1; } 3% { opacity: .3; } 5% { opacity: 1; } 47% { opacity: 1; } 48% { opacity: .5; } 50% { opacity: 1; } }
    @keyframes zsd-sc-bolt { 0%,93% { opacity: 0; } 94% { opacity: 1; } 95% { opacity: .1; } 96% { opacity: .85; } 99%,100% { opacity: 0; } }
    @keyframes zsd-sc-sweep { from { transform: rotate(-24deg); } to { transform: rotate(24deg); } }
    @keyframes zsd-sc-wave { from { transform: translateX(-20px); } to { transform: translateX(20px); } }
    /* 창밖 날씨: 비·폭풍·눈이면 창밖 하늘을 흐리게 (visuals.setWeather 가 무대에 클래스를 단다) */
    .zsd-sky { transition: filter 2.5s ease; }
    #zsd-stage.zsd-wx-drizzle .zsd-sky { filter: brightness(.7) saturate(.5); }
    #zsd-stage.zsd-wx-rain .zsd-sky { filter: brightness(.5) saturate(.35) hue-rotate(10deg); }
    #zsd-stage.zsd-wx-storm .zsd-sky { filter: brightness(.32) saturate(.25) hue-rotate(15deg); }
    #zsd-stage.zsd-wx-snow .zsd-sky { filter: brightness(.85) saturate(.2); }
    /* 주의: 아래 애니메이션은 opacity 를 바꾸므로, 요소의 opacity 속성을 덮어쓴다.
       옅게 두고 싶으면 바깥 <g opacity> 로 감싼다. */
    @media (prefers-reduced-motion: reduce) { .zsd-scenery * { animation: none !important; } }
  `;

  // ── 도구 ────────────────────────────────────────────────────────────
  // 그라데이션·패턴 정의는 그릴 때 여기에 모았다가 render() 가 <defs> 에 넣는다
  let gid = 0;
  let defsBuf = [];
  const uid = (p) => `zsd${p}${++gid}`;
  const def = (d) => defsBuf.push(d);
  const n = (v) => Math.round(v * 10) / 10;

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 번지는 빛 (방사형). cls 로 깜빡임·숨쉬기
  function glow(cx, cy, r, color, opacity = 1, cls = "") {
    const id = uid("g");
    def(`<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
    return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>`;
  }

  // 비스듬한 빛줄기 (창문에서 바닥으로)
  function beam(x1, y1, w, len, angle, color, opacity, cls = "zsd-sc-breathe") {
    const id = uid("b");
    def(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>`);
    return `<polygon class="${cls}" points="${x1},${y1} ${x1 + w},${y1} ${n(x1 + w * 1.8)},${y1 + len} ${n(x1 - w * 0.4)},${y1 + len}" fill="url(#${id})" transform="rotate(${angle} ${x1} ${y1})"/>`;
  }

  // 창문: 바깥 하늘 + 창틀 + 창살
  function windowPane(x, y, w, h, sky, frame, { cols = 2, rows = 2, arch = false, inner = "" } = {}) {
    const id = uid("w");
    const clip = uid("c");
    const top = arch ? `M${x},${y + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w},${y + w / 2}` : `M${x},${y} L${x + w},${y}`;
    const shape = `${top} L${x + w},${y + h} L${x},${y + h} Z`;
    let bars = "";
    for (let i = 1; i < cols; i++) bars += `<rect x="${n(x + (w * i) / cols - 4)}" y="${y}" width="8" height="${h}" fill="${frame}"/>`;
    for (let i = 1; i < rows; i++) bars += `<rect x="${x}" y="${n(y + (h * i) / rows - 4)}" width="${w}" height="8" fill="${frame}"/>`;
    def(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient><clipPath id="${clip}"><path d="${shape}"/></clipPath>`);
    return `<g class="zsd-sky"><path d="${shape}" fill="url(#${id})"/><g clip-path="url(#${clip})">${inner}</g></g><g clip-path="url(#${clip})">${bars}</g><path d="${shape}" fill="none" stroke="${frame}" stroke-width="14"/>`;
  }

  // 흐르는 구름. 두 장을 이어 붙여 끊김 없이 돈다
  function clouds(seed, y0, y1, color, opacity, cls = "zsd-sc-drift") {
    const r = rng(seed);
    let c = "";
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 6; i++) {
        const cx = k * W + i * (W / 6) + r() * 120;
        const cy = y0 + r() * (y1 - y0);
        const s = 50 + r() * 60;
        c += `<g opacity="${opacity}" fill="${color}"><ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(s * 1.9)}" ry="${n(s * 0.55)}"/><ellipse cx="${n(cx - s * 0.6)}" cy="${n(cy - s * 0.25)}" rx="${n(s * 0.8)}" ry="${n(s * 0.5)}"/><ellipse cx="${n(cx + s * 0.5)}" cy="${n(cy - s * 0.35)}" rx="${n(s)}" ry="${n(s * 0.6)}"/></g>`;
      }
    }
    return `<g class="${cls}">${c}</g>`;
  }

  function stars(seed, count, y1, color = "#fff") {
    const r = rng(seed);
    let s = "";
    for (let i = 0; i < count; i++) s += `<circle cx="${n(r() * W)}" cy="${n(r() * y1)}" r="${n(0.6 + r() * 1.6)}" fill="${color}" opacity="${n(0.3 + r() * 0.7)}"/>`;
    return s;
  }

  // 능선 실루엣
  function ridge(seed, y, amp, color, steps = 14) {
    const r = rng(seed);
    let d = `M0,${H} L0,${y}`;
    for (let i = 1; i <= steps; i++) d += ` L${n((W * i) / steps)},${n(y - r() * amp)}`;
    return `<path d="${d} L${W},${H} Z" fill="${color}"/>`;
  }

  function pines(seed, y, count, color, size = [60, 140]) {
    const r = rng(seed);
    let p = "";
    for (let i = 0; i < count; i++) {
      const x = (i / count) * W + r() * (W / count);
      const h = size[0] + r() * (size[1] - size[0]);
      p += `<polygon points="${n(x)},${n(y - h)} ${n(x - h * 0.28)},${y} ${n(x + h * 0.28)},${y}" fill="${color}"/>`;
    }
    return p;
  }

  function skyline(seed, base, color, lit, { minH = 120, maxH = 380, litRate = 0.25 } = {}) {
    const r = rng(seed);
    let s = "";
    let x = -20;
    while (x < W) {
      const w = 50 + r() * 90;
      const h = minH + r() * (maxH - minH);
      s += `<rect x="${n(x)}" y="${n(base - h)}" width="${n(w)}" height="${n(h + 4)}" fill="${color}"/>`;
      if (lit) {
        for (let wy = base - h + 14; wy < base - 12; wy += 22)
          for (let wx = x + 8; wx < x + w - 10; wx += 16)
            if (r() < litRate) s += `<rect x="${n(wx)}" y="${n(wy)}" width="7" height="10" fill="${lit}" opacity="${n(0.5 + r() * 0.5)}"/>`;
      }
      x += w + 4 + r() * 10;
    }
    return s;
  }

  // 책장: 칸마다 책등 색이 다르다
  function shelf(seed, x, y, w, h, wood, palette) {
    const r = rng(seed);
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${wood}"/>`;
    const rowH = 110;
    for (let ry = y + 16; ry + rowH <= y + h; ry += rowH + 14) {
      let bx = x + 14;
      while (bx < x + w - 24) {
        const bw = 12 + r() * 16;
        const bh = rowH * (0.7 + r() * 0.28);
        s += `<rect x="${n(bx)}" y="${n(ry + rowH - bh)}" width="${n(bw)}" height="${n(bh)}" fill="${palette[Math.floor(r() * palette.length)]}" opacity="${n(0.55 + r() * 0.4)}"/>`;
        bx += bw + 2;
      }
      s += `<rect x="${x}" y="${ry + rowH}" width="${w}" height="14" fill="${wood}" opacity=".9"/>`;
    }
    return s;
  }

  // 벽돌 무늬 (fill 값을 돌려준다)
  function bricks(color, line) {
    const id = uid("p");
    def(`<pattern id="${id}" width="120" height="60" patternUnits="userSpaceOnUse"><rect width="120" height="60" fill="${color}"/><path d="M0,30 H120 M0,60 H120 M60,0 V30 M0,30 V60 M120,30 V60" stroke="${line}" stroke-width="4"/></pattern>`);
    return `url(#${id})`;
  }

  function torch(x, y) {
    return `${glow(x, y - 30, 220, "#ff9a3c", 0.55, "zsd-sc-flicker")}<rect x="${x - 6}" y="${y}" width="12" height="70" fill="#2a1a10"/><path d="M${x - 16},${y} h32 l-6,14 h-20 z" fill="#3a2614"/>${glow(x, y - 34, 40, "#ffe2a0", 0.9, "zsd-sc-flicker b")}<path class="zsd-sc-flicker" d="M${x},${y - 60} q14,30 0,58 q-14,-28 0,-58" fill="#ffb347" opacity=".9"/>`;
  }

  function lantern(x, y, len, color) {
    return `<g class="zsd-sc-sway"><line x1="${x}" y1="${y}" x2="${x}" y2="${y + len}" stroke="#1a120a" stroke-width="3"/><rect x="${x - 14}" y="${y + len}" width="28" height="38" rx="5" fill="${color}" opacity=".9"/><rect x="${x - 17}" y="${y + len - 4}" width="34" height="7" fill="#1a120a"/></g>${glow(x, y + len + 20, 170, color, 0.45, "zsd-sc-flicker")}`;
  }

  function pendant(x, y, len, color) {
    return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + len}" stroke="#14100c" stroke-width="3"/>${beam(x - 40, y + len + 18, 80, 520, 0, color, 0.16, "")}<path d="M${x - 46},${y + len + 20} Q${x},${y + len - 26} ${x + 46},${y + len + 20} Z" fill="#1d1712"/>${glow(x, y + len + 12, 120, color, 0.5)}`;
  }

  function candle(x, y, h) {
    return `${glow(x, y - h - 10, 150, "#ffb14a", 0.5, "zsd-sc-flicker")}<rect x="${x - 9}" y="${y - h}" width="18" height="${h}" rx="3" fill="#e9dcc0" opacity=".85"/><path class="zsd-sc-flicker b" d="M${x},${y - h - 26} q9,14 0,24 q-9,-10 0,-24" fill="#ffd27a"/>`;
  }

  // 아래로 갈수록 짙어지는 안개 띠
  function fogBank(y, h, color, opacity) {
    const id = uid("f");
    def(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0"/><stop offset="1" stop-color="${color}" stop-opacity="${opacity}"/></linearGradient>`);
    return `<rect class="zsd-sc-breathe" y="${y}" width="${W}" height="${h}" fill="url(#${id})"/>`;
  }

  const compose = (parts) => parts.join("");
  // 좌우에 하나씩 (채팅창을 피해 양옆에)
  const sides = (fn) => [fn(0), fn(1)];
  const sideX = (side, fromEdge, w = 0) => (side === 0 ? fromEdge : W - fromEdge - w);

  // ── 장면 ────────────────────────────────────────────────────────────
  const SCENES = {
    classroom: () =>
      compose([
        ...sides((s) =>
          windowPane(sideX(s, 70, 330), 150, 330, 430, ["#9cc8ea", "#e8f1d8"], "#3b342a", {
            inner: clouds(11 + s, 180, 300, "#fff", 0.7, "zsd-sc-drift b"),
          })
        ),
        ...sides((s) => beam(sideX(s, 110, 250), 580, 250, 420, s ? 14 : -14, "#fff4c8", 0.22)),
        `<rect x="0" y="770" width="${W}" height="230" fill="#2a2219" opacity=".7"/>`,
        ...[0, 1, 2, 3].map((i) => {
          const x = i < 2 ? 40 + i * 170 : W - 210 - (i - 2) * 170;
          return `<g fill="#1a150f" opacity=".85"><rect x="${x}" y="800" width="150" height="16"/><rect x="${x + 10}" y="816" width="10" height="90"/><rect x="${x + 130}" y="816" width="10" height="90"/></g>`;
        }),
      ]),

    cafeteria: () =>
      compose([
        ...sides((s) => windowPane(sideX(s, 40, 380), 120, 380, 340, ["#bcd9ee", "#f3e7cf"], "#4a3a28", { cols: 3, rows: 1 })),
        ...[180, 400, W - 400, W - 180].map((x, i) => pendant(x, 0, 90 + (i % 2) * 40, "#ffd08a")),
        `<rect x="0" y="760" width="${W}" height="240" fill="#2c2015" opacity=".75"/>`,
        ...sides((s) => `<g fill="#1c140c" opacity=".9"><rect x="${sideX(s, 30, 430)}" y="790" width="430" height="20"/><rect x="${sideX(s, 60, 14)}" y="810" width="14" height="110"/><rect x="${sideX(s, 400, 14)}" y="810" width="14" height="110"/></g>`),
      ]),

    home_room: () =>
      compose([
        windowPane(120, 170, 300, 380, ["#9fc3df", "#f2e2c4"], "#4a3a2e", { inner: clouds(31, 200, 320, "#fff", 0.6) }),
        `<g class="zsd-sc-sway"><path d="M90,150 h90 v440 q-40,10 -90,0 z" fill="#7a4a3a" opacity=".75"/></g><g class="zsd-sc-sway"><path d="M360,150 h90 v440 q-40,10 -90,0 z" fill="#7a4a3a" opacity=".75"/></g>`,
        `<rect x="70" y="140" width="400" height="14" rx="4" fill="#2a1d14"/>`,
        beam(160, 550, 220, 420, -10, "#fff0c8", 0.18),
        `<g fill="#241913" opacity=".95"><rect x="${W - 520}" y="720" width="420" height="120" rx="30"/><rect x="${W - 540}" y="680" width="70" height="170" rx="26"/><rect x="${W - 150}" y="680" width="70" height="170" rx="26"/></g>`,
        `<g opacity=".9"><rect x="${W - 650}" y="760" width="60" height="80" rx="6" fill="#3a2a1e"/><path d="M${W - 620},760 q-50,-90 -10,-160 q10,70 10,160 q10,-110 50,-150 q-20,90 -50,150" fill="#2f4a2a"/></g>`,
        `<rect x="0" y="850" width="${W}" height="150" fill="#1c140f" opacity=".8"/>`,
      ]),

    night_room: () => {
      const lamp = glow(W - 330, 600, 360, "#ffb45a", 0.5, "zsd-sc-breathe");
      return compose([
        windowPane(110, 150, 320, 400, ["#0d1630", "#24304e"], "#141010", {
          inner: stars(41, 40, 560) + `<circle cx="330" cy="250" r="44" fill="#f3efd8"/><circle cx="348" cy="240" r="40" fill="#18223e"/>` + skyline(42, 560, "#0a0f1c", "#ffd88a", { minH: 40, maxH: 180, litRate: 0.12 }),
        }),
        beam(150, 550, 230, 420, -12, "#a9c4ff", 0.1),
        lamp,
        `<g fill="#0b0806"><path d="M${W - 380},600 h100 l-20,-90 h-60 z" fill="#3a2a18"/><rect x="${W - 336}" y="600" width="12" height="160"/><rect x="${W - 460}" y="760" width="360" height="24"/></g>`,
        `<path d="M${W - 900},880 q260,-90 600,-40 v160 h-600 z" fill="#0c0908" opacity=".85"/>`,
        `<rect x="0" y="880" width="${W}" height="120" fill="#070504" opacity=".8"/>`,
      ]);
    },

    office: () =>
      compose([
        ...sides((s) =>
          windowPane(sideX(s, 50, 380), 110, 380, 520, ["#6f8aa6", "#c6d3de"], "#20262e", {
            cols: 2,
            rows: 1,
            inner: skyline(51 + s, 640, "#3d4c5e", "#e6eef8", { minH: 120, maxH: 420, litRate: 0.08 }) + Array.from({ length: 18 }, (_, i) => `<rect x="0" y="${110 + i * 29}" width="${W}" height="9" fill="#d8dee6" opacity=".35"/>`).join(""),
          })
        ),
        ...[260, 620, W - 620, W - 260].map((x) => `<rect x="${x - 110}" y="30" width="220" height="12" rx="4" fill="#eaf2ff" opacity=".7"/>` + glow(x, 40, 200, "#dfe9ff", 0.25)),
        `<rect x="0" y="790" width="${W}" height="210" fill="#141920" opacity=".75"/>`,
      ]),

    library: () => {
      const lamp = glow(W / 2, 140, 520, "#ffcf87", 0.28, "zsd-sc-breathe");
      const pal = ["#6b2b22", "#2f4a3a", "#3a3460", "#7a5a2a", "#4a2a3a", "#2a3a4a"];
      return compose([
        lamp,
        shelf(61, 20, 90, 420, 820, "#2a1c12", pal),
        shelf(62, W - 440, 90, 420, 820, "#2a1c12", pal),
        `<rect x="0" y="900" width="${W}" height="100" fill="#160f0a" opacity=".85"/>`,
      ]);
    },

    hospital: () =>
      compose([
        ...sides((s) =>
          windowPane(sideX(s, 80, 330), 160, 330, 420, ["#cfe0ea", "#eef4f6"], "#8a9aa4", {
            cols: 1,
            rows: 1,
            inner: Array.from({ length: 16 }, (_, i) => `<rect x="0" y="${160 + i * 27}" width="${W}" height="12" fill="#f4f8fa" opacity=".55"/>`).join(""),
          })
        ),
        ...[300, W - 300].map((x) => glow(x, 30, 260, "#e8f4ff", 0.3)),
        `<g opacity=".55"><g fill="none" stroke="#7fe0a8" stroke-width="3" class="zsd-sc-breathe"><path d="M${W - 420},760 h70 l20,-50 l24,100 l22,-80 l14,30 h120"/></g></g>`,
        `<rect x="${W - 440}" y="690" width="300" height="150" rx="10" fill="none" stroke="#9aaab4" stroke-width="6" opacity=".5"/>`,
        `<rect x="0" y="860" width="${W}" height="140" fill="#2a3236" opacity=".6"/>`,
      ]),

    castle_hall: () => {
      const parts = [];
      for (const s of [0, 1])
        for (let i = 0; i < 2; i++) {
          const x = sideX(s, 60 + i * 260, 160);
          parts.push(windowPane(x, 120, 160, 460, ["#b9a4d8", "#f0dcc0"], "#2a2230", { cols: 2, rows: 3, arch: true }));
          parts.push(beam(x + 20, 580, 120, 380, s ? 10 : -10, "#f6e2c0", 0.16));
        }
      for (const x of [20, 280, 540, W - 560, W - 300, W - 40])
        parts.push(`<g fill="#1c1622" opacity=".95"><rect x="${x - 26}" y="60" width="52" height="860"/><rect x="${x - 40}" y="40" width="80" height="30"/><rect x="${x - 40}" y="900" width="80" height="30"/></g>`);
      parts.push(`<path d="M${W / 2 - 160},1000 L${W / 2 - 40},640 h80 L${W / 2 + 160},1000 Z" fill="#6a1a22" opacity=".55"/>`);
      parts.push(`<rect x="0" y="930" width="${W}" height="70" fill="#120e16"/>`);
      return compose(parts);
    },

    tavern_inn: () =>
      compose([
        `<g fill="#1e1209">${[0, 1, 2].map((i) => `<rect x="0" y="${40 + i * 90}" width="${W}" height="26"/>`).join("")}<rect x="120" y="0" width="34" height="1000"/><rect x="${W - 154}" y="0" width="34" height="1000"/></g>`,
        ...[260, 520, W - 520, W - 260].map((x, i) => lantern(x, 66, 90 + (i % 2) * 50, "#ffb347")),
        ...sides((s) => {
          const x = sideX(s, 40, 300);
          return `<g fill="#2a180c" opacity=".95"><ellipse cx="${x + 70}" cy="850" rx="70" ry="90"/><ellipse cx="${x + 220}" cy="860" rx="66" ry="84"/><rect x="${x}" y="760" width="300" height="8" fill="#140b05"/></g>`;
        }),
        `<rect x="0" y="930" width="${W}" height="70" fill="#120a04"/>`,
      ]),

    dungeon: () => {
      const b = bricks("#1c1c20", "#0c0c0e");
      return compose([
        `<rect width="${W}" height="${H}" fill="${b}" opacity=".75"/>`,
        `<path d="M${W / 2 - 320},1000 V420 A320,320 0 0 1 ${W / 2 + 320},420 V1000 Z" fill="#050506" opacity=".9"/>`,
        torch(240, 420),
        torch(W - 240, 420),
        ...sides((s) => `<g stroke="#2a2a30" stroke-width="10">${[0, 1, 2, 3].map((i) => `<line x1="${sideX(s, 40 + i * 50)}" y1="640" x2="${sideX(s, 40 + i * 50)}" y2="1000"/>`).join("")}<line x1="${sideX(s, 20, 200)}" y1="650" x2="${sideX(s, 20, 200) + 200}" y2="650"/></g>`),
      ]);
    },

    day_clear: () => {
      const sun = glow(W - 280, 180, 260, "#fff3c0", 0.8);
      return compose([sun, `<circle cx="${W - 280}" cy="180" r="60" fill="#fff7da"/>`, clouds(71, 120, 360, "#fff", 0.75), ridge(72, 700, 160, "#6f9a7a"), ridge(73, 800, 90, "#4f7a5a"), pines(74, 830, 26, "#3a5e44", [50, 120])]);
    },

    sunset: () => {
      const sun = glow(W / 2, 640, 520, "#ff9a5a", 0.6);
      return compose([
        sun,
        `<circle cx="${W / 2}" cy="640" r="110" fill="#ffcf7a" opacity=".95"/>`,
        clouds(81, 300, 480, "#ffb38a", 0.35, "zsd-sc-drift b"),
        ridge(82, 640, 160, "#4a2a3a"),
        ridge(83, 740, 110, "#2c1826"),
        `<g fill="none" stroke="#1a0d14" stroke-width="3" class="zsd-sc-wave"><path d="M300,300 q10,-10 20,0 q10,-10 20,0"/><path d="M360,260 q8,-8 16,0 q8,-8 16,0"/><path d="M${W - 380},330 q10,-10 20,0 q10,-10 20,0"/></g>`,
      ]);
    },

    night_stars: () => {
      const moon = glow(260, 180, 240, "#dfe6ff", 0.35);
      return compose([stars(91, 220, 620), moon, `<circle cx="260" cy="180" r="54" fill="#eef0ff"/>`, ridge(92, 760, 200, "#0d1428"), skyline(93, 900, "#070b16", "#ffd88a", { minH: 40, maxH: 200, litRate: 0.15 })]);
    },

    rain: () =>
      compose([
        clouds(101, 40, 260, "#2a3240", 0.8, "zsd-sc-drift b"),
        skyline(102, 860, "#141a22", "#d8c88a", { minH: 160, maxH: 520, litRate: 0.12 }),
        ...[200, W - 200].map((x) => glow(x, 640, 200, "#ffd9a0", 0.35, "zsd-sc-breathe") + `<rect x="${x - 4}" y="640" width="8" height="300" fill="#0c0f14"/><rect x="${x - 26}" y="630" width="52" height="14" rx="4" fill="#0c0f14"/>`),
        `<rect x="0" y="930" width="${W}" height="70" fill="#0c1016"/><rect x="0" y="930" width="${W}" height="6" fill="#ffd9a0" opacity=".12"/>`,
      ]),

    storm: () =>
      compose([
        clouds(111, 0, 300, "#1a1f2a", 0.95),
        clouds(112, 60, 340, "#262c3a", 0.8, "zsd-sc-drift b"),
        ridge(113, 820, 180, "#0a0d14"),
        `<path class="zsd-sc-bolt" d="M${W - 360},120 l-40,140 h40 l-60,180 l110,-210 h-44 l50,-110 z" fill="#e8f0ff"/>`,
      ]),

    snow: () => compose([clouds(121, 60, 260, "#e6ecf4", 0.35), ridge(122, 700, 200, "#c9d4e2"), ridge(123, 820, 110, "#e8eef6"), pines(124, 850, 22, "#4a5a6a", [70, 150]), pines(125, 860, 22, "#f2f6fa", [20, 50])]),

    fog: () => compose([ridge(131, 680, 200, "#3a4048"), pines(132, 760, 30, "#2a3038", [80, 180]), fogBank(520, 480, "#aab2bc", 0.4), pines(133, 900, 18, "#1c2026", [140, 260])]),

    sakura: () => {
      const branch = (s) => {
        const x = s ? W : 0;
        const d = s ? -1 : 1;
        const r = rng(141 + s);
        let blossoms = "";
        for (let i = 0; i < 60; i++) blossoms += `<circle cx="${n(x + d * (40 + r() * 420))}" cy="${n(60 + r() * 360)}" r="${n(14 + r() * 26)}" fill="${["#ffc6d9", "#ffb0c8", "#ffe0ea"][i % 3]}" opacity="${n(0.5 + r() * 0.4)}"/>`;
        return `<g class="zsd-sc-sway"><path d="M${x},40 q${d * 200},80 ${d * 460},140 M${x},260 q${d * 160},-20 ${d * 340},60" stroke="#4a2a2a" stroke-width="16" fill="none"/>${blossoms}</g>`;
      };
      return compose([branch(0), branch(1), ridge(142, 860, 60, "#3e5a3c", 10)]);
    },

    autumn_leaves: () => compose([ridge(151, 760, 140, "#7a4a2a"), pines(152, 820, 20, "#5a2a14", [80, 170]), ridge(153, 880, 60, "#3a1e10")]),

    embers: () => {
      const fire = glow(W / 2, 1000, 700, "#ff5a1a", 0.45, "zsd-sc-flicker");
      return compose([fire, ridge(161, 820, 220, "#160806"), `<g fill="#0c0403">${[220, 480, W - 480, W - 220].map((x) => `<path d="M${x - 60},1000 v-200 l30,-60 l20,40 l10,-90 l40,120 v190 z"/>`).join("")}</g>`]);
    },

    fireflies: () => compose([ridge(171, 780, 120, "#0c1810"), pines(172, 820, 28, "#08120a", [100, 220]), `<g fill="#0a140c">${Array.from({ length: 70 }, (_, i) => `<path d="M${i * 24},1000 q6,-60 ${i % 2 ? 14 : -10},-${80 + (i % 5) * 16}" stroke="#0a140c" stroke-width="5"/>`).join("")}</g>`]),

    magic_sparkle: () =>
      compose([
        ...sides((s) => {
          const cx = sideX(s, 230);
          const g = glow(cx, 500, 260, "#a98bff", 0.25, "zsd-sc-breathe");
          return `${g}<g class="zsd-sc-spin${s ? " r" : ""}" fill="none" stroke="#c9b6ff" opacity=".45"><circle cx="${cx}" cy="500" r="180" stroke-width="3"/><circle cx="${cx}" cy="500" r="150" stroke-width="1.5"/><polygon points="${[0, 1, 2, 3, 4, 5].map((k) => `${n(cx + 150 * Math.cos((k * Math.PI) / 3))},${n(500 + 150 * Math.sin((k * Math.PI) / 3))}`).join(" ")}" stroke-width="2"/><polygon points="${[0, 2, 4].map((k) => `${n(cx + 150 * Math.cos((k * Math.PI) / 3))},${n(500 + 150 * Math.sin((k * Math.PI) / 3))}`).join(" ")}" stroke-width="2"/></g>`;
        }),
      ]),

    holy_light: () => compose([...[-30, -15, 0, 15, 30].map((a, i) => beam(W / 2 - 60, -40, 120, 1100, a, "#fff6d8", 0.18 - Math.abs(a) * 0.003, `zsd-sc-breathe${i % 2 ? " b" : ""}`)), glow(W / 2, 0, 600, "#fff3c8", 0.4)]),

    dark_aura: () => compose([glow(W / 2, 500, 800, "#3a0a4a", 0.35, "zsd-sc-breathe"), ridge(181, 860, 260, "#08040c", 20), `<g fill="none" stroke="#2a0a3a" stroke-width="18" opacity=".8">${[160, W - 160].map((x) => `<path class="zsd-sc-sway" d="M${x},1000 q-60,-200 20,-380 q60,-140 -20,-300"/>`).join("")}</g>`]),

    red_alert: () => compose([`<g opacity=".16"><g class="zsd-sc-breathe" fill="#ff2a2a">${[0, 1].map((s) => `<rect x="${sideX(s, 0, 60)}" y="0" width="60" height="${H}"/>`).join("")}</g></g>`, ...[0, 1].map((s) => glow(sideX(s, 0), 500, 500, "#ff1a1a", 0.3, "zsd-sc-flicker"))]),

    underwater: () => compose([...[-20, -8, 6, 18].map((a, i) => beam(W / 2 - 300 + i * 200, -40, 90, 1000, a, "#bff4ff", 0.12, `zsd-sc-breathe${i % 2 ? " b" : ""}`)), `<g fill="#06302c">${Array.from({ length: 16 }, (_, i) => `<path class="zsd-sc-sway" d="M${i < 8 ? 30 + i * 50 : W - 30 - (i - 8) * 50},1000 q-30,-120 0,-${180 + (i % 4) * 60} q30,-60 0,-120" stroke="#0a4a3a" stroke-width="10" fill="none"/>`).join("")}</g>`]),

    candlelight: () => compose([glow(W / 2, 900, 700, "#ff9a3c", 0.25, "zsd-sc-breathe"), candle(220, 860, 120), candle(300, 870, 80), candle(W - 260, 860, 140), candle(W - 180, 870, 70), `<rect x="0" y="870" width="${W}" height="130" fill="#140a04" opacity=".85"/>`]),

    concert_stage: () => {
      // 스포트라이트가 천천히 좌우로 훑고, 아래에는 응원봉을 든 관객
      const spot = (x, color, cls) => `<g class="${cls}" style="transform-origin:${x}px 0px">${beam(x - 70, -20, 140, 1000, 0, color, 0.28, "")}</g>`;
      const r = rng(211);
      let crowd = "";
      for (let i = 0; i < 46; i++) {
        const x = (i / 46) * W + r() * 20;
        const y = 860 + r() * 40;
        crowd += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(20 + r() * 8)}" fill="#07040c"/><rect x="${n(x - 26)}" y="${n(y + 14)}" width="52" height="140" rx="20" fill="#07040c"/>`;
        if (r() < 0.55) crowd += `<line class="zsd-sc-sway" x1="${n(x + 18)}" y1="${n(y - 6)}" x2="${n(x + 30)}" y2="${n(y - 70)}" stroke="${["#ff6ad5", "#7af0ff", "#fff27a"][i % 3]}" stroke-width="7" stroke-linecap="round" opacity=".9"/>`;
      }
      return compose([
        `<rect x="0" y="0" width="${W}" height="70" fill="#0c0614"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${180 + i * 206}" cy="62" r="10" fill="#fff6d0" opacity=".85"/>`).join("")}`,
        spot(260, "#c9a7ff", "zsd-sc-sweep"),
        spot(W - 260, "#7af0ff", "zsd-sc-sweep b"),
        spot(W / 2, "#fff2c0", "zsd-sc-sweep c"),
        `<path d="M0,740 L${W},740 L${W},800 L0,800 Z" fill="#1a0c2a"/><g opacity=".5"><rect x="0" y="736" width="${W}" height="6" fill="#ff6ad5" class="zsd-sc-neon"/></g>`,
        crowd,
      ]);
    },

    campus: () => {
      const r = rng(221);
      const building = (x, w, h) => {
        let win = "";
        for (let wy = 1000 - 260 - h + 40; wy < 700; wy += 56) for (let wx = x + 24; wx < x + w - 40; wx += 60) win += `<rect x="${wx}" y="${wy}" width="34" height="34" fill="#cfe3f2" opacity=".7"/>`;
        return `<rect x="${x}" y="${1000 - 260 - h}" width="${w}" height="${h}" fill="#b9a48a"/><rect x="${x}" y="${1000 - 270 - h}" width="${w}" height="16" fill="#8a7458"/>${win}`;
      };
      let trees = "";
      for (const x of [90, 330, W - 330, W - 90]) trees += `<rect x="${x - 10}" y="640" width="20" height="140" fill="#4a3424"/><circle cx="${x}" cy="610" r="${n(80 + r() * 20)}" fill="#5f8a4a"/><circle cx="${x - 50}" cy="650" r="60" fill="#527c40"/><circle cx="${x + 50}" cy="650" r="60" fill="#6a9654"/>`;
      return compose([
        clouds(222, 80, 260, "#fff", 0.7, "zsd-sc-drift b"),
        building(0, 470, 360),
        building(W - 470, 470, 360),
        `<path d="M${W / 2 - 90},740 L${W / 2 - 90},560 L${W / 2},500 L${W / 2 + 90},560 L${W / 2 + 90},740 Z" fill="#a8916f"/><circle cx="${W / 2}" cy="590" r="26" fill="#f4ead4" stroke="#6a5438" stroke-width="5"/>`,
        `<rect x="0" y="740" width="${W}" height="260" fill="#7a9a6a"/><path d="M${W / 2 - 120},1000 L${W / 2 - 50},740 h100 L${W / 2 + 120},1000 Z" fill="#cdbf9e"/>`,
        trees,
      ]);
    },

    island_beach: () => {
      const sun = glow(W - 300, 170, 260, "#fff6c8", 0.7);
      const palm = (x, d) => {
        const lean = d * 60;
        let leaves = "";
        for (const a of [-70, -35, 0, 35, 70, 110]) leaves += `<path d="M${x + lean},420 q${n(Math.cos(((a - 90) * Math.PI) / 180) * 140)},${n(Math.sin(((a - 90) * Math.PI) / 180) * 140 - 30)} ${n(Math.cos(((a - 90) * Math.PI) / 180) * 220)},${n(Math.sin(((a - 90) * Math.PI) / 180) * 220 + 60)}" stroke="#2f5a2a" stroke-width="26" fill="none" stroke-linecap="round"/>`;
        return `<g class="zsd-sc-sway"><path d="M${x},920 q${d * 20},-260 ${lean},-500" stroke="#6a4a2a" stroke-width="26" fill="none"/>${leaves}</g>`;
      };
      return compose([
        sun,
        `<circle cx="${W - 300}" cy="170" r="56" fill="#fff8e0"/>`,
        clouds(231, 100, 280, "#fff", 0.8),
        `<rect x="0" y="560" width="${W}" height="160" fill="#2fa6c8" opacity=".85"/>`,
        `<g class="zsd-sc-wave"><path d="M-40,700 q100,-24 200,0 t200,0 t200,0 t200,0 t200,0 t200,0 t200,0 t200,0 t200,0 V740 H-40 Z" fill="#e9f8fb" opacity=".8"/></g>`,
        `<rect x="0" y="720" width="${W}" height="280" fill="#ead29a"/>`,
        palm(270, 1),
        palm(W - 270, -1),
        `<g fill="none" stroke="#2a3a44" stroke-width="3" class="zsd-sc-wave"><path d="M520,250 q10,-10 20,0 q10,-10 20,0"/><path d="M580,220 q8,-8 16,0 q8,-8 16,0"/></g>`,
      ]);
    },

    back_alley: () => {
      const b = bricks("#241c18", "#140f0c");
      const lamp = glow(W - 300, 300, 300, "#ffb86a", 0.45, "zsd-sc-flicker");
      return compose([
        // 양쪽 벽이 소실점으로 좁아진다
        `<path d="M0,0 L560,240 L560,820 L0,1000 Z" fill="${b}"/><path d="M${W},0 L${W - 560},240 L${W - 560},820 L${W},1000 Z" fill="${b}"/>`,
        `<path d="M0,0 L560,240 L560,820 L0,1000 Z M${W},0 L${W - 560},240 L${W - 560},820 L${W},1000 Z" fill="#000" opacity=".35"/>`,
        // 비상계단
        `<g stroke="#0c0a08" stroke-width="8" fill="none">${[300, 460, 620].map((y) => `<path d="M60,${y} L360,${y + 60}"/><path d="M60,${y + 40} L360,${y + 100}"/>`).join("")}<line x1="80" y1="290" x2="80" y2="760"/><line x1="340" y1="350" x2="340" y2="760"/></g>`,
        lamp,
        `<g fill="#0c0a08"><rect x="${W - 306}" y="300" width="12" height="520"/><path d="M${W - 340},290 h80 l-14,22 h-52 z"/></g>`,
        `<rect x="${W - 520}" y="560" width="120" height="70" rx="6" fill="none" stroke="#ff3a5a" stroke-width="4" class="zsd-sc-neon"/><text x="${W - 460}" y="606" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="30" fill="#ff3a5a" class="zsd-sc-neon">BAR</text>`,
        `<path d="M0,1000 L560,820 L${W - 560},820 L${W},1000 Z" fill="#0c0a09"/>`,
        `<g opacity=".14"><ellipse cx="${W / 2 + 120}" cy="900" rx="220" ry="26" fill="#ffb86a" class="zsd-sc-flicker b"/></g>`,
        `<g fill="#0a0807"><rect x="${W / 2 - 260}" y="740" width="90" height="110" rx="6"/><rect x="${W / 2 - 280}" y="728" width="130" height="16" rx="4"/></g>`,
      ]);
    },

    neon_city: () =>
      compose([
        skyline(201, 900, "#0a0816", null, { minH: 260, maxH: 700 }),
        ...[
          [180, 360, "#ff3aa8", "OPEN"],
          [W - 330, 300, "#3af0ff", "BAR"],
          [260, 560, "#b06aff", "24H"],
          [W - 260, 520, "#ffe23a", "CAFE"],
        ].map(([x, y, c, t], i) => `<g class="zsd-sc-neon${i % 2 ? " b" : ""}"><rect x="${x - 70}" y="${y - 40}" width="140" height="70" rx="10" fill="none" stroke="${c}" stroke-width="5"/><text x="${x}" y="${y + 8}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="34" fill="${c}">${t}</text></g>` + glow(x, y, 160, c, 0.25)),
        `<rect x="0" y="900" width="${W}" height="100" fill="#06050c"/>`,
      ]),
  };
  // 2차 장소(2026-12-08)는 사진이 본체다. 사진을 못 불러올 때만 쓰는 그림이라 가까운 장면 그림을 빌린다
  const BORROW = {
    bar_pub: "tavern_inn", oriental_village: "autumn_leaves", subway_train: "office", train_station: "campus",
    prison: "dungeon", kitchen: "home_room", mansion: "campus", gym: "concert_stage", park: "day_clear",
    town_street: "day_clear", downtown: "neon_city", pool: "underwater",
  };
  for (const [id, from] of Object.entries(BORROW)) SCENES[id] = SCENES[from];

  function render(id) {
    const fn = SCENES[id];
    if (!fn) return "";
    gid = 0;
    defsBuf = [];
    const body = fn();
    return `<svg class="zsd-scenery" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>${defsBuf.join("")}</defs>${body}</svg>`;
  }

  ZSD.scenery = { css: CSS, render, ids: Object.keys(SCENES) };
})(globalThis);
