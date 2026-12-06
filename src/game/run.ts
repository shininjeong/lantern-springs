import * as THREE from "three/webgpu";
import type { Physics } from "../core/physics";
import type { Sfx } from "../audio/sfx";
import { Minimap } from "../ui/minimap";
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
  minimap = new Minimap();
  arrow: THREE.Mesh;
  private play: Play;
  private sfx: Sfx;
  private lastPhase = 0;

  constructor(physics: Physics, tpl: Templates, village: VillageWorld, play: Play, sfx: Sfx, hooks: RunHooks = {}) {
    this.play = play;
    this.sfx = sfx;
    this.baths = new Baths(physics, tpl, village, play.scene);
    this.barrels = new Barrels(physics, tpl, play);
    this.barrels.onThrow = () => sfx.whoosh();
    this.guests = new Guests(physics, tpl, this.baths, play, play.scene, {
      onBoard: () => sfx.chime(),
      onServed: (n, b) => {
        sfx.bell();
        hooks.onServed?.(n, b);
      },
      onFinished: () => {
        play.running = false;
        sfx.fanfare(true);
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
          sfx.door();
          hooks.onDoor?.(!open);
        },
      };
    });

    // 목표 방향 화살표 (머리 위)
    const cone = new THREE.ConeGeometry(0.38, 1.1, 12);
    cone.rotateX(Math.PI / 2);
    this.arrow = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xff9a2e, emissiveIntensity: 1.6 }));
    this.arrow.visible = false;
    play.scene.add(this.arrow);

    play.onFrame.push((dt, t) => {
      this.baths.update(dt);
      this.guests.update(dt);
      this.renderStatus();
      this.guide(t);
      this.sounds();
    });
  }

  get totalMs() {
    return Math.round(this.guests.elapsedMs + this.play.penaltyMs);
  }

  start() {
    this.play.resetPositions();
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

  private guide(t: number) {
    const tgt = this.guests.target;
    const me = this.play.focus;
    const heading = this.play.driving ? this.play.rickshaw.heading : this.play.player.heading;
    this.minimap.draw(me, heading, tgt?.point ?? null, t);
    if (!tgt) {
      this.arrow.visible = false;
      return;
    }
    const dx = tgt.point.x - me.x, dz = tgt.point.z - me.z;
    const dist = Math.hypot(dx, dz);
    this.arrow.visible = dist > 7;
    this.arrow.position.set(me.x, me.y + (this.play.driving ? 4.2 : 2.9) + Math.sin(t * 3) * 0.12, me.z);
    this.arrow.rotation.set(0, Math.atan2(dx, dz), 0);
  }

  private sounds() {
    const P = this.play.player;
    const phase = Math.floor(P.walkPhaseValue / Math.PI);
    if (phase !== this.lastPhase && P.speed > 1) this.sfx.step();
    this.lastPhase = phase;
    this.sfx.setRattle(this.play.driving ? this.play.rickshaw.speed : 0);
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
