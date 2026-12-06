import type { Physics } from "../core/physics";
import type { Templates } from "../world/assets";
import type { VillageWorld } from "../world/world";
import type { Play } from "./play";
import { Baths } from "./baths";
import { Guests } from "./guests";
import { Barrels } from "./barrels";
import { BATHS, GUEST_ORDER, type BathId } from "../world/layout";

export interface RunHooks {
  onServed?: (count: number, bath: BathId) => void;
  onFinished?: (totalMs: number) => void;
  onDoor?: (open: boolean) => void;
}

// 한 판: 타이머 + 손님 + 탕 문. 화면 위쪽 상태 표시도 여기서.
export class Run {
  baths: Baths;
  guests: Guests;
  barrels: Barrels;
  private play: Play;

  constructor(physics: Physics, tpl: Templates, village: VillageWorld, play: Play, hooks: RunHooks = {}) {
    this.play = play;
    this.baths = new Baths(physics, tpl, village, play.scene);
    this.barrels = new Barrels(physics, tpl, play);
    this.guests = new Guests(physics, tpl, this.baths, play, play.scene, {
      onServed: (n, b) => hooks.onServed?.(n, b),
      onFinished: () => {
        play.running = false;
        hooks.onFinished?.(this.totalMs);
      },
    });

    // 문 열기 (걸어 다닐 때, 문 근처에서 E)
    play.extraPrompts.push(() => {
      if (play.driving) return null;
      const id = this.baths.nearestDoor(play.player.feet, 3.2);
      if (!id) return null;
      const open = this.baths.isOpen(id);
      return {
        key: "E",
        label: open ? `${BATHS[id].name} 문 닫기` : `${BATHS[id].name} 문 열기`,
        run: () => {
          if (open) this.baths.close(id);
          else this.baths.open(id);
          hooks.onDoor?.(!open);
        },
      };
    });

    play.onFrame.push((dt) => {
      this.baths.update(dt);
      this.guests.update(dt);
      this.renderStatus();
    });
  }

  get totalMs() {
    return Math.round(this.guests.elapsedMs + this.play.penaltyMs);
  }

  start() {
    this.play.penaltyMs = 0;
    this.play.running = true;
    for (const id of Object.keys(BATHS) as BathId[]) this.baths.close(id);
    this.barrels.resetAll();
    this.guests.start();
  }

  stop() {
    this.play.running = false;
    this.guests.stop();
    this.play.hud.setStatus("");
  }

  private renderStatus() {
    if (!this.guests.active) return;
    const tgt = this.guests.target;
    const n = Math.min(this.guests.served + 1, GUEST_ORDER.length);
    this.play.hud.setStatus(
      `⏱ <b>${formatMs(this.totalMs)}</b> · 손님 <b>${this.guests.finished ? 5 : n}/5</b>${tgt ? ` · ${tgt.label}` : ""}`,
    );
  }
}

export function formatMs(ms: number) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const d = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${d}`;
}
