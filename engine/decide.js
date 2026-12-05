// ② 결정 테이블
// 특징 점수를 받아 우선순위 순으로 규칙을 검사하고, 처음 맞는 규칙의 장면을 고른다.
// 판단 로직은 이 파일 하나, 판단 기준은 rules.json 에만 있다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  const OPS = {
    ">=": (a, b) => a >= b,
    "<=": (a, b) => a <= b,
    ">": (a, b) => a > b,
    "<": (a, b) => a < b,
    "==": (a, b) => a === b,
  };

  function check(cond, value) {
    const m = /^(>=|<=|==|>|<)\s*(-?[\d.]+)$/.exec(cond.trim());
    if (!m) throw new Error(`잘못된 조건: "${cond}"`);
    return OPS[m[1]](value ?? 0, parseFloat(m[2]));
  }

  // 반환: { scene, ruleId, strength, reason, keys }
  //   strength: ">=" 조건에 쓰인 점수 중 최솟값. 안정화 단계에서 "확실한 전환"인지 판단하는 데 쓴다.
  function decide(scores, rules) {
    const sorted = [...rules.rules].sort((a, b) => a.priority - b.priority);
    for (const rule of sorted) {
      const conds = Object.entries(rule.when);
      if (conds.every(([key, cond]) => check(cond, scores[key]))) {
        const positive = conds.filter(([, cond]) => cond.trim().startsWith(">"));
        const strength = positive.length ? Math.min(...positive.map(([k]) => scores[k] ?? 0)) : 0;
        const reason = conds.map(([k]) => `${k} ${(scores[k] ?? 0).toFixed(2)}`).join(", ");
        return { scene: rule.scene, ruleId: rule.id, strength, reason, keys: conds.map(([k]) => k) };
      }
    }
    throw new Error("기본 규칙(when: {})이 rules.json 에 없습니다");
  }

  ZSD.decide = decide;
})(globalThis);
