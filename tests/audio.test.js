// BGM·환경음이 겹치지 않는지 확인한다. 곡을 불러오는 사이에 다시 불리면 두 곡이 같이 흐르던 버그가 있었다.  node tests/audio.test.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert/strict");
const root = path.join(__dirname, "..");
vm.runInThisContext(fs.readFileSync(path.join(root, "content/audio.js"), "utf8").replace(/chrome\.runtime\.getURL/g, "String"));

// 가짜 오디오: 지금 재생 중인 음원 수만 센다. 파일은 이름마다 다른 시간이 걸려 불러와진다
const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
const playing = new Set();
const ctx = {
  currentTime: 0,
  createGain: () => ({ gain: param(), connect() {}, disconnect() {} }),
  createBufferSource() { return { connect() {}, start() { playing.add(this); }, stop() { playing.delete(this); } }; },
  decodeAudioData: async () => ({}),
};
const slow = { "a.ogg": 40, "b.ogg": 10 };
globalThis.fetch = (u) => new Promise((r) => setTimeout(() => r({ arrayBuffer: async () => new ArrayBuffer(1) }), slow[u] ?? 5));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const engine = () => {
  const a = new ZSD.AudioEngine({ files: { bgm: { a: "a.ogg", b: "b.ogg" }, sfx: {} }, bgm: {}, ambience: {} });
  a.ctx = ctx;
  a.bus = { bgm: { gain: param() }, ambience: { gain: param() } };
  playing.clear();
  return a;
};

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("  ✓", name); };
(async () => {
  await test("같은 곡이 불러오는 중에 한 번 더 불려도 하나만 흐른다", async () => {
    const a = engine();
    a.setLoop("bgm", "a");
    a.setLoop("bgm", "a", true); // 다시 켜기·소리 켜기에서 이렇게 겹쳐 불린다
    await wait(80);
    assert.equal(playing.size, 1);
  });
  await test("느린 곡을 불러오는 사이 다른 곡으로 바뀌면 마지막 곡만 흐른다", async () => {
    const a = engine();
    a.setLoop("bgm", "a"); // 40ms
    await wait(5);
    a.setLoop("bgm", "b"); // 10ms → 먼저 끝난다
    await wait(80);
    assert.equal(playing.size, 1);
    a.setLoop("bgm", "a");
    await wait(80);
    assert.equal(playing.size, 1, "곡이 바뀐 뒤 이전 곡이 남았다");
  });
  await test("불러오는 중에 다 끄면(제타 오리지널) 나중에 시작하지 않는다", async () => {
    const a = engine();
    a.setLoop("bgm", "a", true);
    a.stopAll();
    await wait(80);
    assert.equal(playing.size, 0);
  });
  console.log(`\n${passed} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
