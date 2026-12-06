import { isMobile } from "../lib/quality";
import { isTyping } from "../game/game";

export type Action = "interact" | "grab" | "reset";

// 키보드·마우스·터치 입력을 한곳에 모음
export class Input {
  move = { x: 0, y: 0 }; // x: 오른쪽+, y: 앞+
  run = false;
  lookDX = 0; // 이번 프레임 카메라 회전량(px)
  lookDY = 0;
  private keys = new Set<string>();
  private pressed = new Set<Action>();
  private stick = { x: 0, y: 0, active: false };
  private virtual: { x: number; y: number } | null = null;
  enabled = true;
  touchUI: HTMLElement | null = null;
  private buttons: Partial<Record<Action, HTMLButtonElement>> = {};

  constructor(canvas: HTMLElement) {
    addEventListener("keydown", (e) => {
      if (isTyping(e)) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === "KeyE") this.pressed.add("interact");
      if (e.code === "KeyF") this.pressed.add("grab");
      if (e.code === "KeyR") this.pressed.add("reset");
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());

    // 마우스 드래그로 카메라
    let dragging = false;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") {
        dragging = true;
        canvas.setPointerCapture(e.pointerId);
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (dragging && e.pointerType === "mouse") {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
    });
    canvas.addEventListener("pointerup", () => (dragging = false));

    if (isMobile || new URLSearchParams(location.search).get("touch") === "1") this.buildTouch();
  }

  // 한 번 누름 (꺼내면 사라짐)
  take(a: Action) {
    const had = this.pressed.has(a);
    this.pressed.delete(a);
    return had;
  }

  // 매 프레임 이동 값 계산
  update() {
    if (!this.enabled) {
      this.move.x = this.move.y = 0;
      this.run = false;
      this.pressed.clear();
      return;
    }
    let x = 0, y = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    this.run = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    if (this.stick.active) {
      x = this.stick.x;
      y = this.stick.y;
      this.run = Math.hypot(x, y) > 0.92;
    }
    if (this.virtual) {
      x = this.virtual.x;
      y = this.virtual.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.move.x = x;
    this.move.y = y;
  }

  endFrame() {
    this.lookDX = this.lookDY = 0;
  }

  // 자동 확인용 가상 입력
  setVirtual(v: { x: number; y: number } | null) {
    this.virtual = v;
  }
  press(a: Action) {
    this.pressed.add(a);
  }

  setButtonLabel(a: Action, label: string | null) {
    const b = this.buttons[a];
    if (!b) return;
    b.style.display = label ? "" : "none";
    if (label) b.textContent = label;
  }

  // ---- 터치: 왼쪽 조이스틱, 오른쪽 드래그 = 카메라, 버튼 ----
  private buildTouch() {
    const ui = document.createElement("div");
    ui.className = "touch";
    ui.innerHTML = `<div class="stick"><i></i></div><div class="touch-buttons"></div>`;
    document.body.appendChild(ui);
    this.touchUI = ui;
    const stick = ui.querySelector<HTMLElement>(".stick")!;
    const knob = stick.querySelector<HTMLElement>("i")!;
    const btnWrap = ui.querySelector<HTMLElement>(".touch-buttons")!;
    const mk = (a: Action, label: string) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        this.pressed.add(a);
      });
      btnWrap.appendChild(b);
      this.buttons[a] = b;
    };
    mk("interact", "타기");
    mk("grab", "잡기");
    mk("reset", "↺");

    let stickId = -1;
    let lookId = -1;
    let cx = 0, cy = 0, lx = 0, ly = 0;
    const R = 55;
    ui.addEventListener("pointerdown", (e) => {
      if (e.clientX < innerWidth * 0.45 && stickId < 0) {
        stickId = e.pointerId;
        const r = stick.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        this.stick.active = true;
        moveStick(e.clientX, e.clientY);
      } else if (lookId < 0) {
        lookId = e.pointerId;
        lx = e.clientX;
        ly = e.clientY;
      }
    });
    const moveStick = (px: number, py: number) => {
      let dx = px - cx, dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx = (dx / d) * R;
        dy = (dy / d) * R;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.stick.x = dx / R;
      this.stick.y = -dy / R;
    };
    ui.addEventListener("pointermove", (e) => {
      if (e.pointerId === stickId) moveStick(e.clientX, e.clientY);
      if (e.pointerId === lookId) {
        this.lookDX += (e.clientX - lx) * 1.4;
        this.lookDY += (e.clientY - ly) * 1.4;
        lx = e.clientX;
        ly = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === stickId) {
        stickId = -1;
        this.stick = { x: 0, y: 0, active: false };
        knob.style.transform = "";
      }
      if (e.pointerId === lookId) lookId = -1;
    };
    ui.addEventListener("pointerup", end);
    ui.addEventListener("pointercancel", end);
  }
}
