import type { Backend } from "../core/renderer";
import type { Quality } from "../lib/quality";

// 왼쪽 위: 렌더러 · FPS · 품질 / 가운데 위: 시간·손님·목표 / 아래: 조작 힌트 / 알림
export class Hud {
  readonly root = document.createElement("div");
  private stats = el("div", "hud-stats");
  private status = el("div", "hud-status");
  private hint = el("div", "hud-hint");
  private toastEl = el("div", "hud-toast");
  private toastTimer = 0;
  private frames = 0;
  private acc = 0;
  fps = 0;
  private backend: Backend;
  private quality: Quality;

  constructor(backend: Backend, quality: Quality) {
    this.backend = backend;
    this.quality = quality;
    this.root.className = "hud";
    this.root.append(this.stats, this.status, this.hint, this.toastEl);
    document.body.appendChild(this.root);
    this.setHint("");
    this.renderStats();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.renderStats();
  }

  // 매 프레임 호출. 0.5초마다 FPS 갱신.
  tick(dt: number) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
      this.renderStats();
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove("show");
    }
  }

  setStatus(html: string) {
    if (this.status.innerHTML !== html) this.status.innerHTML = html;
  }

  setHint(text: string) {
    if (this.hint.textContent !== text) this.hint.textContent = text;
    this.hint.style.display = text ? "" : "none";
  }

  toast(text: string, seconds = 2.2) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add("show");
    this.toastTimer = seconds;
  }

  private renderStats() {
    const name = this.backend === "webgpu" ? "WebGPU" : "WebGL2";
    this.stats.textContent = `${name} · ${this.fps} fps · 품질 ${this.quality}`;
  }
}

function el(tag: string, className: string) {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}
