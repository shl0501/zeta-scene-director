// 데이터 파일끼리 ID 가 맞는지 확인한다. 소리를 추가하다 오타가 나면 여기서 잡힌다.  node tests/data.test.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert/strict");
const root = path.join(__dirname, "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const catalog = read("catalog.json");
const assets = read("assets.json");
const rules = read("rules.json");
vm.runInThisContext(fs.readFileSync(path.join(root, "engine/sentences.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(root, "content/audio.js"), "utf8").replace(/chrome\.runtime\.getURL/g, "String"));

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("  ✓", name); };
const sfxIds = Object.values(catalog.sfx).flatMap((g) => Object.keys(g.items));

test(`카탈로그: BGM ${Object.keys(catalog.bgm).length} · 환경음 ${Object.keys(catalog.ambience).length} · 화면 ${Object.keys(catalog.visual).length} · 효과음 ${sfxIds.length}`, () => {
  assert.equal(new Set(sfxIds).size, sfxIds.length, "효과음 ID 중복");
  assert.ok(sfxIds.length + 1 <= 255, "jev 선택지 한도(255) 초과");
});
for (const layer of ["bgm", "ambience", "visual"]) {
  test(`${layer}: 카탈로그의 모든 ID 에 연출 정의가 있다`, () => {
    const missing = Object.keys(catalog[layer]).filter((id) => !(id in assets[layer]));
    assert.deepEqual(missing, []);
  });
}
test("효과음: 모든 ID 에 합성 레시피가 있고, 레시피가 실제로 존재한다", () => {
  const missing = sfxIds.filter((id) => !(id in assets.sfx));
  assert.deepEqual(missing, []);
  // audio.js 의 RECIPES 이름은 소스에서 읽는다
  const src = fs.readFileSync(path.join(root, "content/audio.js"), "utf8");
  const body = src.slice(src.indexOf("const RECIPES = {"));
  const unknown = [...new Set(Object.values(assets.sfx))].filter((r) => !new RegExp(`\\n\\s+${r}[,:]`).test(body));
  assert.deepEqual(unknown, []);
});
test("화면: 입자 종류가 visuals.js 에 있다", () => {
  const src = fs.readFileSync(path.join(root, "content/visuals.js"), "utf8");
  const unknown = Object.values(assets.visual).map((v) => v.particles).filter(Boolean).filter((p) => !src.includes(`${p}: {`) && !src.includes(`${p}:`));
  assert.deepEqual(unknown, []);
});
test("키워드 모드 장면과 의성어 사전이 카탈로그 ID 를 쓴다", () => {
  for (const [name, s] of Object.entries(rules.sceneLayers)) {
    for (const layer of ["bgm", "ambience", "visual"]) assert.ok(s[layer] in catalog[layer], `${name}.${layer}=${s[layer]}`);
  }
  for (const ev of rules.events) assert.ok(sfxIds.includes(ev.sfx), ev.sfx);
  for (const r of rules.rules) assert.ok(r.scene in rules.sceneLayers, r.scene);
});

const { splitSentences } = globalThis.ZSD.sentences;
test("음원: files 의 경로가 모두 실제로 있고, id 가 카탈로그에 있다", () => {
  const fs = require("fs");
  const path = require("path");
  for (const layer of ["bgm", "ambience", "sfx"]) {
    const ids = layer === "sfx" ? sfxIds : Object.keys(catalog[layer]);
    for (const [key, f] of Object.entries(assets.files[layer])) {
      const id = key.split("@")[0]; // "laugh_hearty@male" = 남자 판
      assert.ok(!key.includes("@") || /@(female|male)$/.test(key), `${key}: 판은 @female·@male 만`);
      assert.ok(ids.includes(id), `${layer}.${id} 는 카탈로그에 없다`);
      for (const p of [f].flat()) assert.ok(fs.existsSync(path.join(__dirname, "..", p)), `${p} 없음`);
    }
  }
});
test("장면 그림: 모든 화면 ID 에 그림이 있고, 참조하는 그라데이션이 모두 정의돼 있다", () => {
  globalThis.ZSD = globalThis.ZSD || {};
  require("../content/scenery.js");
  for (const id of Object.keys(catalog.visual)) {
    const h = globalThis.ZSD.scenery.render(id);
    assert.ok(h.startsWith("<svg"), `${id} 그림 없음`);
    const ids = new Set([...h.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, ref] of h.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(ref), `${id}: #${ref} 정의 없음`);
    assert.ok(!/undefined|NaN/.test(h), `${id}: 값이 비었다`);
  }
});
test("문장 자르기: 완성된 문장만 나오고 쓰는 중인 건 남는다", () => {
  const r = splitSentences("그때, 누군가 문을 두드렸다. 헤이즈가 검을");
  assert.deepEqual(r.sentences, ["그때, 누군가 문을 두드렸다."]);
  assert.equal("그때, 누군가 문을 두드렸다. 헤이즈가 검을".slice(r.consumed).trim(), "헤이즈가 검을");
});
test("문장 자르기: 텍스트 끝의 마침표·따옴표·느낌표", () => {
  assert.deepEqual(splitSentences("\"말 조심해.\" 똑똑!").sentences, ["\"말 조심해.\"", "똑똑!"]);
});
test("문장 자르기: 줄바꿈도 끝", () => {
  assert.deepEqual(splitSentences("하지만, 잠시\n바네사의 눈빛이").sentences, ["하지만, 잠시"]);
});
test("문장 자르기: 말줄임표", () => {
  assert.deepEqual(splitSentences("...뭐지, 이 느낌? 그건…").sentences, ["...뭐지, 이 느낌?", "그건…"]);
});
test("설치본: manifest 가 부르는 파일과 배경 사진이 모두 있다 (빠진 파일이 있으면 심사 환경에서 깨진다)", () => {
  const manifest = read("manifest.json");
  const files = [manifest.background.service_worker, "popup/popup.html", "popup/popup.js", ...manifest.content_scripts.flatMap((c) => c.js)];
  for (const v of Object.values(assets.visual)) if (v.image) files.push(...Object.values(v.image));
  for (const p of files) assert.ok(fs.existsSync(path.join(root, p)), `${p} 없음`);
  assert.ok(!files.some((p) => p.includes("config.local")), "개발용 설정 파일에 기대면 안 된다");
});
console.log(`\n${passed} passed`);
