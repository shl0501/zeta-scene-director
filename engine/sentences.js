// 스트리밍 중인 텍스트에서 "완성된 문장"만 잘라 낸다.
// 문장 끝: . ! ? … 뒤에 (닫는 따옴표·괄호가 올 수 있고) 공백이나 텍스트 끝이 오는 곳, 또는 줄바꿈.
// 텍스트 끝의 마침표도 끝으로 본다: 스트리밍이 "…두드렸다." 까지 왔다면 그 문장은 끝난 것.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  const END = /[.!?…]+["'”’」』)\]]*(?=\s|$)|\n/g;
  const UI_LINE = /^(답변은 모두 AI가|첫 장면 없이|에피소드 변경|대화 시작|리롤|당신은 .{1,20}예요$|zeta$)/;

  // 반환: { sentences: [...], consumed: 잘라 낸 길이 }  나머지(쓰는 중인 문장)는 consumed 뒤에 남는다
  function splitSentences(text) {
    const sentences = [];
    let last = 0;
    END.lastIndex = 0;
    let m;
    while ((m = END.exec(text))) {
      const end = m.index + m[0].length;
      const s = text.slice(last, end).trim();
      if (s) sentences.push(s);
      last = end;
      if (m[0].length === 0) END.lastIndex++;
    }
    return { sentences, consumed: last };
  }

  function isUiLine(s) {
    return UI_LINE.test(s.trim());
  }

  ZSD.sentences = { splitSentences, isUiLine };
})(globalThis);
