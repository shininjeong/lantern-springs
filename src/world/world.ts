import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import { addStaticColliders, instanced, type Templates } from "./assets";
import {
  BARREL_SPOTS,
  BATHS,
  BRIDGE,
  FERRY,
  GRID,
  HALL,
  LAKE_Z,
  PLAZA_R,
  ROAD_HALF_WIDTH,
  STREAM_X,
  WATER_Y,
  WORLD_SIZE,
  bridgeDeckY,
  distToRoads,
  groundHeight,
  pointsAlongRoads,
  rng,
  streamWaterY,
  type BathId,
} from "./layout";
import { QUALITY_PRESETS, type Quality } from "../lib/quality";

export interface BathPlacement {
  id: BathId;
  position: THREE.Vector3;
  yaw: number;
  body: RAPIER.RigidBody; // 고정 몸체 (문 경첩을 붙일 곳)
}

// 지형·물·건물·등불·나무를 만들고 충돌을 붙임
export class VillageWorld {
  root = new THREE.Group();
  lanternLights: THREE.Vector3[] = []; // 실제 빛을 붙일 수 있는 등불 위치
  baths = {} as Record<BathId, BathPlacement>;
  private trees: ReturnType<typeof instanced>[] = [];
  private animated: ((t: number) => void)[] = [];

  private physics: Physics;
  private tpl: Templates;

  constructor(physics: Physics, tpl: Templates) {
    this.physics = physics;
    this.tpl = tpl;
  }

  build() {
    this.buildTerrain();
    this.buildWater();
    this.buildPlaces();
    this.buildLanterns();
    this.buildNature();
    this.buildBounds();
    return this;
  }

  update(t: number) {
    for (const fn of this.animated) fn(t);
  }

  setQuality(q: Quality) {
    const ratio = QUALITY_PRESETS[q].trees;
    for (const t of this.trees) t.setCount(Math.round(t.meshes[0].instanceMatrix.count * ratio));
  }

  // ---- 지형 (화면 + 높이맵 충돌) ----
  private buildTerrain() {
    const n = GRID + 1;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID, GRID);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color(0x2e4a2b), grass2 = new THREE.Color(0x3c5a30), road = new THREE.Color(0x8a7456);
    const paver = new THREE.Color(0x7a746a), rock = new THREE.Color(0x57534d), sand = new THREE.Color(0x9c8a68), hill = new THREE.Color(0x263a24);
    const heights = new Float32Array(n * n);
    const rand = rng(7);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = groundHeight(x, z);
      pos.setY(i, y);
      // 높이맵: 행 = z, 열 = x, 열 우선 배열
      const ix = Math.round((x / WORLD_SIZE + 0.5) * GRID);
      const iz = Math.round((z / WORLD_SIZE + 0.5) * GRID);
      heights[iz + ix * n] = y;
      const roadD = distToRoads(x, z);
      const plaza = Math.hypot(x - HALL[0], z - HALL[1]) < PLAZA_R - 2;
      c.copy(grass).lerp(grass2, rand() * 0.6);
      if (Math.abs(x - STREAM_X) < 6.5 && z < LAKE_Z) c.copy(rock);
      if (z > LAKE_Z - 3) c.copy(sand);
      if (Math.max(Math.abs(x), -z) > 100) c.lerp(hill, 0.7);
      if (plaza) c.copy(paver);
      if (roadD < ROAD_HALF_WIDTH) c.copy(plaza ? paver : road).multiplyScalar(0.92 + rand() * 0.12);
      else if (roadD < ROAD_HALF_WIDTH + 1) c.lerp(road, 0.4);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    mesh.receiveShadow = true;
    this.root.add(mesh);

    const body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.physics.world.createCollider(
      RAPIER.ColliderDesc.heightfield(GRID, GRID, heights, { x: WORLD_SIZE, y: 1, z: WORLD_SIZE }).setFriction(1),
      body,
    );
  }

  // ---- 호수·개울·폭포 ----
  private buildWater() {
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x1d4e6b, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 });
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_SIZE, 40), waterMat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(0, WATER_Y, LAKE_Z + 20);
    this.root.add(lake);

    // 개울: 언덕을 따라 내려가는 띠
    const pts: number[] = [];
    const idx: number[] = [];
    let k = 0;
    for (let z = -118; z <= LAKE_Z + 4; z += 4) {
      const y = Math.max(streamWaterY(z), WATER_Y);
      pts.push(STREAM_X - 3.2, y, z, STREAM_X + 3.2, y, z);
      if (k > 0) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
      k++;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    sg.setIndex(idx);
    sg.computeVertexNormals();
    this.root.add(new THREE.Mesh(sg, waterMat));

    // 폭포: 절벽 + 흘러내리는 물줄기 (움직이는 줄무늬)
    const fx = STREAM_X, fz = -46;
    const cliff = this.tpl.cliff.object.clone();
    const gy = streamWaterY(fz);
    cliff.position.set(fx, gy - 1, fz - 3);
    this.root.add(cliff);
    const stripes = document.createElement("canvas");
    stripes.width = 16;
    stripes.height = 64;
    const g2 = stripes.getContext("2d")!;
    for (let y = 0; y < 64; y++) {
      g2.fillStyle = `rgba(200,235,255,${0.35 + 0.5 * Math.abs(Math.sin(y * 0.6))})`;
      g2.fillRect(0, y, 16, 1);
    }
    const tex = new THREE.CanvasTexture(stripes);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 3);
    const fall = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 7),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, emissive: 0x6fa8c8, emissiveIntensity: 0.6, roughness: 0.2, side: THREE.DoubleSide }),
    );
    fall.position.set(fx, gy + 3, fz - 1.2);
    this.root.add(fall);
    this.animated.push((t) => (tex.offset.y = t * 1.4));
  }

  // ---- 건물들 ----
  private buildPlaces() {
    const world = this.physics.world;
    const place = (name: string, x: number, z: number, yaw: number, y = groundHeight(x, z)) => {
      const t = this.tpl[name];
      const obj = t.object.clone();
      obj.position.set(x, y, z);
      obj.rotation.y = yaw;
      this.root.add(obj);
      const r = addStaticColliders(world, t, obj.position, yaw);
      return { obj, body: r.body };
    };

    place("hall", HALL[0], HALL[1], 0);
    for (const b of Object.values(BATHS)) {
      const y = groundHeight(b.center[0], b.center[1]);
      const { body } = place(`bath_${b.id}`, b.center[0], b.center[1], b.yaw, y);
      this.baths[b.id] = { id: b.id, position: new THREE.Vector3(b.center[0], y, b.center[1]), yaw: b.yaw, body };
    }
    place("bridge", (BRIDGE.from[0] + BRIDGE.to[0]) / 2, BRIDGE.from[1], 0, bridgeDeckY());
    place("dock", FERRY.dock[0], LAKE_Z + 2, 0, 0.05);

    // 등불 거리 상점 (나루터 → 광장 길 양옆)
    let i = 0;
    for (let z = 34; z <= 82; z += 12) {
      for (const side of [-1, 1]) {
        const x = side * 10.5;
        const name = (i++ % 3 === 1) ? "shop_b" : "shop_a";
        place(name, x, z, side < 0 ? Math.PI / 2 : -Math.PI / 2, groundHeight(x, z) - 0.15);
      }
    }
    // 광장 둘레 작은 상점
    for (const [x, z, yaw] of [[-24, 18, Math.PI * 0.75], [24, -16, -Math.PI * 0.25], [-22, -20, Math.PI * 0.25]] as const) {
      place("shop_a", x, z, yaw, groundHeight(x, z) - 0.15);
    }
  }

  // ---- 길가 등불 기둥 (묶음 그리기) ----
  private buildLanterns() {
    const spots = pointsAlongRoads(10, ROAD_HALF_WIDTH + 0.9).filter(
      (p) =>
        !(p.x > BRIDGE.from[0] - 1 && p.x < BRIDGE.to[0] + 1 && Math.abs(p.z - BRIDGE.from[1]) < 6) &&
        Math.hypot(p.x - HALL[0], p.z - HALL[1]) > 12.5 &&
        p.z < LAKE_Z,
    );
    const placements = spots.map((p) => ({ pos: new THREE.Vector3(p.x, groundHeight(p.x, p.z), p.z), yaw: p.yaw }));
    const inst = instanced(this.tpl.lantern_post, placements, this.physics.world);
    this.root.add(inst.group);
    const arm = new THREE.Vector3(0.42, 2.2, 0);
    for (const p of placements) this.lanternLights.push(arm.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw).add(p.pos));
  }

  // ---- 나무·대숲·바위 ----
  private buildNature() {
    const rand = rng(42);
    const pines: { pos: THREE.Vector3; yaw: number; scale: number }[] = [];
    const bamboo: { pos: THREE.Vector3; yaw: number; scale: number }[] = [];
    const rocks: { pos: THREE.Vector3; yaw: number; scale: number }[] = [];
    const clear = (x: number, z: number, pad: number) =>
      distToRoads(x, z) > ROAD_HALF_WIDTH + pad &&
      Math.hypot(x - HALL[0], z - HALL[1]) > PLAZA_R + 3 &&
      !(Math.abs(x) < 17 && z > 26 && z < 90) &&
      Object.values(BATHS).every((b) => Math.hypot(x - b.center[0], z - b.center[1]) > 12) &&
      Math.abs(x - STREAM_X) > 8 &&
      z < LAKE_Z - 2 &&
      Math.abs(x) < 112 &&
      z > -112;
    for (let i = 0; i < 900 && pines.length + bamboo.length < 300; i++) {
      const x = (rand() - 0.5) * 224, z = (rand() - 0.5) * 224;
      if (!clear(x, z, 3.5)) continue;
      const pos = new THREE.Vector3(x, groundHeight(x, z) - 0.1, z);
      if (x < -38 && z > -45 && z < 30) bamboo.push({ pos, yaw: rand() * 6.28, scale: 0.8 + rand() * 0.5 });
      else pines.push({ pos, yaw: rand() * 6.28, scale: 0.8 + rand() * 0.6 });
    }
    // 나무통 무리 옆을 막는 바위 (돌아가지 못하게)
    for (const s of BARREL_SPOTS) {
      const len = Math.hypot(s.dir[0], s.dir[1]);
      const ax = s.dir[0] / len, az = s.dir[1] / len;
      for (const k of [-1, 1]) {
        for (const d of [ROAD_HALF_WIDTH + 1.2, ROAD_HALF_WIDTH + 3.2]) {
          const x = s.at[0] + ax * d * k, z = s.at[1] + az * d * k;
          rocks.push({ pos: new THREE.Vector3(x, groundHeight(x, z) - 0.3, z), yaw: rand() * 6.28, scale: 1.1 });
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const x = (rand() - 0.5) * 220, z = (rand() - 0.5) * 220;
      if (clear(x, z, 2)) rocks.push({ pos: new THREE.Vector3(x, groundHeight(x, z) - 0.4, z), yaw: rand() * 6.28, scale: 0.6 + rand() * 0.8 });
    }
    const world = this.physics.world;
    const p = instanced(this.tpl.pine, pines, world);
    const b = instanced(this.tpl.bamboo, bamboo);
    const r = instanced(this.tpl.rock, rocks, world);
    this.trees.push(p, b);
    this.root.add(p.group, b.group, r.group);
  }

  // ---- 바깥 경계 (보이지 않는 벽) ----
  private buildBounds() {
    const world = this.physics.world;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const h = WORLD_SIZE / 2 - 4;
    for (const [x, z, sx, sz] of [[h, 0, 1, h], [-h, 0, 1, h], [0, -h, h, 1], [0, LAKE_Z + 14, h, 1]]) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(sx, 40, sz).setTranslation(x, 10, z), body);
    }
    // 호숫가·나루터 둘레의 보이지 않는 난간 (인력거가 물에 빠지지 않게). 나루터 위로는 걸어갈 수 있음
    const shoreZ = LAKE_Z + 2.6, dockHalf = 3.6, dockEnd = LAKE_Z + 14.2;
    const wall = (cx: number, cz: number, hx: number, hz: number) =>
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.2, hz).setTranslation(cx, 0.6, cz), body);
    const sideLen = (h - dockHalf) / 2;
    wall(-(dockHalf + sideLen), shoreZ, sideLen, 0.2);
    wall(dockHalf + sideLen, shoreZ, sideLen, 0.2);
    wall(-dockHalf, (shoreZ + dockEnd) / 2, 0.2, (dockEnd - shoreZ) / 2);
    wall(dockHalf, (shoreZ + dockEnd) / 2, 0.2, (dockEnd - shoreZ) / 2);
    // 개울 양옆 난간 (다리로만 건넘)
    for (const side of [-1, 1]) {
      const x = STREAM_X + side * 6.2;
      const segs: [number, number][] = [[-118, BRIDGE.from[1] - 3.2], [BRIDGE.from[1] + 3.2, shoreZ]];
      for (const [z0, z1] of segs) {
        for (let z = z0; z < z1; z += 8) {
          const zEnd = Math.min(z + 8, z1);
          const y = Math.max(groundHeight(x, z), groundHeight(x, zEnd));
          world.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 1.2, (zEnd - z) / 2 + 0.1).setTranslation(x, y + 0.6, (z + zEnd) / 2), body);
        }
      }
    }
  }
}
