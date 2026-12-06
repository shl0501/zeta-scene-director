// 보기 방식 (실험): 채팅창 대신 대사를 여러 가지 연출로 보여 준다. 왼쪽 위 버튼으로 고른다.
//
//   💬 제타 오리지널  제타 화면 그대로
//   📖 만화  화자 얼굴이 튀어나오며 만화 말풍선 컷. 오래된 컷은 위로 밀려난다
//   🎴 노벨  비주얼 노벨: 등장인물이 무대에 서 있고, 아래 대사창 하나에 이름표 + 대사
//
// (🎬 자막·🎭 무대 시안도 만들어 봤지만 뺐다: 자막은 방향이 안 맞았고, 무대는 제타에 작은 정사각 프로필밖에 없어
//  동그란 얼굴이 줄지어 서는 모양 이상이 안 나왔다. docs/devlog.md)
//
// 맞춰 내보내기: 만화·노벨은 문장을 도착한 뒤 몇 초 늦게 보여 준다. 그래서 효과음·화면 액션·BGM·배경 전환은
//   바로 내지 않고 at(문장 번호) 로 맡겨 두었다가, 그 문장이 화면에 찍히는 순간(묶인 컷이면 타자가 그 문장에 닿는 순간) 낸다.
// 움직임: 효과음(타격·노크·심장…)과 대사의 감정(외침·떨림·웃음·울음)에 맞춰 얼굴·말풍선·화면이 퍽·덜덜·통통 움직인다.
//
// 속도: AI 답은 문장이 한꺼번에 쏟아진다. 문장마다 컷을 넘기면 정신없으므로
//   같은 사람의 이어진 문장은 한 컷으로 묶고(120자까지), 읽는 속도(초당 ~16자)만큼 (밀려 있으면 더 빨리) 보여 준다. 화면을 누르면 넘긴다.
//
// 공통: 대사 / 행동 묘사(*…*) / 나레이션을 구분해 다르게 보이고, 효과음은 큰 의성어 글자("쾅!")로 띄운다.
// 채팅 iframe 은 그대로 두고, 그 위를 장면 배경과 이 층으로 덮는다. 입력창 자리만 구멍을 뚫어 둔다.
// 화자 정보(이름·프로필·기울임)는 frame-observer 가 생김새로 추정해 보낸다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  const VIEWS = [
    ["chat", "💬", "제타 오리지널"],
    ["vn", "🎴", "노벨"],
    ["comic", "📖", "만화"],
  ];
  // 넘김 속도. 0 = 자동으로 안 넘기고 누를 때만. 글자 타자·컷 유지 시간이 함께 바뀌고,
  // 효과음은 타자 속도로 계산한 시점에 나므로 속도가 바뀌어도 그 문장에 맞춰 난다.
  const SPEEDS = [0, 0.6, 0.8, 1, 1.3, 1.7, 2.2];
  const speedLabel = (x) => (x === 0 ? "누를 때만" : `${x}×`);

  const CSS = `
    html.zsd-views #zsd-stage { z-index: 2147482980; }
    html.zsd-views #zsd-memory { z-index: 2147482982; }
    #zsd-views { position: fixed; inset: 0; z-index: 2147482990; pointer-events: none; display: none; --floor: 90px;
      font-family: "Pretendard", -apple-system, "Apple SD Gothic Neo", sans-serif; }
    html.zsd-views #zsd-views { display: block; }
    #zsd-views > div { position: absolute; inset: 0; display: none; }
    #zsd-views > .shade { display: block; background: radial-gradient(ellipse at 50% 60%, transparent 30%, rgba(0,0,0,.35) 100%); }
    html.zsd-view-comic #zsd-views > .v-comic, html.zsd-view-vn #zsd-views > .v-vn { display: block; }
    /* 화면을 누르면 다음 컷. 입력창 자리는 clip-path 구멍이라 클릭이 제타로 그대로 간다 */
    html.zsd-views #zsd-views { pointer-events: auto; cursor: pointer; }

    #zsd-views-pick { position: fixed; left: 14px; top: 14px; z-index: 2147482991; display: flex; gap: 2px; padding: 3px;
      background: rgba(18,18,26,.82); border: 1px solid rgba(255,255,255,.16); border-radius: 999px; backdrop-filter: blur(6px);
      font: 600 12px/1 -apple-system, "Pretendard", sans-serif; }
    #zsd-views-pick button { all: unset; cursor: pointer; color: #ddd; padding: 6px 10px; border-radius: 999px; white-space: nowrap; }
    #zsd-views-pick button:hover { background: rgba(255,255,255,.1); }
    #zsd-views-pick button.on { background: #ffe14d; color: #111; font-weight: 800; }
    #zsd-views-pick button.demo { margin-left: 4px; background: #6d3df5; color: #fff; font-weight: 800; }
    #zsd-views-pick button.demo:hover { background: #7f55ff; }
    /* 원래 제타를 보는 동안엔 버튼 하나만 남긴다 */
    #zsd-views-pick .spd { display: none; align-items: center; gap: 0; margin-left: 4px; padding-left: 4px; border-left: 1px solid rgba(255,255,255,.18); }
    html.zsd-view-comic #zsd-views-pick .spd, html.zsd-view-vn #zsd-views-pick .spd { display: flex; }
    #zsd-views-pick .spd button { padding: 6px 8px; font-size: 13px; }
    #zsd-views-pick .spd b { color: #ffe14d; width: 62px; text-align: center; font-weight: 800; white-space: nowrap; }
    /* 누를 때만 넘기기: 기다리는 컷이 있다고 알린다 */
    #zsd-views .wait { display: block; position: absolute; inset: auto 22px calc(var(--floor, 20px) + 6px) auto; z-index: 6;
      padding: 6px 12px; border-radius: 999px; background: rgba(18,18,26,.85); color: #ffe14d; font: 700 12px/1 -apple-system, sans-serif;
      opacity: 0; transition: opacity .2s; }
    #zsd-views .empty { display: block; position: absolute; left: 50%; bottom: calc(var(--floor, 20px) + 40px); translate: -50% 0; z-index: 6;
      padding: 10px 18px; border-radius: 999px; background: rgba(18,18,26,.8); color: #ddd; font: 600 14px/1 -apple-system, "Pretendard", sans-serif;
      opacity: 0; transition: opacity .3s; pointer-events: none; }
    #zsd-views .empty.on { opacity: 1; }
    #zsd-views .wait.on { opacity: 1; animation: zsd-blink 1.2s steps(1) infinite; }

    /* ── 공통: 의성어 ── */
    #zsd-views .onoma { position: absolute; font-weight: 900; font-size: 84px; color: #ffe14d; letter-spacing: -.02em; z-index: 5;
      -webkit-text-stroke: 6px #111; paint-order: stroke fill; text-shadow: 6px 6px 0 rgba(0,0,0,.5);
      animation: zsd-onoma 1.4s cubic-bezier(.2,1.8,.4,1) both; white-space: nowrap; }
    @keyframes zsd-onoma { 0% { opacity: 0; transform: scale(.2) rotate(var(--r)); } 18% { opacity: 1; transform: scale(1.15) rotate(var(--r)); }
      30% { transform: scale(1) rotate(var(--r)); } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(1.08) rotate(var(--r)); } }
    @keyframes zsd-pop { from { opacity: 0; transform: scale(.55) translateY(30px); } to { opacity: 1; transform: none; } }
    @keyframes zsd-drop { from { opacity: 0; transform: translateY(-24px) rotate(-2deg); } to { opacity: 1; transform: none; } }
    @keyframes zsd-fade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes zsd-blink { 50% { opacity: 0; } }

    /* ── 지난 장면 (위로 스크롤) ── */
    #zsd-views .hint-up { display: block; position: absolute; left: 50%; top: 12px; translate: -50% 0; z-index: 6; padding: 6px 12px;
      border-radius: 999px; background: rgba(18,18,26,.72); color: #ddd; font: 600 12px/1 -apple-system, sans-serif;
      opacity: 0; transition: opacity .4s; pointer-events: none; }
    #zsd-views .hint-up.on { opacity: .9; }
    #zsd-views .hint-up.dim { opacity: .4; }
    #zsd-views .log { display: none; position: absolute; left: 50%; translate: -50% 0; top: 56px; bottom: calc(var(--floor, 20px) + 8px);
      width: min(760px, 92vw); z-index: 30; overflow-y: auto; overscroll-behavior: contain; cursor: auto;
      padding: 0 18px 18px; border-radius: 16px; background: rgba(10,10,16,.9); border: 1px solid rgba(255,255,255,.12);
      box-shadow: 0 20px 60px rgba(0,0,0,.5); color: #eee; font: 15px/1.6 -apple-system, "Pretendard", sans-serif;
      animation: zsd-log-in .25s ease-out backwards; }
    #zsd-views .log.on { display: block; }
    /* 지난 장면을 보는 동안 지금 컷은 뒤로 흐리게 (겹쳐 읽히지 않게) */
    #zsd-views.logging .v-comic, #zsd-views.logging .v-vn, #zsd-views.logging .onoma { opacity: .1; transition: opacity .2s; }
    @keyframes zsd-log-in { from { opacity: 0; translate: -50% -14px; } }
    #zsd-views .log .head { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; z-index: 1;
      margin: 0 -18px 6px; padding: 12px 18px; background: rgba(10,10,16,.96); border-bottom: 1px solid rgba(255,255,255,.08);
      font-size: 12px; color: #aaa; }
    #zsd-views .log .head b { color: #ffe14d; font-size: 13px; }
    #zsd-views .log .close { all: unset; cursor: pointer; padding: 4px 10px; border-radius: 999px; background: rgba(255,255,255,.1); color: #eee; }
    #zsd-views .log .le { display: flex; gap: 10px; margin: 10px 0; align-items: flex-start; }
    #zsd-views .log .le.me { flex-direction: row-reverse; text-align: right; }
    #zsd-views .log .av { flex: none; width: 36px; height: 36px; border-radius: 50%; background: #333 center/cover; color: #fff;
      display: grid; place-items: center; font-weight: 800; font-size: 14px; }
    #zsd-views .log .who { font-size: 12px; font-weight: 800; color: hsl(var(--h, 40) 80% 70%); }
    #zsd-views .log .act .tx { font-style: italic; color: #b9b9c6; }
    #zsd-views .log .le.narr { display: block; margin: 14px 24px; text-align: center; font-style: italic; color: #b9b9c6; }
    #zsd-views .log .le.now { outline: 1px solid rgba(255,225,77,.5); outline-offset: 4px; border-radius: 6px; }
    #zsd-views .log .tail { text-align: center; font-size: 12px; color: #888; margin-top: 14px; }

    /* ── 📖 만화 ── */
    .v-comic .beats { position: absolute; left: 0; right: 0; top: 70px; bottom: var(--floor); display: flex; flex-direction: column;
      justify-content: flex-end; gap: 14px; padding: 0 4vw; box-sizing: border-box; }
    .v-comic .beat { display: flex; align-items: flex-end; gap: 14px; transform-origin: bottom left;
      animation: zsd-pop .34s cubic-bezier(.2,1.6,.4,1) backwards; transition: opacity .5s, transform .5s, filter .5s; }
    .v-comic .beat.right { flex-direction: row-reverse; transform-origin: bottom right; }
    .v-comic .old { opacity: .5; filter: saturate(.6); transform: scale(.9); }
    .v-comic .gone { opacity: 0 !important; transform: translateY(-30px) scale(.85) !important; }
    .v-comic .face { flex: none; width: 128px; height: 128px; border-radius: 18px; background: #556 center/cover; color: #fff;
      display: grid; place-items: center; font-weight: 800; font-size: 40px;
      border: 4px solid #fff; outline: 3px solid #111; box-shadow: 6px 6px 0 rgba(0,0,0,.55); transform: rotate(-3deg); }
    .v-comic .right .face { transform: rotate(3deg); }
    /* 같은 사람이 이어 말하면 얼굴을 작게. 숨기면 첫 컷이 밀려난 뒤 누가 말하는지 모른다 */
    .v-comic .face.small { width: 60px; height: 60px; font-size: 22px; border-width: 3px; border-radius: 12px; box-shadow: 3px 3px 0 rgba(0,0,0,.5); }
    .v-comic .col { display: flex; flex-direction: column; gap: 6px; max-width: min(560px, 52vw); }
    .v-comic .right .col { align-items: flex-end; }
    .v-comic .name { align-self: flex-start; background: #111; color: #fff; font-weight: 800; font-size: 14px;
      padding: 3px 12px; border-radius: 4px; transform: skew(-8deg); }
    .v-comic .right .name { align-self: flex-end; }
    .v-comic .bubble { position: relative; background: #fff; color: #111; border: 3px solid #111; border-radius: 26px;
      padding: 14px 20px; font-size: 19px; line-height: 1.5; font-weight: 600; box-shadow: 5px 5px 0 rgba(0,0,0,.45); word-break: keep-all; }
    .v-comic .bubble::after { content: ""; position: absolute; left: -11px; bottom: 18px; width: 18px; height: 18px;
      background: inherit; border-left: 3px solid #111; border-bottom: 3px solid #111; transform: rotate(45deg); }
    .v-comic .right .bubble::after { left: auto; right: -11px; border: 0; border-top: 3px solid #111; border-right: 3px solid #111; }
    .v-comic .bubble.shout { font-size: 24px; font-weight: 900; }
    .v-comic .act { background: rgba(20,20,28,.82); color: #e9e9f1; font-style: italic; font-size: 15px; line-height: 1.5;
      padding: 8px 14px; border-left: 4px solid #fff; border-radius: 4px; word-break: keep-all; }
    .v-comic .narr { align-self: center; max-width: min(640px, 80vw); background: #fff6cf; color: #2a2418; border: 3px solid #111;
      padding: 10px 18px; font-size: 16px; line-height: 1.55; font-style: italic; box-shadow: 5px 5px 0 rgba(0,0,0,.45);
      word-break: keep-all; animation: zsd-drop .4s cubic-bezier(.2,1.4,.4,1) backwards; transition: opacity .5s, transform .5s; }

    /* ── 🎴 노벨 ── */
    .v-vn .cast { position: absolute; left: 0; right: 0; bottom: calc(var(--floor) + 120px); display: flex; justify-content: center;
      align-items: flex-end; gap: 4vw; }
    .v-vn .actor { width: 230px; height: 290px; border-radius: 22px 22px 0 0; background: #445 center 20%/cover; color: #fff;
      display: grid; place-items: center; font-size: 80px; font-weight: 800;
      -webkit-mask-image: linear-gradient(to bottom, #000 70%, transparent); mask-image: linear-gradient(to bottom, #000 70%, transparent);
      filter: brightness(.42) saturate(.7); transform: translateY(16px) scale(.94); transition: filter .4s, transform .4s cubic-bezier(.2,1.4,.4,1);
      animation: zsd-fade .5s backwards; }
    .v-vn .actor.on { filter: none; transform: none; }
    .v-vn .box { position: absolute; left: 50%; bottom: calc(var(--floor) - 4px); transform: translateX(-50%); width: min(900px, 92vw);
      min-height: 112px; box-sizing: border-box; padding: 26px 32px 22px; background: linear-gradient(rgba(14,14,24,.86), rgba(8,8,16,.92));
      border: 2px solid rgba(255,255,255,.28); border-radius: 14px; box-shadow: 0 10px 40px rgba(0,0,0,.5); color: #fff; }
    .v-vn .nm { position: absolute; top: -17px; left: 26px; padding: 5px 18px; border-radius: 8px; font-weight: 800; font-size: 15px;
      color: #fff; background: hsl(var(--h, 260), 55%, 45%); box-shadow: 0 3px 0 rgba(0,0,0,.35); }
    .v-vn .nm:empty { display: none; }
    .v-vn .box:has(.tx:empty) { display: none; } /* 첫 대사 전엔 빈 상자를 띄우지 않는다 */
    .v-vn .tx { font-size: 19px; line-height: 1.7; word-break: keep-all; }
    .v-vn .tx.act { color: #c6c6d6; font-style: italic; }
    .v-vn .tx.narr { color: #e8dfc4; font-style: italic; text-align: center; }
    .v-vn .more { position: absolute; right: 18px; bottom: 10px; font-style: normal; font-size: 12px; opacity: 0; color: #ffe14d; }
    .v-vn .more.on { opacity: 1; animation: zsd-blink 1s steps(1) infinite; }

    /* ── 움직임 ── 개별 transform 속성(translate·scale)을 움직여 기울임(rotate) 같은 기본 모양을 지킨다 */
    #zsd-views > .speed { display: block; inset: -10%; opacity: 0;
      background: repeating-conic-gradient(from 0deg at 50% 45%, transparent 0deg 2.2deg, rgba(255,255,255,.6) 2.4deg 2.8deg, transparent 3deg 5.5deg);
      -webkit-mask-image: radial-gradient(circle at 50% 45%, transparent 24%, #000 62%); mask-image: radial-gradient(circle at 50% 45%, transparent 24%, #000 62%); }
    @keyframes zsd-speed { 0% { opacity: 0; scale: 1.18; } 12% { opacity: .95; } 100% { opacity: 0; scale: 1; } }
    @keyframes zsd-m-hit { 0% { translate: 0 0; scale: 1; } 14% { translate: -20px -8px; scale: 1.1; } 32% { translate: 12px 3px; scale: .97; }
      52% { translate: -6px 0; } 72% { translate: 3px 0; } 100% { translate: 0 0; scale: 1; } }
    @keyframes zsd-m-quake { 0%, 100% { translate: 0 0; } 15% { translate: -14px 6px; } 30% { translate: 12px -8px; } 45% { translate: -9px 4px; }
      60% { translate: 7px -3px; } 80% { translate: -3px 1px; } }
    @keyframes zsd-m-shake { 0%, 100% { translate: 0; } 20% { translate: -9px 0; } 40% { translate: 9px 0; } 60% { translate: -6px 0; } 80% { translate: 4px 0; } }
    @keyframes zsd-m-jolt3 { 0%, 22%, 52%, 82%, 100% { translate: 0 0; } 8% { translate: 0 -9px; } 38% { translate: 0 -9px; } 68% { translate: 0 -9px; } }
    @keyframes zsd-m-pulse { 0%, 100% { scale: 1; } 18% { scale: 1.09; } 36% { scale: .99; } 54% { scale: 1.06; } 72% { scale: 1; } }
    @keyframes zsd-m-buzz { 0%, 100% { translate: 0 0; } 10%, 30%, 50%, 70%, 90% { translate: -3px 1px; } 20%, 40%, 60%, 80% { translate: 3px -1px; } }
    @keyframes zsd-m-tremble { 0%, 100% { translate: 0 0; } 25% { translate: -1.5px 1px; } 50% { translate: 1.5px -1px; } 75% { translate: -1px -1px; } }
    @keyframes zsd-m-hop { 0%, 50%, 100% { translate: 0 0; } 22% { translate: 0 -14px; } 72% { translate: 0 -8px; } }
    @keyframes zsd-m-droop { to { translate: 0 10px; filter: saturate(.55) brightness(.8); } }
    @keyframes zsd-m-pop { 0%, 100% { scale: 1; } 35% { scale: 1.14; } 65% { scale: .97; } }

    @media (prefers-reduced-motion: reduce) { #zsd-views * { animation-duration: .01s !important; transition-duration: .01s !important; } }
  `;

  // 효과음 → 의성어. 없는 것은 글자를 띄우지 않는다
  const ONOMA = {
    knock: "똑똑", door_open: "끼익", door_slam: "쾅!", door_creak: "끼이익…", lock_click: "철컥",
    steps_run: "타다닥", steps_heels: "또각또각", steps_approach: "저벅저벅", steps_armor: "철컥철컥",
    sword_draw: "스릉", sword_clash: "챙!", sword_slash: "촤악!", gunshot: "탕!", gun_reload: "철컥", bow_shot: "슉", shield_block: "깡!",
    magic_cast: "샤라락", fire_spell: "화르륵!", ice_spell: "쩌적", lightning_spell: "콰직!", teleport: "슈웅", summon: "우우웅", barrier: "위잉",
    punch: "퍽!", slap: "짝!", body_fall: "쿵", explosion: "콰앙!!", glass_break: "쨍그랑!", crash: "와장창!", thud: "쿵",
    laugh_shy: "헤헤…", laugh_bright: "까르르", laugh_hearty: "하하하!", laugh_chuckle: "큭큭", laugh_mock: "흥, 크큭", laugh_group_fun: "와하하하!", laugh_group_mock: "낄낄낄", laugh_group_giggle: "킥킥킥…", evil_laugh: "크크큭…", sigh: "하아…", gasp: "헉!", scream: "꺄아악!", sob: "흑흑",
    cheer: "와아아!", applause: "짝짝짝", cough: "콜록", clear_throat: "흠흠", pain_grunt: "윽!", battle_cry: "하앗!",
    heartbeat: "두근", heartbeat_fast: "두근두근", kiss: "쪽", gulp: "꿀꺽", finger_snap: "딱!",
    thunder: "우르릉 쾅!", wind_gust: "휘이잉", crow: "까악", wolf_howl: "아우우—", dog_bark: "멍!", cat_meow: "야옹", dragon_roar: "크아아앙!",
    monster_growl: "그르르…", water_splash: "첨벙!", phone_ring: "따르릉", phone_vibrate: "지잉—", notification: "띠링", church_bell: "댕—", school_bell: "딩동댕동",
    clock_chime: "뎅—", book_close: "탁", cup_clink: "쨍", chair_scrape: "드르륵", keys_jingle: "짤랑", coin: "띵", camera_shutter: "찰칵",
    car_brake: "끼이익!", siren: "삐뽀삐뽀", horse_gallop: "두그닥두그닥",
  };

  const INPUT_H = 70; // 채팅 iframe 아래쪽 입력창 높이
  // 제타 프로필 이미지는 주소의 w= 로 크기를 정한다 (채팅엔 w=32). 크게 보일 곳은 큰 것으로 받는다
  function sized(url, w) {
    try {
      const u = new URL(url);
      if (/^\d+$/.test(u.searchParams.get("w") || "")) u.searchParams.set("w", String(w));
      return u.href;
    } catch {
      return url;
    }
  }
  const bg = (url, w) => `url("${sized(url, w).replace(/"/g, "%22")}")`;

  const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  const SEED = 4; // 보기를 바꿀 때 가져올 최근 문장 수

  class Views {
    constructor({ onPick, onSpeed } = {}) {
      this.onPick = onPick;
      this.onSpeed = onSpeed;
      this.speed = 1;
      this.view = "chat";
      this.queue = [];
      this.seen = [];
      this.busy = false;
      this.seq = 0; // 문장 번호
      this.shownSeq = 0; // 화면에 찍힌 마지막 문장 번호
      this.pending = []; // 그 문장이 찍힐 때 낼 연출 [{ seq, fn, sfx }]
      this.recent = []; // 보기와 상관없이 최근 문장 (보기를 바꿀 때 첫 화면)
      this.reset();
    }

    // 문장 seq 가 화면에 찍힐 때 fn 을 부른다. 채팅 보기거나 이미 지나갔으면 바로.
    // sfx: true 면 그 컷을 끝내 못 보여 줬을 때(보기를 바꿈) 버린다. 장면 전환은 버리지 않는다.
    at(seq, fn, { sfx = false } = {}) {
      if (seq == null || this.view === "chat" || seq <= this.shownSeq) return fn();
      this.pending.push({ seq, fn, sfx });
    }

    // dropSfx: 보기를 바꿔서 밀린 컷을 버릴 때. 밀린 효과음이 한꺼번에 터지지 않게 소리는 버리고
    // 장면(배경·BGM)만 마지막 상태로 맞춘다
    #flush(seq, { dropSfx = false } = {}) {
      this.shownSeq = Math.max(this.shownSeq, seq);
      const due = this.pending.filter((t) => t.seq <= seq && !(dropSfx && t.sfx));
      this.pending = this.pending.filter((t) => t.seq > seq);
      for (const t of due) {
        try {
          t.fn();
        } catch (e) {
          console.warn("[ZSD]", e);
        }
      }
    }

    mount() {
      const style = document.createElement("style");
      style.textContent = CSS;
      document.head.appendChild(style);
      this.el = document.createElement("div");
      this.el.id = "zsd-views";
      this.el.innerHTML = `
        <div class="shade"></div>
        <div class="speed"></div>
        <i class="wait"></i>
        <i class="empty">대화가 오가면 여기에 컷으로 나옵니다</i>
        <i class="hint-up">▲ 위로 스크롤하면 지난 장면</i>
        <div class="log"><div class="head"><span><b>지난 장면</b> · 아래 끝에서 더 내리면 돌아갑니다</span><button class="close">돌아가기 ✕</button></div><div class="list"></div><div class="tail">▼ 지금 장면</div></div>
        <div class="v-comic"><div class="beats"></div></div>
        <div class="v-vn"><div class="cast"></div><div class="box"><div class="nm"></div><div class="tx"></div><i class="more">▼</i></div></div>
`;
      this.$ = (sel) => this.el.querySelector(sel);
      this.el.addEventListener("click", () => this.#skip());
      // 지난 장면: 위로 스크롤(또는 아래로 쓸기)하면 펼치고, 맨 아래에서 더 내리면 접는다
      const log = this.$(".log");
      log.addEventListener("click", (e) => e.stopPropagation()); // 안에서 누르는 건 다음 컷이 아니다
      this.$(".log .close").addEventListener("click", () => this.#closeLog());
      this.el.addEventListener("wheel", (e) => {
        if (!this.logOpen && e.deltaY < -4 && this.history.length) this.#openLog();
      }, { passive: true });
      log.addEventListener("wheel", (e) => {
        const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 2;
        if (e.deltaY > 4 && atEnd && Date.now() - this.logAt > 600) this.#closeLog();
      }, { passive: true });
      let y0 = null;
      this.el.addEventListener("touchstart", (e) => (y0 = e.touches[0].clientY), { passive: true });
      this.el.addEventListener("touchmove", (e) => {
        if (y0 != null && !this.logOpen && e.touches[0].clientY - y0 > 50 && this.history.length) {
          y0 = null;
          this.#openLog();
        }
      }, { passive: true });
      document.body.appendChild(this.el);

      this.pick = document.createElement("div");
      this.pick.id = "zsd-views-pick";
      this.pick.title = "보기 방식 (실험)";
      for (const [id, icon, label] of VIEWS) {
        const b = document.createElement("button");
        b.dataset.view = id;
        b.textContent = `${icon} ${label}`;
        b.addEventListener("click", () => this.onPick?.(id));
        this.pick.appendChild(b);
      }
      // 넘김 속도: − 1× +
      const spd = document.createElement("span");
      spd.className = "spd";
      spd.title = "넘김 속도 (화면을 누르면 바로 다음 컷)";
      const step = (d) => {
        const i = Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(this.speed) + d));
        this.onSpeed ? this.onSpeed(SPEEDS[i]) : this.setSpeed(SPEEDS[i]);
      };
      const minus = this.#el("button", "", "−"), plus = this.#el("button", "", "+");
      minus.title = "느리게";
      plus.title = "빠르게";
      minus.addEventListener("click", () => step(-1));
      plus.addEventListener("click", () => step(1));
      this.speedLabel = this.#el("b", "", speedLabel(this.speed));
      spd.append(minus, this.speedLabel, plus);
      this.pick.appendChild(spd);
      document.body.appendChild(this.pick);
      addEventListener("resize", () => this.#layout());
      setInterval(() => {
        this.#layout(); // 제타가 채팅창 크기를 바꿀 수 있다
        this.#watchTop();
      }, 700);
      this.setView(this.view);
    }

    setSpeed(x) {
      x = Number(x);
      this.speed = SPEEDS.includes(x) ? x : 1;
      if (this.speedLabel) this.speedLabel.textContent = speedLabel(this.speed);
      // 지금 컷부터 새 속도로: 남은 시간을 다시 잡는다
      clearTimeout(this.nextTimer);
      if (this.busy && this.curHold) this.#schedule(this.curHold);
      this.#updateWait();
    }

    #schedule(hold) {
      clearTimeout(this.nextTimer);
      if (this.speed > 0 && !this.logOpen) this.nextTimer = setTimeout(() => this.#next(), hold / this.speed); // 지난 장면을 보는 동안은 멈춘다
    }

    #remember(line) {
      this.history.push({ kind: line.kind, who: line.who, key: line.key, avatar: line.avatar, user: line.user, text: line.text });
      if (this.history.length > 300) this.history.shift();
      if (this.logOpen) {
        const list = this.$(".log .list");
        list.querySelector(".now")?.classList.remove("now");
        list.appendChild(this.#logEntry(this.history.at(-1), true));
      }
      // 처음 몇 컷과 지난 장면이 쌓이기 시작할 때 "위로 스크롤" 안내를 잠깐 밝게, 이후엔 흐리게 남긴다
      const hint = this.$(".hint-up");
      if (this.history.length === 2 || this.history.length % 25 === 0) {
        hint.className = "hint-up on";
        clearTimeout(this.hintTimer);
        this.hintTimer = setTimeout(() => (hint.className = "hint-up dim"), 4000);
      } else if (this.history.length > 1 && !hint.classList.contains("on")) hint.className = "hint-up dim";
    }

    #logEntry(h, now = false) {
      if (h.kind === "narr") {
        const d = this.#el("div", `le narr${now ? " now" : ""}`, h.text);
        return d;
      }
      const d = this.#el("div", `le ${h.kind}${h.user ? " me" : ""}${now ? " now" : ""}`);
      const av = this.#el("div", "av");
      this.#face(av, h, 96);
      const col = this.#el("div", "col");
      const who = this.#el("div", "who", h.who || "");
      who.style.setProperty("--h", hue(h.key));
      col.append(who, this.#el("div", "tx", h.text));
      d.append(av, col);
      return d;
    }

    #openLog() {
      this.logOpen = true;
      this.logAt = Date.now();
      clearTimeout(this.nextTimer); // 보는 동안 넘어가지 않게
      const list = this.$(".log .list");
      list.replaceChildren(...this.history.map((h, i) => this.#logEntry(h, i === this.history.length - 1)));
      const log = this.$(".log");
      log.classList.add("on");
      this.el.classList.add("logging");
      log.scrollTop = log.scrollHeight;
      this.$(".hint-up").className = "hint-up";
    }

    #closeLog() {
      this.logOpen = false;
      this.$(".log")?.classList.remove("on");
      this.el?.classList.remove("logging");
      if (this.busy && this.curHold) this.#schedule(this.curHold);
      if (this.history.length > 1) this.$(".hint-up").className = "hint-up dim";
    }

    // 누를 때만 넘기기면, 다음 컷이 기다리고 있다고 알린다
    #updateWait() {
      const w = this.el?.querySelector(".wait");
      if (!w) return;
      const n = this.queue.length;
      w.textContent = `▼ 눌러서 다음 (${n})`;
      w.classList.toggle("on", this.speed === 0 && n > 0);
      // 아직 보여 줄 대사가 하나도 없으면 빈 화면 대신 안내를 띄운다
      this.el.querySelector(".empty")?.classList.toggle("on", !this.busy && !n && !this.history.length);
    }

    // 연출 자체가 꺼져 있으면 고르는 버튼도 숨긴다
    setAvailable(ok) {
      this.pick.style.display = ok ? "" : "none";
    }

    // 제타가 광고·결제·프로필 선택 창을 띄우면 잠시 채팅창 보기로 비켜선다 (보기 설정은 그대로)
    setPaused(on) {
      if (this.paused === !!on) return;
      this.paused = !!on;
      this.#apply();
    }

    setView(view) {
      if (!VIEWS.some(([id]) => id === view)) view = "chat";
      // 같은 보기를 다시 고르거나, 다른 설정(켜기 등)이 바뀌며 다시 불려도 진행 중인 컷을 지우지 않는다
      if (this.mounted && view === this.view) return this.#apply();
      this.mounted = !!this.el;
      this.view = view;
      this.queue = [];
      this.reset();
      this.#apply();
      if (view !== "chat") this.#seed();
    }

    // 채팅으로 보다가 바꾸면 빈 화면으로 시작하지 않게: 방금까지의 대사로 채운다.
    // 이미 지나간 문장이니 타자·기다림 없이 한 번에 깔고, 효과음도 다시 내지 않는다 (번호를 화면에 찍힌 것으로 친다).
    // (처음엔 마지막 한 줄만 타자로 보여 줬는데, 화면이 휑하고 새 대사가 그 뒤에 몇 초 밀렸다)
    #seed() {
      const recent = this.recent.slice(-SEED);
      const show = { comic: this.#comic, vn: this.#vn }[this.view];
      if (!recent.length || !show) return this.#updateWait();
      for (const r of recent) {
        const seq = ++this.seq;
        this.seen.push({ key: r.key, seq });
        this.shownSeq = seq;
        const line = this.#parse(r);
        show.call(this, line);
        this.#typed();
        this.#remember(line);
      }
      this.#updateWait();
    }

    // 지금 타자 중인 글을 바로 다 보인다
    #typed() {
      const t = this.typing;
      if (!t) return;
      t.el.zsdType = (t.el.zsdType || 0) + 1;
      t.el.textContent = t.text;
      t.el.dispatchEvent(new Event("zsd-typed"));
    }

    #apply() {
      const view = this.view;
      const show = view !== "chat" && !this.paused && !this.topBlocked;
      const html = document.documentElement;
      html.classList.toggle("zsd-views", show);
      for (const [id] of VIEWS) html.classList.toggle(`zsd-view-${id}`, id === view);
      this.pick.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
      if (!show) {
        for (const el of [this.el, document.getElementById("zsd-stage"), document.getElementById("zsd-memory")]) el?.style.removeProperty("clip-path");
      } else this.#layout();
    }

    // 위쪽 페이지에서 채팅창 가운데를 채팅창이 아닌 것(전면 광고 등)이 차지하면 비켜선다.
    #watchTop() {
      if (this.view === "chat") return;
      const frame = document.querySelector('iframe[src*="frame.pingpong.ai"]');
      // 채팅방이 아닌 페이지(홈·목록 등)에선 덮을 대화가 없다. 덮으면 그 페이지를 못 쓴다
      if (!frame) {
        if (!this.topBlocked) {
          this.topBlocked = true;
          this.#apply();
        }
        return;
      }
      const r = frame.getBoundingClientRect();
      // 이 층은 클릭을 받으므로(누르면 다음 컷) 우리 층을 건너뛴 첫 요소를 본다
      const ours = "#zsd-views, #zsd-stage, #zsd-badge, #zsd-views-pick, #zsd-front, #zsd-memory, .zsd-fx";
      const e = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((x) => !x.closest(ours));
      const blocked = !!e && e !== frame && !e.contains(frame);
      if (blocked !== !!this.topBlocked) {
        this.topBlocked = blocked;
        this.#apply();
      }
    }

    // 처음부터 다시 (보기를 바꾸거나 방을 옮길 때)
    reset({ room = false } = {}) {
      if (room) this.recent = [];
      if (this.pending?.length) this.#flush(this.seq, { dropSfx: true });
      // 앞 보기의 타이머가 남아 있으면 새 보기에서 컷이 몇 초씩 안 넘어가거나 엉뚱한 때 넘어간다
      clearTimeout(this.nextTimer);
      this.partTimers?.forEach(clearTimeout);
      this.partTimers = [];
      if (this.typing) this.typing.el.zsdType = (this.typing.el.zsdType || 0) + 1; // 노벨 글상자는 재사용되므로 이전 타자를 끊는다
      this.typing = null;
      this.busy = false;
      this.lineMax = 0;
      this.curHold = 0;
      this.current = null;
      this.last = null;
      this.seen = [];
      this.sides = new Map();
      this.history = []; // 화면에 나온 컷들 (지난 장면)
      if (this.logOpen) this.#closeLog();
      this.actors = new Map(); // 노벨의 등장인물
      if (!this.el) return;
      this.$(".v-comic .beats").innerHTML = "";
      this.$(".v-vn .cast").innerHTML = "";
      for (const sel of [".v-vn .nm", ".v-vn .tx"]) this.$(sel).textContent = "";
      this.$(".v-vn .more").classList.remove("on");
      this.el.querySelectorAll(".onoma").forEach((o) => o.remove());
      this.#updateWait();
    }

    // 입력창만 보이도록 장면·연출 층에 구멍을 낸다
    #layout() {
      if (this.view === "chat" || this.paused || this.topBlocked) return;
      const frame = document.querySelector('iframe[src*="frame.pingpong.ai"]');
      const W = innerWidth, H = innerHeight;
      let hole = "";
      let floor = 20;
      if (frame) {
        const r = frame.getBoundingClientRect();
        const y = Math.max(0, r.bottom - INPUT_H);
        hole = ` M${r.left} ${y} H${r.right} V${r.bottom} H${r.left} Z`;
        floor = H - y + 12;
      }
      const clip = `path(evenodd, "M0 0 H${W} V${H} H0 Z${hole}")`;
      for (const el of [this.el, document.getElementById("zsd-stage"), document.getElementById("zsd-memory")]) el?.style.setProperty("clip-path", clip);
      this.el.style.setProperty("--floor", `${floor}px`);
    }

    // 화면에 띄울 컷이 밀려 있지 않은지 (데모가 화면 속도에 맞춰 흘릴 때)
    get backlog() {
      return this.view === "chat" ? 0 : this.queue.length;
    }
    get idle() {
      return this.view === "chat" || (!this.busy && !this.queue.length);
    }

    #keep(text, meta, key) {
      if (key.length >= 4 && this.recent.some((r) => r.key === key)) return;
      this.recent.push({ text, meta: meta || {}, key });
      if (this.recent.length > SEED * 3) this.recent.shift();
    }

    // 방에 들어왔을 때 화면에 이미 있던 대화. 만화·노벨로 보고 있었거나 나중에 바꾸면 이걸로 첫 화면을 채운다
    seedRecent(sentences, meta = []) {
      this.recent = [];
      sentences.forEach((t, i) => this.#keep(t, meta[i], t.replace(/^[.…\s"'“”~!?]+|[.…\s"'“”~!?]+$/g, "")));
      if (this.view !== "chat" && !this.busy && !this.queue.length && !this.history.length) this.#seed();
    }

    // 문장 번호를 돌려준다 (at 에 쓴다). 보여 주지 않는 문장이면 null
    push(text, meta = {}) {
      // 제타가 같은 문장을 다시 그리면("...뭘 믿고" ← "뭘 믿고", "끝이겠네~" ← "끝이겠네") 한 번만
      const key = text.replace(/^[.…\s"'“”~!?]+|[.…\s"'“”~!?]+$/g, ""); // "끝이겠네" = "끝이겠네~"
      this.#keep(text, meta, key); // 어느 보기든 최근 문장을 기억해 둔다 (채팅 → 만화로 바꿀 때 첫 화면)
      if (this.view === "chat") return null;
      // 다시 그린 문장이면 앞서 받은 번호를 돌려준다 (그 문장의 효과음도 그 컷에 맞춰 나도록)
      // 내 메시지는 같은 말을 다시 칠 수 있으니 방금(20초 안) 받은 것만 같은 문장으로 본다
      const mine = meta?.kind === "user";
      const dup = key.length >= 4 && this.seen.find((x) => x.key === key && (!mine || Date.now() - (x.at || 0) < 20000));
      if (dup) return dup.seq;
      const seq = ++this.seq;
      this.seen.push({ key, seq, at: Date.now() });
      if (this.seen.length > 40) this.seen.shift();
      this.queue.push({ text, meta: meta || {}, seq });
      if (!this.busy) this.#next();
      else {
        // 내가 새로 말하면 앞 답의 남은 컷은 빨리 넘긴다 (내 말이 몇 초씩 뒤에 밀려 늦게 보였다)
        if (mine) this.#hurry();
        this.#updateWait();
      }
      return seq;
    }

    #hurry() {
      this.#typed();
      this.partTimers?.forEach(clearTimeout);
      if (this.lineMax) this.#flush(this.lineMax);
      this.#schedule(250 * (this.speed || 1));
    }

    // 효과음이 날 때 (at 으로 그 문장이 찍히는 순간에 불린다). kinds: assets.sfxScreen 의 화면 액션들
    sfx(id, kinds = []) {
      if (this.view === "chat") return;
      this.#react(kinds);
      if (!ONOMA[id]) return;
      const o = document.createElement("div");
      o.className = "onoma";
      o.textContent = ONOMA[id];
      o.style.left = `${12 + Math.random() * 52}%`;
      o.style.top = `${14 + Math.random() * 26}%`;
      o.style.setProperty("--r", `${(Math.random() * 24 - 12).toFixed(1)}deg`);
      this.el.appendChild(o);
      setTimeout(() => o.remove(), 1500);
    }

    #next() {
      clearTimeout(this.nextTimer);
      this.partTimers?.forEach(clearTimeout);
      if (this.lineMax) this.#flush(this.lineMax); // 눌러서 넘겼으면 앞 컷의 연출을 마저 낸다
      const prev = this.current;
      if (prev?.face) prev.face.style.animation = ""; // 떨림 같은 계속 움직임은 컷이 바뀌면 멈춘다
      const item = this.queue.shift();
      if (!item) {
        this.busy = false;
        this.lineMax = 0;
        this.curHold = 0;
        this.#updateWait();
        return this.#flush(this.seq);
      }
      this.busy = true;
      this.#updateWait();
      const line = this.#parse(item);
      line.parts = [{ seq: item.seq, at: 0 }];
      // 같은 사람의 같은 종류(대사·행동·나레이션) 문장이 이미 와 있으면 한 컷으로 묶는다. 많이 밀렸으면 더 길게 묶는다
      const maxLen = this.queue.length > 3 ? 200 : 120;
      while (this.queue.length) {
        const nx = this.#parse(this.queue[0]);
        if (nx.kind !== line.kind || nx.key !== line.key || line.text.length + nx.text.length > maxLen) break;
        const it = this.queue.shift();
        line.parts.push({ seq: it.seq, at: line.text.length + 1 });
        line.text += ` ${nx.text}`;
      }
      const show = { comic: this.#comic, vn: this.#vn }[this.view];
      show?.call(this, line);
      this.#remember(line);
      this.#emote(line);
      // 묶인 문장마다: 타자가 그 문장에 닿는 순간 그 문장의 연출을 낸다
      const step = this.typing?.step ?? 30;
      this.lineMax = line.parts.at(-1).seq;
      this.partTimers = line.parts.map((p) => setTimeout(() => this.#flush(p.seq), p.at * step));
      // 읽을 시간(1× 기준): 한국어 초당 ~16자 + 숨 고를 0.7초. 속도로 나눈다.
      // 뒤에 컷이 밀려 있으면 줄인다: 채팅보다 몇십 초씩 늦어지면 답답하다 (처음엔 밀려도 그대로 뒀는데 너무 느렸다)
      // 내 메시지가 뒤에 기다리면 그 앞의 컷은 짧게
      const lag = this.queue.length + (this.queue.some((q) => q.meta?.kind === "user") ? 4 : 0);
      this.curHold = Math.min(6000, 700 + line.text.length * 60) * (lag ? Math.max(0.35, 1 / (1 + 0.5 * lag)) : 1);
      this.#schedule(this.curHold);
      this.#updateWait();
    }

    // 화면을 누르면: 글자가 아직 나오는 중이면 다 보여 주고, 다 나왔으면 다음 컷
    #skip() {
      const t = this.typing;
      if (t && t.el.textContent !== t.text) {
        this.#typed();
        // 글자를 한 번에 다 보였으니 이 컷에 묶인 문장들의 효과음도 지금 낸다
        this.partTimers?.forEach(clearTimeout);
        if (this.lineMax) this.#flush(this.lineMax);
        return;
      }
      if (this.busy) this.#next();
    }

    // 문장 한 줄 → { kind: line|act|narr, who, key, avatar, text }
    #parse({ text, meta }) {
      const t = text.replace(/^["“”']|["“”']$/g, "").trim();
      const narr = meta.kind === "narration" || (!meta.kind && meta.italic !== false);
      if (narr) return { kind: "narr", text: t };
      const who = meta.speaker || (meta.kind === "user" ? "나" : "");
      return { kind: meta.italic ? "act" : "line", who, key: who || meta.avatar || "?", avatar: meta.avatar, user: meta.kind === "user", text: t, meta };
    }

    #sideOf(line) {
      if (line.user) return "right";
      if (!this.sides.has(line.key)) this.sides.set(line.key, this.sides.size % 2 ? "right" : "left");
      return this.sides.get(line.key);
    }

    #face(el, line, w = 256) {
      if (line.avatar) el.style.backgroundImage = bg(line.avatar, w);
      else el.textContent = (line.who || "?").slice(0, 1);
    }

    // 노벨: 등장인물을 무대에 올린다 (max 명까지, 오래 말 안 한 사람부터 내린다)
    #actor(container, line, max, build) {
      let a = this.actors.get(line.key);
      if (!a || !a.isConnected) {
        a = build();
        this.actors.set(line.key, a);
        container.appendChild(a);
        const all = [...container.children];
        if (all.length > max) {
          const oldest = all.sort((x, y) => (x.dataset.t || 0) - (y.dataset.t || 0))[0];
          oldest.remove();
        }
      }
      a.dataset.t = Date.now();
      [...container.children].forEach((c) => c.classList.toggle("on", c === a));
      return a;
    }

    #type(el, text) {
      const token = (el.zsdType = (el.zsdType || 0) + 1);
      const step = Math.max(12, Math.min(30, 900 / text.length)) / (this.speed || 1) / (this.queue.length > 2 ? 2 : 1);
      this.typing = { el, text, step };
      let i = 0;
      const tick = () => {
        if (el.zsdType !== token) return;
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(tick, step);
        else el.dispatchEvent(new Event("zsd-typed"));
      };
      tick();
    }

    // 요소에 움직임 하나. 같은 것을 연달아 걸어도 처음부터 다시 움직이게 한다
    #motion(el, name, ms, { infinite = false, hold = false } = {}) {
      if (!el) return;
      el.style.animation = "none";
      void el.offsetWidth;
      el.style.animation = `${name} ${ms}ms cubic-bezier(.3,1.3,.5,1) ${infinite ? "infinite" : hold ? "forwards" : ""}`;
      if (!infinite && !hold) el.addEventListener("animationend", () => (el.style.animation = ""), { once: true });
    }

    // 효과음의 화면 액션 → 지금 컷의 움직임
    #react(kinds) {
      const c = this.current || {};
      const who = c.face || c.body;
      const stage = this.$(`.v-${this.view}`);
      const has = (k) => kinds.some((x) => x === k || x.startsWith(`${k}-`));
      if (has("shake-big") || has("slash") || kinds.includes("burst-fire")) {
        this.#motion(who, "zsd-m-hit", 560); // 퍽
        this.#motion(stage, "zsd-m-quake", 520);
        this.#motion(this.$(".speed"), "zsd-speed", 600);
      } else if (has("shake")) {
        this.#motion(who, "zsd-m-hit", 480);
        this.#motion(this.$(".speed"), "zsd-speed", 520);
      } else if (has("jolt3")) this.#motion(stage, "zsd-m-jolt3", 620); // 똑똑똑
      else if (has("beat") || has("pulse")) this.#motion(who, "zsd-m-pulse", 950); // 두근
      else if (has("buzz")) this.#motion(c.body || who, "zsd-m-buzz", 520); // 지잉
    }

    // 대사의 감정 → 얼굴·말풍선 움직임
    #emote(line) {
      if (line.kind === "narr") return;
      const c = this.current || {};
      const t = line.text;
      if (/떨렸|떨며|떨리|덜덜|부들|오들/.test(t)) this.#motion(c.face, "zsd-m-tremble", 140, { infinite: true });
      else if (/버럭|소리쳤|외쳤|고함|화를 내|분노/.test(t)) this.#motion(c.face, "zsd-m-shake", 420);
      else if (/웃|킥킥|하하|히히|ㅋㅋ|키득|깔깔/.test(t)) this.#motion(c.face, "zsd-m-hop", 700);
      else if (/울먹|흐느|눈물|흑흑|훌쩍/.test(t)) this.#motion(c.face, "zsd-m-droop", 1400, { hold: true });
      else if (/두근|심장이/.test(t)) this.#motion(c.face, "zsd-m-pulse", 950);
      if (line.kind === "line" && /[!！]/.test(t)) this.#motion(c.body, "zsd-m-pop", 380); // 외침: 말풍선이 튄다
    }

    #el(tag, cls, text) {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    }

    // ── 📖 만화 ──
    #comic(line) {
      const beats = this.$(".v-comic .beats");
      let node, body;
      if (line.kind === "narr") {
        node = body = this.#el("div", "narr");
        this.last = null;
      } else {
        const same = this.last === line.key;
        node = this.#el("div", `beat ${this.#sideOf(line)}`);
        const face = this.#el("div", `face${same ? " small" : ""}`);
        this.#face(face, line);
        const col = this.#el("div", "col");
        if (!same && line.who) col.appendChild(this.#el("div", "name", line.who));
        const shout = /[!！]$|[!?]{2,}/.test(line.text) && line.text.length < 30;
        body = this.#el("div", line.kind === "act" ? "act" : `bubble${shout ? " shout" : ""}`);
        col.appendChild(body);
        node.append(face, col);
        this.last = line.key;
      }
      node.dataset.meta = JSON.stringify(line.meta || {}); // 화자 추정이 맞는지 볼 때 (개발용)
      beats.appendChild(node);
      this.current = { face: node.querySelector(".face"), body };
      this.#type(body, line.text);
      const live = [...beats.children].filter((c) => !c.classList.contains("gone"));
      live.slice(0, -1).forEach((c) => c.classList.add("old"));
      live.slice(0, -3).forEach((c) => {
        c.classList.add("gone");
        setTimeout(() => c.remove(), 500);
      });
    }

    // ── 🎴 노벨 ──
    #vn(line) {
      const nm = this.$(".v-vn .nm"), tx = this.$(".v-vn .tx"), more = this.$(".v-vn .more");
      const box = this.$(".v-vn .box");
      if (line.kind === "narr") {
        nm.textContent = "";
        [...this.$(".v-vn .cast").children].forEach((c) => c.classList.remove("on"));
        this.current = { body: box };
      } else {
        const actor = this.#actor(this.$(".v-vn .cast"), line, 3, () => {
          const a = this.#el("div", "actor");
          this.#face(a, line, 512);
          return a;
        });
        nm.textContent = line.who;
        nm.style.setProperty("--h", hue(line.key));
        this.current = { face: actor, body: box };
      }
      tx.className = `tx ${line.kind}`;
      more.classList.remove("on");
      tx.addEventListener("zsd-typed", () => more.classList.add("on"), { once: true });
      this.#type(tx, line.text);
    }

  }

  ZSD.Views = Views;
})(globalThis);
