// ③ 안정화
// 메시지 하나로 장면이 휙휙 바뀌면 몰입이 깨진다.
// 같은 결정이 confirm 번 연속 나오거나, 점수가 strong 이상으로 확실할 때만 전환한다.
(function (root) {
  const ZSD = (root.ZSD = root.ZSD || {});

  class Stabilizer {
    // min: 확신이 이보다 낮은 판단은 무시하고 지금 장면을 유지한다
    constructor({ confirm = 2, strong = 0.9, min = 0 } = {}) {
      this.confirm = confirm;
      this.strong = strong;
      this.min = min;
      this.current = null;
      this.pending = null;
      this.count = 0;
    }

    // force: 첫 진입처럼 바로 반영해야 할 때
    // 반환: { changed, scene, pending }
    push(decision, { force = false } = {}) {
      const { scene } = decision;

      if (force || this.current === null) return this.#switch(scene);
      if (decision.strength < this.min) return { changed: false, scene: this.current, pending: this.pending };

      if (scene === this.current) {
        this.pending = null;
        this.count = 0;
        return { changed: false, scene: this.current, pending: null };
      }

      if (decision.strength >= this.strong) return this.#switch(scene);

      if (this.pending === scene) this.count++;
      else {
        this.pending = scene;
        this.count = 1;
      }
      if (this.count >= this.confirm) return this.#switch(scene);
      return { changed: false, scene: this.current, pending: this.pending };
    }

    #switch(scene) {
      const changed = scene !== this.current;
      this.current = scene;
      this.pending = null;
      this.count = 0;
      return { changed, scene, pending: null };
    }
  }

  ZSD.Stabilizer = Stabilizer;
})(globalThis);
