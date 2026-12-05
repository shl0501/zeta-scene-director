// config.local.json 의 jev 키를 뒤섞어 key.js 로 쓴다. 키는 화면에 찍지 않는다.
// 사용: node tools/encode_key.mjs
// 주의: 암호화가 아니다. 코드에 키가 날것으로 보이지 않게 가리는 것뿐이다.
//       누구든 background.js 의 풀기 함수를 돌리거나 네트워크 탭을 보면 원래 키를 알 수 있다.
import fs from "node:fs";
const key = JSON.parse(fs.readFileSync("config.local.json", "utf8")).jevKey;
if (!key) throw new Error("config.local.json 에 jevKey 가 없다");
const PAD = "zeta-scene-director";
const bytes = Buffer.from(key, "utf8").map((b, i) => b ^ PAD.charCodeAt(i % PAD.length));
const enc = Buffer.from(bytes).toString("base64").split("").reverse().join("");
fs.writeFileSync("key.js",
`// 심사용 내장 jev 키. 날것으로 보이지 않게 뒤섞어 둔 것이지 암호화가 아니다 (tools/encode_key.mjs 로 만든다).
// 팝업에 키를 넣으면 그 키가 우선한다.
self.JEV_BUILTIN = "${enc}";
`);
console.log(`✓ key.js 갱신 (${enc.length}자)`);
