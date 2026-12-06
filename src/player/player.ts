import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Input } from "../core/input";
import type { FollowCamera } from "../core/camera";
import type { Template } from "../world/assets";

const HALF_H = 0.55;
const RADIUS = 0.32;
const CENTER = HALF_H + RADIUS; // 발에서 몸 중심까지

// 주인공: 캐릭터 컨트롤러로 걷기 (언덕·계단 오르기, 벽 미끄러짐)
export class Player {
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
  heading = Math.PI; // 몸이 향한 방향 (0 = +z)
  onFoot = true;
  speed = 0;
  private vy = 0;
  private walkPhase = 0;

  constructor(physics: Physics, tpl: Template, start: THREE.Vector3) {
    const world = physics.world;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y + CENTER + 0.05, start.z),
    );
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF_H, RADIUS).setFriction(0.2), this.body);
    const cc = world.createCharacterController(0.04);
    cc.setUp({ x: 0, y: 1, z: 0 });
    cc.enableAutostep(0.45, 0.25, true);
    cc.enableSnapToGround(0.45);
    cc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    cc.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    cc.setApplyImpulsesToDynamicBodies(true);
    cc.setCharacterMass(65);
    this.controller = cc;
    this.mesh = tpl.object.clone();
    this.syncMesh(0);
  }

  get walkPhaseValue() {
    return this.walkPhase;
  }

  get feet() {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y - CENTER, t.z);
  }

  // 물리 한 칸마다 이동 계산
  step(dt: number, input: Input, cam: FollowCamera) {
    if (!this.onFoot) return;
    const f = cam.forward();
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const dir = f.multiplyScalar(input.move.y).add(r.multiplyScalar(input.move.x));
    const want = dir.lengthSq() > 0.0001;
    const target = want ? (input.run ? 7 : 4.2) * Math.min(1, dir.length()) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    if (want) {
      dir.normalize();
      const h = Math.atan2(dir.x, dir.z);
      let d = h - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * 12);
    }
    const grounded = this.controller.computedGrounded();
    this.vy = grounded ? -1 : Math.max(this.vy - 20 * dt, -30);
    const move = { x: Math.sin(this.heading) * this.speed * dt, y: this.vy * dt, z: Math.cos(this.heading) * this.speed * dt };
    if (!want && this.speed < 0.05) {
      move.x = 0;
      move.z = 0;
    }
    this.controller.computeColliderMovement(this.collider, move, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = this.controller.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    // 경계 밖으로 떨어지면 되돌림
    if (t.y < -20) this.teleport(new THREE.Vector3(0, 2, 80));
  }

  syncMesh(dt: number) {
    const f = this.feet;
    this.walkPhase += dt * this.speed * 2.2;
    const bob = this.onFoot ? Math.abs(Math.sin(this.walkPhase)) * 0.06 * Math.min(1, this.speed / 4) : 0;
    this.mesh.position.set(f.x, f.y + bob, f.z);
    this.mesh.rotation.set(0, this.heading, Math.sin(this.walkPhase) * 0.03 * Math.min(1, this.speed / 4));
  }

  teleport(feet: THREE.Vector3, heading?: number) {
    this.body.setTranslation({ x: feet.x, y: feet.y + CENTER + 0.05, z: feet.z }, true);
    this.body.setNextKinematicTranslation({ x: feet.x, y: feet.y + CENTER + 0.05, z: feet.z });
    if (heading !== undefined) this.heading = heading;
    this.vy = 0;
    this.speed = 0;
  }

  // 인력거를 끌 때는 몸 충돌을 끔
  setOnFoot(on: boolean) {
    this.onFoot = on;
    this.collider.setEnabled(on);
    if (!on) this.speed = 0;
  }
}
