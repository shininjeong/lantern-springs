import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Templates } from "../world/assets";
import { BARREL_SPOTS, groundHeight } from "../world/layout";
import type { Play } from "./play";

interface Barrel {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  home: THREE.Vector3;
}

const HALF_H = 0.45;
const RADIUS = 0.43;

// 길을 막는 나무통: 강체 + CCD (빨리 던져도 얇은 벽을 뚫지 않음)
export class Barrels {
  list: Barrel[] = [];
  held: Barrel | null = null;
  onThrow?: () => void;
  private world: RAPIER.World;
  blocked = false; // 인력거가 나무통에 막혀 있음
  private stuckTime = 0;
  private lastToast = -99;
  private play: Play;

  constructor(physics: Physics, tpl: Templates, play: Play) {
    this.play = play;
    const world = physics.world;
    this.world = world;
    for (const s of BARREL_SPOTS) {
      const len = Math.hypot(s.dir[0], s.dir[1]);
      const ax = s.dir[0] / len, az = s.dir[1] / len;
      for (const k of [-1.8, -0.6, 0.6, 1.8]) {
        const x = s.at[0] + ax * k, z = s.at[1] + az * k;
        const home = new THREE.Vector3(x, groundHeight(x, z) + HALF_H + 0.02, z);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.3),
        );
        world.createCollider(RAPIER.ColliderDesc.cylinder(HALF_H, RADIUS).setDensity(230).setFriction(1.0).setRestitution(0.15), body);
        const mesh = tpl.barrel.object.clone();
        play.scene.add(mesh);
        this.list.push({ body, mesh, home });
      }
    }

    play.extraPrompts.push(() => {
      // 인력거를 끄는 중: 앞에 나무통이 있으면 내리지 않고 F 한 번으로 길 밖으로 밀어냄
      if (play.driving) return this.ahead().length ? { key: "F", label: "나무통 치우기", run: () => this.sweep() } : null;
      if (this.held) return { key: "F", label: "나무통 던지기", run: () => this.throwHeld() };
      const b = this.nearest(play.player.feet, 1.9);
      return b ? { key: "F", label: "나무통 잡기", run: () => this.grab(b) } : null;
    });
    play.onFixed.push(() => this.carry());
    play.onFrame.push((dt, t) => {
      this.sync();
      this.checkBlocked(dt, t);
    });
    play.extraHints.push((touch) =>
      this.blocked ? (touch ? "나무통이 길을 막았어요! [나무통 치우기] 버튼을 누르세요" : "나무통이 길을 막았어요! F 로 치우세요") : null,
    );
  }

  // 인력거 앞 가까운 나무통들
  private ahead() {
    const R = this.play.rickshaw;
    const front = R.toWorld(new THREE.Vector3(2.4, 0, 0));
    return this.list.filter((b) => {
      if (b === this.held) return false;
      const p = b.body.translation();
      return Math.hypot(p.x - front.x, p.z - front.z) < 4.2 && Math.abs(p.y - front.y) < 2.5;
    });
  }

  // 앞 나무통을 양옆으로 걷어 냄 (인력거 앞 방향 기준 왼쪽 것은 왼쪽, 오른쪽 것은 오른쪽으로)
  sweep() {
    const R = this.play.rickshaw;
    const h = R.heading;
    const fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const c = R.position;
    const list = this.ahead();
    for (const b of list) {
      const p = b.body.translation();
      const rel = new THREE.Vector3(p.x - c.x, 0, p.z - c.z);
      const off = rel.dot(side);
      const dir = off >= 0 ? 1 : -1;
      const v = side.clone().multiplyScalar(dir * (13 + Math.random() * 2)).addScaledVector(fwd, 0.5);
      const lift = 5 + Math.max(0, 2.2 - Math.abs(off)) * 2.5; // 안쪽 통은 더 높이 → 바깥 통에 걸리지 않고 넘어감
      // 비탈에서 굴러 길로 되돌아오지 않게: 치운 통은 금방 멈추도록 감쇠를 키움 (판을 새로 시작하면 원래대로)
      b.body.setLinearDamping(0.5);
      b.body.setAngularDamping(4);
      b.body.setLinvel({ x: v.x, y: lift, z: v.z }, true);
      b.body.setAngvel({ x: Math.random() * 6 - 3, y: 0, z: Math.random() * 6 - 3 }, true);
    }
    this.stuckTime = 0;
    this.blocked = false;
    if (list.length) {
      this.onThrow?.();
      this.play.hud.toast(`나무통 ${list.length}개를 치웠어요!`, 1.6);
    }
  }

  nearest(p: THREE.Vector3, max: number) {
    let best: Barrel | null = null, bd = max;
    for (const b of this.list) {
      const t = b.body.translation();
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d < bd && Math.abs(t.y - (p.y + 0.5)) < 1.5) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private carryPoint() {
    const P = this.play.player;
    const f = P.feet;
    return new THREE.Vector3(f.x + Math.sin(P.heading) * 1.0, f.y + 1.45, f.z + Math.cos(P.heading) * 1.0);
  }

  grab(b: Barrel) {
    this.held = b;
    b.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    b.body.collider(0).setSensor(true); // 드는 동안은 아무것도 밀지 않음 (인력거가 튕겨 나가지 않게)
  }

  throwHeld() {
    const b = this.held;
    if (!b) return;
    this.held = null;
    const P = this.play.player;
    const c = this.carryPoint();
    // 놓는 자리가 인력거·벽과 겹치면 겹치지 않을 때까지 위로 올려서 던짐
    const world = this.world;
    const ball = new RAPIER.Ball(RADIUS + 0.05);
    for (let i = 0; i < 6; i++) {
      let hit = false;
      world.intersectionsWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, ball, () => ((hit = true), false), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, b.body);
      if (!hit) break;
      c.y += 0.5;
    }
    b.body.setTranslation(c, true);
    b.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.body.collider(0).setSensor(false);
    b.body.setAngularDamping(2.5); // 던진 통도 비탈에서 길로 굴러 내려오지 않게
    const sp = 11;
    b.body.setLinvel({ x: Math.sin(P.heading) * sp, y: 4.5, z: Math.cos(P.heading) * sp }, true);
    b.body.setAngvel({ x: Math.cos(P.heading) * 6, y: 0, z: -Math.sin(P.heading) * 6 }, true);
    this.onThrow?.();
  }

  // 들고 있는 동안 주인공 앞에 붙임. 인력거를 끌기 시작하면 내려놓음.
  private carry() {
    const b = this.held;
    if (!b) return;
    if (this.play.driving) {
      this.held = null;
      b.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      b.body.collider(0).setSensor(false);
      return;
    }
    const c = this.carryPoint();
    b.body.setNextKinematicTranslation(c);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, this.play.player.heading, 0, "YXZ"));
    b.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }

  // 끌고 있는데 앞에 나무통이 있고 거의 못 움직이면 → 안내
  private checkBlocked(dt: number, t: number) {
    const P = this.play;
    const R = P.rickshaw;
    const front = R.toWorld(new THREE.Vector3(2.2, 0, 0));
    const near = this.list.some((b) => {
      const p = b.body.translation();
      return Math.hypot(p.x - front.x, p.z - front.z) < 2.4;
    });
    const pushing = P.driving && P.input.move.y > 0.3 && Math.abs(R.speed) < 1.5;
    if (!near) this.stuckTime = 0;
    else if (pushing) this.stuckTime += dt;
    this.blocked = near && this.stuckTime > 0.5;
    if (this.blocked && t - this.lastToast > 10) {
      this.lastToast = t;
      P.hud.toast(P.input.touchUI ? "나무통이 길을 막았어요! [나무통 치우기] 버튼을 누르면 한 번에 치워요" : "나무통이 길을 막았어요! F 를 누르면 한 번에 치워요", 4);
    }
    if (!P.driving && !this.held && this.blocked) this.blocked = this.nearest(P.player.feet, 6) !== null;
  }

  private sync() {
    for (const b of this.list) {
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (t.y < -30) this.resetOne(b); // 맵 밖으로 떨어짐
    }
  }

  private resetOne(b: Barrel) {
    b.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.body.collider(0).setSensor(false);
    b.body.setTranslation(b.home, true);
    b.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setLinearDamping(0.05);
    b.body.setAngularDamping(0.3);
  }

  resetAll() {
    this.held = null;
    for (const b of this.list) this.resetOne(b);
  }
}
