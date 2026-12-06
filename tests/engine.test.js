// 판단 엔진(①~③) 테스트. 브라우저 없이 돈다:  node tests/engine.test.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert/strict");

const root = path.join(__dirname, "..");
for (const f of ["engine/keywords.js", "engine/decide.js", "engine/stabilizer.js"]) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), "utf8"), { filename: f });
}
const rules = JSON.parse(fs.readFileSync(path.join(root, "rules.json"), "utf8"));
const { keywords, decide, Stabilizer } = globalThis.ZSD;
const c = keywords.compile(rules);

const sceneOf = (...msgs) => decide(keywords.extractFeatures(msgs, c).scores, rules).scene;
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("  ✓", name);
}

test("비 내리는 지문 → rain", () => assert.equal(sceneOf("창밖에 비가 쏟아지기 시작했다."), "rain"));
test("부정문은 무시 → daily", () => assert.equal(sceneOf("다행히 비가 오지 않았다."), "daily"));
test("'준비가'·'비밀'은 비가 아님", () => assert.equal(sceneOf("준비가 끝났다. 비밀을 말해 줄게."), "daily"));
test("전투 → tension", () => assert.equal(sceneOf("그녀가 검을 뽑아 들었다. 마법진이 빛났다."), "tension"));
test("전투가 비보다 우선", () => assert.equal(sceneOf("비가 내리는 가운데 검을 뽑아 들었다. 살기가 번뜩였다."), "tension"));
test("분위기 단서 하나로는 안 바뀜 (실제 제타 오판 사례)", () =>
  assert.equal(sceneOf("드래곤, 재미없어.\n엘리시아의 말에 긁힌 듯 으르렁 댄다."), "daily"));
test("로맨스", () => assert.equal(sceneOf("그의 얼굴이 붉어졌다. 심장이 두근거렸다."), "romance"));
test("밤", () => assert.equal(sceneOf("어느 늦은 밤, 괴도들은 박물관에 예고장을 보냈다."), "night"));
test("기본 → daily", () => assert.equal(sceneOf("아카데미 정문이 신입생들로 시끌벅적하다."), "daily"));
test("이전 메시지도 약하게 반영", () => {
  const { scores } = keywords.extractFeatures(["비가 내린다.", "그는 고개를 끄덕였다."], c);
  assert.equal(scores["weather.rain"], 0.3);
});

test("노크 효과음", () => {
  const ids = keywords.detectEvents("그때, 누군가 문을 두드렸다. 똑똑.", c).map((e) => e.id);
  assert.deepEqual(ids, ["knock"]);
});
test("신음·기합 의성어: 문장 속 '윽!' 은 잡고, '윽박지르다' 는 안 잡는다", () => {
  const ids = (t) => keywords.detectEvents(t, c).map((e) => e.sfx);
  assert.ok(ids("배를 맞고 \"윽!\" 하고 주저앉았다.").includes("pain_grunt"));
  assert.ok(!ids("그는 윽박지르며 소리쳤다.").includes("pain_grunt"));
  assert.ok(ids("\"하앗!\" 검을 내리쳤다.").includes("battle_cry"));
});
test("총성·장전: '탕!' 은 잡고 설탕·목욕탕·탕수육은 안 잡는다", () => {
  const ids = (t) => keywords.detectEvents(t, c).map((e) => e.sfx);
  assert.ok(ids("\"탕!\" 총성이 골목을 갈랐다.").includes("gunshot"));
  assert.ok(ids("그가 방아쇠를 당겼다.").includes("gunshot"));
  assert.ok(ids("어둠 속에서 총구가 번쩍였다.").includes("gunshot"));
  assert.ok(!ids("귀를 찢는 굉음과 함께 유리창이 깨졌다.").includes("explosion")); // 굉음은 폭발이라고 단정할 수 없다
  assert.ok(ids("탄창을 갈아 끼우고 다시 겨눴다.").includes("gun_reload"));
  for (const t of ["커피에 설탕을 넣었다.", "목욕탕에 다녀왔다.", "탕수육을 시켰다.", "한탕 크게 벌이자."]) assert.ok(!ids(t).includes("gunshot"), t);
});
test("'창문을 두들기는' 빗소리는 노크가 아님 (실제 제타 오판 사례)", () =>
  assert.equal(keywords.detectEvents("빗소리가 창문을 두들기고, 급식실 전체가 숨을 죽였다.", c).filter((e) => e.sfx === "knock").length, 0));
test("'똑똑히·똑똑한'은 노크가 아님, '쿡쿡 찌르다'는 웃음이 아님 (실제 제타 오판 사례)", () => {
  const ids = (t) => keywords.detectEvents(t, c).map((e) => e.sfx);
  for (const t of ["그 장면을 똑똑히 보았다.", "똑똑한 아이였다.", "참 똑똑해.", "손가락으로 옆구리를 쿡쿡 찔렀다."]) assert.deepEqual(ids(t), [], t);
  assert.ok(ids("똑똑, 누군가 문을 두드렸다.").includes("knock"));
  assert.ok(ids("그녀가 깔깔 웃었다.").includes("laugh_bright"));
});
test("'챙겨'는 칼 소리가 아님", () => assert.equal(keywords.detectEvents("짐을 챙겨 나왔다.", c).length, 0));

test("안정화: 한 번으로는 안 바뀌고 두 번 연속이면 바뀐다", () => {
  const s = new Stabilizer({ confirm: 2, strong: 0.9 });
  s.push({ scene: "daily", strength: 0 });
  assert.equal(s.push({ scene: "rain", strength: 0.6 }).changed, false);
  assert.equal(s.push({ scene: "rain", strength: 0.6 }).changed, true);
});
test("안정화: 확실하면 바로 바뀐다", () => {
  const s = new Stabilizer({ confirm: 2, strong: 0.9 });
  s.push({ scene: "daily", strength: 0 });
  assert.equal(s.push({ scene: "tension", strength: 1 }).changed, true);
});
test("안정화: 중간에 다른 장면이 끼면 카운트 초기화", () => {
  const s = new Stabilizer({ confirm: 2, strong: 0.9 });
  s.push({ scene: "daily", strength: 0 });
  s.push({ scene: "rain", strength: 0.6 });
  s.push({ scene: "night", strength: 0.6 });
  assert.equal(s.push({ scene: "rain", strength: 0.6 }).changed, false);
});

console.log(`\n${passed} passed`);
