#!/bin/sh
# 심사관이 받게 될 것과 똑같은 폴더를 만들어 확인한다.
#   git 이 올릴 파일(.gitignore 제외분 빠짐)만 dist/zeta-scene-director 로 복사 → 테스트 → zip
#   사용: sh tools/package.sh
set -e
cd "$(dirname "$0")/.."
OUT=dist/zeta-scene-director
rm -rf dist && mkdir -p "$OUT"
git ls-files --cached --others --exclude-standard | while IFS= read -r f; do
  mkdir -p "$OUT/$(dirname "$f")" && cp "$f" "$OUT/$f"
done
# 비밀·개발용 파일이 섞이지 않았는지
for bad in config.local.json docs/recordings tools/cand; do
  [ -e "$OUT/$bad" ] && { echo "✗ $bad 가 들어갔다"; exit 1; }
done
(cd "$OUT" && node tests/engine.test.js >/dev/null && node tests/data.test.js >/dev/null && node tests/audio.test.js >/dev/null) && echo "✓ 테스트 통과 (배포본 기준)"
# zip 맨 위에 폴더를 두지 않는다: 윈도우 "압축 풀기"는 zip 이름으로 폴더를 하나 더 만들어서
# zeta-scene-director/zeta-scene-director/ 처럼 두 겹이 되고, 바깥 폴더를 고르면 크롬이 "매니페스트 없음"으로 거부한다.
# 맨 위에 파일을 바로 두면 맥(더블클릭)·윈도우 모두 manifest.json 이 바로 보이는 한 겹 폴더가 된다.
(cd "$OUT" && zip -qr ../zeta-scene-director.zip . -x '.*')
echo "✓ $(find "$OUT" -type f | wc -l | tr -d ' ')개 파일, $(du -sh dist/zeta-scene-director.zip | cut -f1) → dist/zeta-scene-director.zip"
