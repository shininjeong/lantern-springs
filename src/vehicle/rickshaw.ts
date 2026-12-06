import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Input } from "../core/input";
import type { Template } from "../world/assets";
import { LAKE_Z, ROADS, STREAM_X, WATER_Y, distToSegment, groundHeight, streamWaterY, type V2 } from "../world/layout";

// 바퀴: 뒤 2개(보이는 큰 바퀴), 앞 2개(끄는 사람 발 위치, 안 보임 · 방향 바꿈)
const WHEELS: { x: number; y: number; z: number; r: number; front: boolean }[] = [
  { x: -0.3, y: -0.05, z: 0.75, r: 0.45, front: false },
  { x: -0.3, y: -0.05, z: -0.75, r: 0.45, front: false },
  { x: 1.75, y: -0.22, z: 0.45, r: 0.3, front: true },
  { x: 1.75, y: -0.22, z: -0.45, r: 0.3, front: true },
];
const CONNECT_Y = -0.05;
const REST = 0.35;
export const SEAT_LOCAL = new THREE.Vector3(-0.3, 0.55, 0); // 손님 앉는 곳
export const PULL_LOCAL = new THREE.Vector3(2.15, 0, 0); // 끄는 사람 서는 곳

// 인력거: 레이캐스트 차량 컨트롤러 (바퀴·서스펜션·옆미끄럼), 힘은 손잡이에서 끄는 방식
export class Rickshaw {
  body: RAPIER.RigidBody;
  vc: RAPIER.DynamicRayCastVehicleController;
  mesh: THREE.Group;
  wheels: THREE.Object3D[] = [];
  colliders: RAPIER.Collider[] = [];
  steer = 0;
  private flippedTime = 0;
  private deco: THREE.Object3D | null = null;
  // 인력거 종류별 작은 성능 차이 (1 = 기본)
  tune = { speed: 1, pull: 1, steer: 1 };

  constructor(physics: Physics, body: Template, wheel: Template, start: V2, yaw: number) {
    const world = physics.world;
    const y = groundHeight(start[0], start[1]) + 1.0;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start[0], y, start[1])
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setCanSleep(false)
        .setAngularDamping(1.0)
        .setLinearDamping(0.12)
        .setCcdEnabled(true),
    );
    this.colliders.push(
      world.createCollider(RAPIER.ColliderDesc.cuboid(1.0, 0.28, 0.65).setDensity(55).setTranslation(-0.2, 0.1, 0).setFriction(0.4), this.body),
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.7, 0.05, 0.55).setDensity(5).setTranslation(1.6, 0.0, 0).setFriction(0.4), this.body),
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.05, 0.4).setDensity(900).setTranslation(1.0, -0.3, 0), this.body),
    );
    this.vc = world.createVehicleController(this.body);
    for (const w of WHEELS) this.vc.addWheel({ x: w.x, y: w.y, z: w.z }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, REST, w.r);
    WHEELS.forEach((_, i) => {
      this.vc.setWheelSuspensionStiffness(i, 28);
      this.vc.setWheelFrictionSlip(i, 2.0);
      this.vc.setWheelMaxSuspensionTravel(i, 0.3);
      this.vc.setWheelSuspensionCompression(i, 3.5);
      this.vc.setWheelSuspensionRelaxation(i, 4.5);
      this.vc.setWheelSideFrictionStiffness(i, 1.2);
    });

    this.mesh = new THREE.Group();
    const bodyMesh = body.object.clone();
    this.mesh.add(bodyMesh);
    for (const w of WHEELS.filter((w) => !w.front)) {
      const wm = wheel.object.clone();
      wm.position.set(w.x, 0, w.z);
      this.mesh.add(wm);
      this.wheels.push(wm);
    }
  }

  get speed() {
    return this.vc.currentVehicleSpeed();
  }
  // 꾸미기 모양 바꾸기 (충돌·무게는 그대로)
  setDeco(tpl: Template | null) {
    if (this.deco) this.mesh.remove(this.deco);
    this.deco = tpl ? tpl.object.clone() : null;
    if (this.deco) this.mesh.add(this.deco);
  }

  get velocity() {
    const v = this.body.linvel();
    return new THREE.Vector3(v.x, v.y, v.z);
  }
  get position() {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }
  get quaternion() {
    const r = this.body.rotation();
    return new THREE.Quaternion(r.x, r.y, r.z, r.w);
  }
  // 앞(+x 로컬)이 향하는 땅 위 방향 각도 (0 = +z)
  get heading() {
    const f = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
    return Math.atan2(f.x, f.z);
  }
  get upright() {
    return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion).y;
  }
  toWorld(local: THREE.Vector3) {
    return local.clone().applyQuaternion(this.quaternion).add(this.position);
  }

  // 물리 한 칸: 끄는 힘·방향·브레이크
  step(dt: number, input: Input | null) {
    const sp = this.speed;
    let push = 0, brake = 0, steerTarget = 0;
    if (input) {
      const forward = input.move.y;
      // 달리기(Shift·조이스틱 끝까지): 최고 속도와 끄는 힘을 확실히 올림 (8.5 → 13.5 m/s)
      const maxF = (input.run ? 13.5 : 8.5) * this.tune.speed;
      const pull = 900 * (input.run ? 1.45 : 1) * this.tune.pull;
      if (forward > 0.05) push = pull * forward * Math.max(0, 1 - Math.max(0, sp) / maxF);
      else if (forward < -0.05) {
        if (sp > 0.6) brake = 6;
        else push = 500 * forward * Math.max(0, 1 - Math.max(0, -sp) / 3);
      } else brake = 1.5;
      const steerMax = (0.7 - Math.min(0.3, Math.abs(sp) * 0.025)) * this.tune.steer;
      steerTarget = -input.move.x * steerMax;
      // 제자리·천천히 돌기: 끄는 사람이 손잡이를 돌리듯 몸체를 직접 돌림 (빠를수록 약하게)
      const turn = input.move.x;
      const w = 1 - Math.min(1, Math.abs(sp) / 4);
      if (Math.abs(turn) > 0.1 && w > 0 && this.upright > 0.6) {
        const r = this.body.rotation();
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn * 1.7 * this.tune.steer * w * dt).multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
        this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        const v = this.body.linvel();
        const f = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        const along = v.x * f.x + v.z * f.z; // 돌린 방향으로 속도도 맞춤 (옆으로 미끄러지지 않게)
        this.body.setLinvel({ x: f.x * along, y: v.y, z: f.z * along }, true);
      }
    } else {
      brake = 4;
    }
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 8);
    WHEELS.forEach((w, i) => {
      this.vc.setWheelEngineForce(i, 0);
      this.vc.setWheelBrake(i, brake);
      if (w.front) this.vc.setWheelSteering(i, this.steer);
    });
    if (push !== 0 && this.upright > 0.5) {
      const f = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
      f.y = 0;
      f.normalize().multiplyScalar(push * dt);
      const c = this.body.worldCom();
      this.body.applyImpulseAtPoint({ x: f.x, y: 0, z: f.z }, c, true);
    }
    this.vc.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  }

  // 화면 동기화 + 뒤집힘 시간
  sync(dt: number) {
    this.mesh.position.copy(this.position);
    this.mesh.quaternion.copy(this.quaternion);
    const rear = WHEELS.filter((w) => !w.front);
    rear.forEach((w, i) => {
      const susp = this.vc.wheelSuspensionLength(i) ?? REST;
      this.wheels[i].position.set(w.x, CONNECT_Y - susp, w.z);
      this.wheels[i].rotation.z = -(this.vc.wheelRotation(i) ?? 0);
    });
    this.flippedTime = this.upright < 0.35 ? this.flippedTime + dt : 0;
  }

  get flipped() {
    return this.flippedTime > 1.2 || this.inWater;
  }

  // 호수나 개울 물속에 있음 → R 로 꺼내야 함
  get inWater() {
    const p = this.position;
    if (p.z > LAKE_Z + 2 && p.y < WATER_Y + 0.4) return true;
    return Math.abs(p.x - STREAM_X) < 5 && p.z < LAKE_Z && p.y < streamWaterY(p.z) + 1.5;
  }

  placeAt(at: V2, yaw: number) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body.setTranslation({ x: at[0], y: groundHeight(at[0], at[1]) + 0.9, z: at[1] }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flippedTime = 0;
  }

  // 가장 가까운 길 위에 똑바로 다시 세움
  resetToRoad() {
    const p = this.position;
    let best = { d: Infinity, x: p.x, z: p.z, yaw: this.heading };
    for (const road of ROADS) {
      for (let i = 0; i < road.length - 1; i++) {
        const a = road[i], b = road[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len2 = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / len2));
        const x = a[0] + dx * t, z = a[1] + dz * t;
        const d = distToSegment(p.x, p.z, a, b);
        if (d < best.d) {
          // 진행 방향 쪽을 보게 (현재 향한 쪽과 가까운 방향)
          let yaw = Math.atan2(dx, dz);
          const diff = Math.atan2(Math.sin(yaw - this.heading), Math.cos(yaw - this.heading));
          if (Math.abs(diff) > Math.PI / 2) yaw += Math.PI;
          best = { d, x, z, yaw };
        }
      }
    }
    // 차량 앞(+x)이 yaw 방향을 보도록: +x 를 (sin yaw, cos yaw) 로 → y축 회전 = yaw - π/2
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), best.yaw - Math.PI / 2);
    this.body.setTranslation({ x: best.x, y: groundHeight(best.x, best.z) + 1.2, z: best.z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flippedTime = 0;
  }
}
