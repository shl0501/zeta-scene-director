// 예시 문장 복사 버튼 (확장 프로그램 페이지는 인라인 스크립트를 못 쓴다)
for (const b of document.querySelectorAll(".msg button")) {
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText(b.previousElementSibling.textContent);
    b.textContent = "복사됨 ✓";
    b.classList.add("done");
    setTimeout(() => { b.textContent = "복사"; b.classList.remove("done"); }, 1500);
  });
}
