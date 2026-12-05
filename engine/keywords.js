// ① 특징 추출 (키워드 모드)
// 최근 메시지들에서 특징별 점수(0~1)를 계산한다. 키 없이 동작하는 기본 모드이자 jev 실패 시 대체 수단.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  function compile(rules) {
    const features = {};
    for (const [key, src] of Object.entries(rules.features)) {
      features[key] = new RegExp(src, "g");
    }
    return {
      features,
      events: rules.events.map((e) => ({ ...e, re: new RegExp(e.pattern) })),
      negation: new RegExp(rules.negation.pattern),
      negWindow: rules.negation.window ?? 8,
      weights: rules.history?.weights ?? [1, 0.5, 0.25],
      perHit: rules.history?.perHit ?? 0.6,
    };
  }

  // "비가 오지 않았다" 처럼 매칭 바로 뒤(같은 문장 안)에 부정어가 오면 무시한다.
  function isNegated(text, matchEnd, c) {
    const after = text.slice(matchEnd, matchEnd + c.negWindow).split(/[.!?\n]/)[0];
    return c.negation.test(after);
  }

  function findHits(re, text, c) {
    const found = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (!isNegated(text, m.index + m[0].length, c)) found.push(m[0]);
      if (m[0].length === 0) re.lastIndex++;
    }
    return found;
  }

  // history: 메시지 텍스트 배열 (마지막이 최신)
  // 반환: { scores: {특징: 0~1}, terms: {특징: 걸린 단어들} }  terms 는 "왜 이 장면인가"를 보여 주는 데 쓴다.
  function extractFeatures(history, c) {
    const recent = history.slice(-c.weights.length).reverse(); // [최신, 그 전, ...]
    const scores = {};
    const terms = {};
    for (const [key, re] of Object.entries(c.features)) {
      let s = 0;
      recent.forEach((text, i) => {
        const found = findHits(re, text, c);
        if (found.length) {
          s += c.weights[i] * Math.min(1, found.length * c.perHit);
          (terms[key] ||= []).push(...found);
        }
      });
      scores[key] = Math.min(1, Math.round(s * 1000) / 1000);
    }
    return { scores, terms };
  }

  // 순간 이벤트(효과음). 최신 텍스트에서만 찾는다.
  function detectEvents(text, c) {
    return c.events.filter((e) => {
      const m = e.re.exec(text);
      return m && !isNegated(text, m.index + m[0].length, c);
    });
  }

  ZSD.keywords = { compile, extractFeatures, detectEvents };
})(globalThis);
