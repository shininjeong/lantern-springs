import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Templates } from "../world/assets";
import type { VillageWorld } from "../world/world";
import { BATHS, FERRY, groundHeight, type BathId } from "../world/layout";

const OPEN_ANGLE = 1.6;
const DOOR_HINGE_LOCAL = new THREE.Vector3(-0.9, 0.3, 3.85);

export interface Door {
  bath: BathId;
  body: RAPIER.RigidBody;
  frame: RAPIER.RigidBody;
  joint: RAPIER.RevoluteImpulseJoint;
  mesh: THREE.Object3D;
  center: THREE.Vector3; // 문 가운데 (상호작용 거리 계산)
  openTimer: number;
}

export interface BathZones {
  drop: RAPIER.Collider; // 하차 구역 (센서)
  entry: RAPIER.Collider; // 탕 안 입장 구역 (센서)
  doorFront: THREE.Vector3; // 손님이 문 앞에서 기다리는 곳
  inside: THREE.Vector3; // 손님이 걸어 들어갈 곳
}

const sensor = (desc: RAPIER.ColliderDesc) =>
  desc.setSensor(true).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL);

// 탕 문(경첩 관절)과 감지 구역(센서)
export class Baths {
  doors = {} as Record<BathId, Door>;
  zones = {} as Record<BathId, BathZones>;
  pickup: RAPIER.Collider;
  private world: RAPIER.World;

  constructor(physics: Physics, tpl: Templates, village: VillageWorld, scene: THREE.Object3D) {
    const world = physics.world;
    this.world = world;
    const up = new THREE.Vector3(0, 1, 0);

    // 나루터 승차 구역
    const pb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const py = groundHeight(FERRY.pickup[0], FERRY.pickup[1]);
    this.pickup = world.createCollider(sensor(RAPIER.ColliderDesc.cuboid(4.5, 2, 5).setTranslation(FERRY.pickup[0], py + 1, FERRY.pickup[1])), pb);

    for (const site of Object.values(BATHS)) {
      const place = village.baths[site.id];
      const q = new THREE.Quaternion().setFromAxisAngle(up, place.yaw);
      const toWorld = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(place.position);

      // 경첩 프레임(고정) + 문짝(움직임) + 회전 관절
      const hinge = toWorld(DOOR_HINGE_LOCAL);
      const frame = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(hinge.x, hinge.y, hinge.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(hinge.x, hinge.y, hinge.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setAngularDamping(2.5)
          .setCanSleep(false),
      );
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 1.16, 0.05).setTranslation(0.9, 1.18, 0).setDensity(12), body);
      const jd = RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
      const joint = world.createImpulseJoint(jd, frame, body, true) as RAPIER.RevoluteImpulseJoint;
      joint.setLimits(0, 1.75);
      joint.configureMotorPosition(0, 40, 8); // 약한 용수철: 밀면 열리고 저절로 닫힘
      const mesh = tpl.door.object.clone();
      scene.add(mesh);
      this.doors[site.id] = { bath: site.id, body, frame, joint, mesh, center: toWorld(new THREE.Vector3(0, 1.4, 3.85)), openTimer: 0 };

      // 하차 구역 / 입장 구역
      // 하차 구역: 탕 건물 바로 앞부터 길 끝(하차 지점) 너머까지 넓게 → 문 앞까지 끌고 와도 손님이 내림
      const db = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const front = toWorld(new THREE.Vector3(0, 0, 4.6));
      const dropPt = new THREE.Vector3(site.drop[0], 0, site.drop[1]);
      const mid = front.clone().add(dropPt).multiplyScalar(0.5);
      const halfLen = front.distanceTo(new THREE.Vector3(dropPt.x, front.y, dropPt.z)) / 2 + 4;
      const dy = Math.max(groundHeight(site.drop[0], site.drop[1]), place.position.y);
      const drop = world.createCollider(
        sensor(RAPIER.ColliderDesc.cuboid(5.5, 3, halfLen).setTranslation(mid.x, dy + 1, mid.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })),
        db,
      );
      const entryPos = toWorld(new THREE.Vector3(0, 1.2, 0.2));
      const entry = world.createCollider(
        sensor(RAPIER.ColliderDesc.cuboid(2.6, 1, 1.4).setTranslation(entryPos.x, entryPos.y, entryPos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })),
        db,
      );
      this.zones[site.id] = {
        drop,
        entry,
        doorFront: toWorld(new THREE.Vector3(0.1, 0.3, 5.6)),
        inside: toWorld(new THREE.Vector3(0.1, 0.3, -0.2)),
      };
    }
  }

  // 문이 열린 각도 (0 = 닫힘)
  angle(id: BathId) {
    const d = this.doors[id];
    const fq = d.frame.rotation(), bq = d.body.rotation();
    const rel = new THREE.Quaternion(fq.x, fq.y, fq.z, fq.w).invert().multiply(new THREE.Quaternion(bq.x, bq.y, bq.z, bq.w));
    const v = new THREE.Vector3(1, 0, 0).applyQuaternion(rel);
    return Math.atan2(-v.z, v.x);
  }

  isOpen(id: BathId) {
    return this.angle(id) > 0.9;
  }

  open(id: BathId, seconds = 6) {
    const d = this.doors[id];
    d.openTimer = seconds;
    d.joint.configureMotorPosition(OPEN_ANGLE, 400, 40);
    d.body.wakeUp();
  }

  close(id: BathId) {
    const d = this.doors[id];
    d.openTimer = 0;
    d.joint.configureMotorPosition(0, 40, 8);
  }

  nearestDoor(p: THREE.Vector3, maxDist: number): BathId | null {
    let best: BathId | null = null, bd = maxDist;
    for (const d of Object.values(this.doors)) {
      const dist = Math.hypot(d.center.x - p.x, d.center.z - p.z);
      if (dist < bd && Math.abs(d.center.y - p.y) < 3) {
        bd = dist;
        best = d.bath;
      }
    }
    return best;
  }

  inside(sensorCol: RAPIER.Collider, other: RAPIER.Collider) {
    return this.world.intersectionPair(sensorCol, other);
  }

  update(dt: number) {
    for (const d of Object.values(this.doors)) {
      if (d.openTimer > 0) {
        d.openTimer -= dt;
        if (d.openTimer <= 0) this.close(d.bath);
      }
      const t = d.body.translation(), r = d.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
