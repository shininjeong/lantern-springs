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
import { Lanterns, LANTERN_BONUS_MS, LANTERN_COUNT } from "./lanterns";
import { Effects } from "./effects";
import { BATHS, type BathId } from "../world/layout";
import { GODS } from "../world/gods";
import { garage, type Skin } from "./garage";

export interface RunResult {
  totalMs: number; // 실제 걸린 시간 (서버가 검사)
  lanterns: number;
  scoreMs: number; // 랭킹 기록 = 실제 시간 - 등불 × 1초
  stars: number; // 5~15
  tips: number;
}

export interface RunHooks {
  onServed?: (count: number, bath: BathId) => void;
  onFinished?: (result: RunResult) => void;
  onDoor?: (open: boolean) => void;
}

// 한 판: 타이머 + 손님 + 탕 문. 화면 위쪽 상태 표시도 여기서.
export class Run {
  baths: Baths;
  guests: Guests;
  barrels: Barrels;
  lanterns: Lanterns;
  effects: Effects;
  minimap = new Minimap();
  arrow: THREE.Mesh;
  private play: Play;
  private sfx: Sfx;
  private lastPhase = 0;
  private returnTimer = 0; // 안내 완료 뒤 나루터로 돌아가기까지 남은 시간
  private tpl: Templates;
  private skin: Skin = garage.selected;
  private trailAcc = 0;

  constructor(physics: Physics, tpl: Templates, village: VillageWorld, play: Play, sfx: Sfx, hooks: RunHooks = {}) {
    this.play = play;
    this.sfx = sfx;
    this.tpl = tpl;
    this.setSkin(garage.selected);
    this.baths = new Baths(physics, tpl, village, play.scene);
    this.barrels = new Barrels(physics, tpl, play);
    this.barrels.onThrow = () => sfx.whoosh();
    this.effects = new Effects(play.scene);
    this.effects.onBoom = () => sfx.boom();
    this.lanterns = new Lanterns(tpl, play);
    this.lanterns.onCollect = (pos, n) => {
      sfx.pickup();
      this.effects.pop(pos);
      play.hud.toast(`🏮 등불 ${n}/${LANTERN_COUNT} · 기록 -${n}초`, 1.4);
    };
    this.guests = new Guests(physics, tpl, this.baths, play, play.scene, {
      onBoard: () => sfx.chime(),
      onBump: () => sfx.bump(),
      onServed: (n, b, stars, pos) => {
        sfx.bell();
        this.effects.welcome(pos, stars);
        if (n < 5) this.returnTimer = 2.2;
        hooks.onServed?.(n, b);
      },
      onFinished: () => {
        play.running = false;
        sfx.fanfare(true);
        sfx.stopBgm();
        // 카메라를 살짝 하늘로 들고, 보는 쪽 하늘에 불꽃
        play.cam.pitch = -0.1;
        const cam = play.camera;
        const fwd = new THREE.Vector3();
        cam.getWorldDirection(fwd);
        fwd.y = 0;
        fwd.normalize();
        this.effects.fireworks(cam.position.clone().addScaledVector(fwd, 34).setY(cam.position.y - 4));
        hooks.onFinished?.(this.result);
      },
    });

    // 문 열기: 걸어 다닐 때, 손님이 그 탕 문 앞에 와 있을 때만 E (그 밖엔 E = 인력거 끌기)
    play.extraPrompts.push(() => {
      if (play.driving) return null;
      const g = this.guests.current;
      if (!g || !["alighting", "atDoor", "entering"].includes(g.state)) return null;
      const id = this.baths.nearestDoor(play.player.feet, 3.4);
      if (id !== g.bath || this.baths.isOpen(id)) return null;
      return {
        key: "E",
        label: `${BATHS[id].name} 문 열기`,
        run: () => {
          this.baths.open(id);
          sfx.door();
          hooks.onDoor?.(true);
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
      if (this.returnTimer > 0) {
        this.returnTimer -= dt;
        if (this.returnTimer <= 0 && this.guests.active && !this.guests.finished) play.returnToFerry();
      }
      this.baths.update(dt);
      this.guests.update(dt);
      this.lanterns.update(dt, t);
      this.trail(dt);
      this.effects.update(dt);
      this.renderStatus();
      this.guide(t);
      this.sounds();
    });
  }

  setSkin(skin: Skin) {
    this.skin = skin;
    this.play.rickshaw.setDeco(skin.deco ? this.tpl[skin.deco] : null);
    const k = skin.perk;
    this.play.rickshaw.tune = { speed: k.speed, pull: k.pull, steer: k.steer };
    this.play.perk = k;
  }

  // 꾸민 인력거가 달릴 때 지나간 자리에 불티·꽃잎·금빛
  private trail(dt: number) {
    const s = this.skin;
    const R = this.play.rickshaw;
    if (!s.trail || Math.abs(R.speed) < 2) return;
    this.trailAcc += dt * 22;
    while (this.trailAcc >= 1) {
      this.trailAcc--;
      const p = R.toWorld(new THREE.Vector3(-1.0, 1.2 + Math.random() * 0.7, (Math.random() - 0.5) * 1.2));
      const o = s.trailKind === "petal" ? { life: 1.6, size: 0.06, gravity: 0.5 } : s.trailKind === "ember" ? { life: 0.9, size: 0.05, gravity: -0.8 } : { life: 1.1, size: 0.055, gravity: 0 };
      this.effects.burst(p, s.trail, 1, 0.7, o);
    }
  }

  get totalMs() {
    return Math.round(this.guests.elapsedMs + this.play.penaltyMs);
  }

  get result(): RunResult {
    const totalMs = this.totalMs;
    const lanterns = this.lanterns.collected;
    return { totalMs, lanterns, scoreMs: totalMs - lanterns * LANTERN_BONUS_MS, stars: this.guests.totalStars, tips: this.guests.tips };
  }

  start() {
    this.returnTimer = 0;
    this.play.resetPositions();
    this.play.penaltyMs = 0;
    this.play.running = true;
    for (const id of Object.keys(BATHS) as BathId[]) this.baths.close(id);
    this.barrels.resetAll();
    this.lanterns.reset();
    this.guests.start();
    this.sfx.startBgm();
  }

  stop() {
    this.play.running = false;
    this.guests.stop();
    this.sfx.stopBgm();
    this.play.hud.setStatus("");
  }

  private guide(t: number) {
    const tgt = this.guests.target;
    const me = this.play.focus;
    const heading = this.play.driving ? this.play.rickshaw.heading : this.play.player.heading;
    this.minimap.draw(me, heading, tgt?.point ?? null, t, this.lanterns.remaining);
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
    const n = Math.min(this.guests.served + 1, GODS.length);
    const lan = this.lanterns.collected;
    this.play.hud.setStatus(
      `⏱ <b>${formatMs(this.totalMs)}</b>${lan ? ` · 🏮 <b>-${lan}초</b>` : ""} · 신령 <b>${this.guests.finished ? 5 : n}/5</b>${tgt ? ` · ${tgt.label}` : ""}`,
    );
  }
}

export function formatMs(ms: number) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const d = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${d}`;
}
