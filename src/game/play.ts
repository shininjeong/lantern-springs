import * as THREE from "three/webgpu";
import type { Game } from "./game";
import type { Physics } from "../core/physics";
import { Input } from "../core/input";
import { FollowCamera } from "../core/camera";
import type { Perk } from "./garage";
import { Player } from "../player/player";
import { PULL_LOCAL, Rickshaw } from "../vehicle/rickshaw";
import type { Templates } from "../world/assets";
import type { VillageWorld } from "../world/world";
import type { NightSky } from "../world/sky";
import { FERRY, groundHeight } from "../world/layout";

export interface Prompt {
  key: "E" | "F";
  label: string;
  run: () => void;
}

// 플레이 중인 모든 것(주인공·카메라·인력거·손님)을 매 프레임 움직임
export class Play {
  input: Input;
  cam: FollowCamera;
  player: Player;
  rickshaw: Rickshaw;
  driving = false;
  focus = new THREE.Vector3();
  penaltyMs = 0; // R 다시 세우기 벌점 (판 진행 중에만)
  running = false;
  perk: Perk = { speed: 1, pull: 1, steer: 1, bump: 1, reach: 1 }; // 지금 탄 인력거의 성능 차이
  extraPrompts: (() => Prompt | null)[] = []; // 문·나무통 등이 추가
  extraHints: ((touch: boolean) => string | null)[] = []; // 상황 안내 (예: 나무통에 막힘)
  onFixed: ((dt: number) => void)[] = [];
  onFrame: ((dt: number, t: number) => void)[] = [];
  private game: Game;
  private physics: Physics;
  private world: VillageWorld;
  private sky: NightSky;
  private lookIdle = 0;
  private waterWarned = false;
  private baseFov: number;

  constructor(game: Game, physics: Physics, tpl: Templates, world: VillageWorld, sky: NightSky) {
    this.game = game;
    this.physics = physics;
    this.world = world;
    this.sky = sky;
    this.input = new Input(game.renderer.domElement);
    this.cam = new FollowCamera(game.camera, groundHeight);
    this.baseFov = game.camera.fov;
    const start = new THREE.Vector3(FERRY.start[0] + 1.2, 0, FERRY.start[1] - 3.6);
    start.y = groundHeight(start.x, start.z);
    this.player = new Player(physics, tpl.porter, start);
    this.rickshaw = new Rickshaw(physics, tpl.rickshaw, tpl.wheel, FERRY.start, Math.PI / 2);
    game.scene.add(this.player.mesh, this.rickshaw.mesh);

    physics.onBeforeStep((dt) => this.fixedStep(dt));
    game.onUpdate((dt, t) => this.update(dt, t));
  }

  private fixedStep(dt: number) {
    if (this.driving) this.rickshaw.step(dt, this.input);
    else {
      this.rickshaw.step(dt, null);
      this.player.step(dt, this.input, this.cam);
    }
    for (const fn of this.onFixed) fn(dt);
  }

  // ---- 타기 / 내리기 ----
  mount() {
    this.driving = true;
    this.player.setOnFoot(false);
    this.game.hud.toast("인력거를 끌어요");
  }

  dismount() {
    const side = this.rickshaw.toWorld(new THREE.Vector3(2.2, 0, 1.3));
    const y = this.physics.groundAt(side.x, side.z, side.y + 3, this.rickshaw.body) ?? groundHeight(side.x, side.z);
    this.driving = false;
    this.player.teleport(new THREE.Vector3(side.x, y, side.z), this.rickshaw.heading);
    this.player.setOnFoot(true);
  }

  // 판 시작: 나루터로 되돌림
  resetPositions() {
    if (this.driving) this.dismount();
    this.rickshaw.placeAt(FERRY.start, Math.PI / 2);
    const start = new THREE.Vector3(FERRY.start[0] + 1.2, 0, FERRY.start[1] - 3.6);
    start.y = groundHeight(start.x, start.z);
    this.player.teleport(start, Math.PI);
    this.cam.yaw = 0;
    this.cam.pitch = 0.32;
  }

  // 손님 안내 후 나루터로 자동 귀환 (인력거를 끄는 상태로)
  returnToFerry() {
    this.rickshaw.placeAt(FERRY.start, Math.PI / 2);
    const p = this.pullPoint();
    this.player.teleport(new THREE.Vector3(p.x, groundHeight(p.x, p.z), p.z), Math.PI);
    if (!this.driving) {
      this.driving = true;
      this.player.setOnFoot(false);
    }
    this.cam.yaw = 0;
    this.game.hud.toast("나루터로 돌아왔어요! 다음 신령님이 기다려요", 2.6);
  }

  resetRickshaw() {
    this.rickshaw.resetToRoad();
    if (this.running) {
      this.penaltyMs += 5000;
      this.game.hud.toast("인력거를 다시 세웠어요 (+5초)");
    } else this.game.hud.toast("인력거를 다시 세웠어요");
    if (!this.driving) {
      const side = this.rickshaw.toWorld(new THREE.Vector3(2.2, 0, 1.3));
      this.player.teleport(new THREE.Vector3(side.x, groundHeight(side.x, side.z), side.z));
    }
  }

  get camera() {
    return this.game.camera;
  }
  get hud() {
    return this.game.hud;
  }
  get scene() {
    return this.game.scene;
  }

  pullPoint() {
    return this.rickshaw.toWorld(PULL_LOCAL);
  }

  // 지금 E·F 로 할 수 있는 일
  private prompts(): Prompt[] {
    const out: Prompt[] = [];
    if (this.driving) out.push({ key: "E", label: "내리기", run: () => this.dismount() });
    // 문 열기·나무통 같은 일이 먼저 (인력거를 문 앞에 세워도 E 가 문을 엶)
    for (const fn of this.extraPrompts) {
      const p = fn();
      if (p && !out.some((o) => o.key === p.key)) out.push(p);
    }
    if (!this.driving && !out.some((o) => o.key === "E") && this.player.feet.distanceTo(this.pullPoint()) < 2.3 && this.rickshaw.upright > 0.6) {
      out.push({ key: "E", label: "인력거 끌기", run: () => this.mount() });
    }
    return out;
  }

  private update(dt: number, t: number) {
    const input = this.input;
    input.update();
    const prompts = this.prompts();
    const e = prompts.find((p) => p.key === "E");
    const f = prompts.find((p) => p.key === "F");
    if (input.take("interact") && e) e.run();
    if (input.take("grab") && f) f.run();
    if (input.take("reset")) this.resetRickshaw();

    this.physics.update(dt);
    this.rickshaw.sync(dt);
    // 물에 빠지면 알림 (한 번)
    const wet = this.rickshaw.inWater;
    if (wet && !this.waterWarned) this.game.hud.toast(this.input.touchUI ? "물에 빠졌어요! ↺ 버튼으로 꺼내세요" : "물에 빠졌어요! R 을 눌러 꺼내세요", 5);
    this.waterWarned = wet;

    if (this.driving) {
      // 끄는 사람은 손잡이 앞에 서서 걸음
      const p = this.pullPoint();
      const gy = this.physics.groundAt(p.x, p.z, p.y + 2, this.rickshaw.body) ?? groundHeight(p.x, p.z);
      this.player.heading = this.rickshaw.heading;
      this.player.speed = Math.abs(this.rickshaw.speed);
      this.player.teleport(new THREE.Vector3(p.x, gy, p.z), this.rickshaw.heading);
      this.player.speed = Math.abs(this.rickshaw.speed);
      this.player.syncMesh(dt);
      this.focus.copy(this.rickshaw.position);
      this.cam.distance += (8.5 - this.cam.distance) * Math.min(1, dt * 2);
      this.lookIdle = input.lookDX || input.lookDY ? 0 : this.lookIdle + dt;
      if (this.lookIdle > 1 && Math.abs(this.rickshaw.speed) > 1.5) {
        const h = this.rickshaw.heading + (this.rickshaw.speed < 0 ? Math.PI : 0);
        this.cam.followHeading(h + Math.PI, dt, 1.8);
      }
    } else {
      this.player.syncMesh(dt);
      this.focus.copy(this.player.feet);
      this.cam.distance += (6.5 - this.cam.distance) * Math.min(1, dt * 2);
    }
    if (!input.enabled) this.cam.yaw += dt * 0.06;
    this.cam.update(dt, this.focus, input);
    // 빨리 달릴수록 화면이 살짝 넓어져 속도감이 남 (기본 시야각 + 최대 9도)
    const cam = this.game.camera;
    const fast = this.driving ? Math.max(0, Math.abs(this.rickshaw.speed) - 7) / 5 : 0;
    const fov = this.baseFov + Math.min(1, fast) * 9;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
    this.world.update(t);
    this.sky.update(dt, this.focus);
    for (const fn of this.onFrame) fn(dt, t);

    // 안내 문구와 터치 버튼
    const hints: string[] = [];
    const touch = !!input.touchUI;
    if (e) hints.push(touch ? e.label : `E ${e.label}`);
    if (f) hints.push(touch ? f.label : `F ${f.label}`);
    if (this.rickshaw.flipped) hints.push(this.rickshaw.inWater ? (touch ? "물에 빠졌어요! ↺ 버튼으로 꺼내기" : "물에 빠졌어요! R 로 꺼내기") : touch ? "↺ 버튼으로 다시 세우기" : "R 인력거 다시 세우기");
    for (const fn of this.extraHints) {
      const h = fn(touch);
      if (h) hints.unshift(h);
    }
    if (!hints.length) hints.push(this.driving ? "W/S 끌기·멈추기 · A/D 방향 · Shift 빨리" : "WASD 이동 · Shift 달리기 · 마우스 드래그로 둘러보기");
    const showHint = input.enabled && (!input.touchUI || !!e || !!f || this.rickshaw.flipped || hints.length > 1);
    this.game.hud.setHint(showHint ? hints.join(" · ") : "");
    if (input.touchUI) input.touchUI.style.display = input.enabled ? "" : "none";
    input.setButtonLabel("interact", e ? e.label : null);
    input.setButtonLabel("grab", f ? f.label : null);
    input.endFrame();
  }
}
