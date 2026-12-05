// jev 실측: 효과음(문장마다)·장면(턴마다) 호출의 지연·토큰·정답률.
// 사용: node tools/bench_jev.mjs   (키는 config.local.json 에서 읽고 출력하지 않는다)
import fs from "fs";
const key = JSON.parse(fs.readFileSync("config.local.json", "utf8")).jevKey;
const c = JSON.parse(fs.readFileSync("catalog.json", "utf8"));
const URL = "https://api.typesafe.ai/v1/systemone";

async function jev(state, questions) {
  const t = performance.now();
  const r = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify({ model: "jev-latest", state, questions }) });
  const ms = performance.now() - t;
  const j = await r.json();
  return { ok: r.ok, ms, j };
}

const crit = { none: "효과음 없음" };
for (const g of Object.values(c.sfx)) Object.assign(crit, g.items);
const SFX = [
  ["누군가 문을 똑똑 두드렸다.", "knock"], ["탕! 총성이 골목을 울렸다.", "gunshot"], ["그가 검을 뽑아 들었다.", "sword_draw"],
  ["유리창이 와장창 깨졌다.", "glass_break"], ["멀리서 늑대가 길게 울었다.", "wolf_howl"], ["그녀는 깊게 한숨을 내쉬었다.", "sigh"],
  ["휴대폰이 요란하게 울렸다.", "phone_ring"], ["문이 벌컹 열렸다.", "door_open"], ["심장이 쿵쾅쿵쾅 뛰었다.", "heartbeat_fast"],
  ["거대한 폭발이 건물을 뒤흔들었다.", "explosion"], ["그는 침을 꼴깍 삼켰다.", "gulp"], ["고양이가 야옹 하고 울었다.", "cat_meow"],
  ["그녀가 내 뺨을 세게 때렸다.", "slap"], ["사이렌 소리가 점점 가까워졌다.", "siren"], ["종이 울리자 학생들이 일어났다.", "school_bell"],
  ["「오늘 날씨 좋네.」", "none"], ["그는 창밖을 조용히 바라보았다.", "none"], ["책장을 한 장 넘겼다.", "paper_rustle"],
  ["화살이 바람을 가르며 날아갔다.", "bow_shot"], ["그녀가 내 볼에 살짝 입을 맞췄다.", "kiss"],
];
const sfxQ = { sfx: { type: "choice", instructions: "이 문장에서 방금 실제로 일어난 소리 중 효과음으로 넣을 것은? 소리가 날 사건이 없으면 none.", criteria: crit } };

const rows = [];
await Promise.all(SFX.map(async ([s, want]) => {
  const r = await jev(s, sfxQ);
  const a = r.j.answers?.sfx || r.j.sfx || {};
  rows.push({ kind: "sfx", ms: r.ms, in: r.j.usage?.input_tokens, out: r.j.usage?.output_tokens, hit: a.choice === want, got: a.choice, want, conf: a.confidence });
}));
// 순차로 한 번 더 (병렬 부하 없이 지연)
const seq = [];
for (const [s] of SFX.slice(0, 10)) seq.push((await jev(s, sfxQ)).ms);

const sceneQ = {};
for (const k of ["bgm", "ambience", "visual", "overlay"]) sceneQ[k] = { type: "choice", instructions: `이 장면의 ${k}?`, criteria: c[k] };
const TURNS = [
  "*수업이 끝나고 헤이즈의 손을 잡고 해변으로 나간다. 파도가 밀려온다.* 여기서 좀 쉬자.",
  "*비가 억수같이 쏟아지고 천둥이 친다.* 우산 없어?",
  "*어두운 뒷골목, 누군가 뒤를 밟는다.* 숨어!",
  "*노을 진 옥상, 그가 조용히 고백한다.* 좋아해.",
  "*왕궁의 대연회장, 샹들리에 아래 귀족들이 춤춘다.*",
];
for (const t of TURNS) {
  const r = await jev({ "최근 대사": t }, sceneQ);
  const ans = r.j.answers || {};
  rows.push({ kind: "scene", ms: r.ms, in: r.j.usage?.input_tokens, out: r.j.usage?.output_tokens, got: Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, v.choice])) });
}
const agg = (k) => { const r = rows.filter((x) => x.kind === k); const ms = r.map((x) => x.ms).sort((a, b) => a - b);
  return { n: r.length, p50: Math.round(ms[Math.floor(ms.length / 2)]), max: Math.round(ms.at(-1)), inTok: Math.round(r.reduce((a, x) => a + (x.in || 0), 0) / r.length), outTok: Math.round(r.reduce((a, x) => a + (x.out || 0), 0) / r.length) }; };
console.log("keys in response:", Object.keys((await jev("테스트.", sfxQ)).j));
console.log("sfx", agg("sfx"), "hit", rows.filter((x) => x.kind === "sfx" && x.hit).length + "/" + SFX.length);
console.log("sfx sequential ms", seq.map(Math.round).join(","));
console.log("scene", agg("scene"));
for (const r of rows) if (r.kind === "sfx" && !r.hit) console.log("miss", r.want, "→", r.got, r.conf);
for (const r of rows) if (r.kind === "scene") console.log("scene", JSON.stringify(r.got));
