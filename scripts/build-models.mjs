// 등불 온천 마을의 3D 모델을 코드로 만들어 GLB(Meshopt 압축) 하나로 저장합니다.
// 실행: npm run assets:build  →  public/media/models/village.v4.glb
// - 색은 버텍스 컬러(텍스처 파일 없음). 재질: vc(일반) · glow(등불·창문) · spirit(신령 후광·달빛) · water
// - 이름이 col_ 로 시작하는 빈 노드 = 충돌 상자(크기 = scale, 회전 = rotation). 화면에는 안 그림.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization, KHRMaterialsEmissiveStrength } from "@gltf-transform/extensions";
import { reorder, quantize, meshopt, dedup, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import { mkdirSync } from "node:fs";

const OUT = "public/media/models/village.v4.glb";

// ---------- 모양 도우미 ----------
class Model {
  constructor(name) {
    this.name = name;
    this.parts = { vc: [], glow: [], spirit: [], water: [] };
    this.cols = [];
  }
  add(mat, geo, hex, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    const g = geo.index ? geo : geo;
    g.deleteAttribute("uv");
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, "YXZ")),
      new THREE.Vector3(...scl),
    );
    g.applyMatrix4(m);
    const c = new THREE.Color(hex); // sRGB → 선형
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    this.parts[mat].push(g.index ? g : g);
    return this;
  }
  box(hex, size, pos, rot, mat = "vc") {
    return this.add(mat, new THREE.BoxGeometry(...size), hex, pos, rot);
  }
  cyl(hex, rt, rb, h, seg, pos, rot, mat = "vc", scl) {
    return this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), hex, pos, rot, scl);
  }
  // 사각뿔대 지붕: 바닥 w×d, 위쪽 비율 top, 높이 h
  roof(hex, w, d, h, top, pos, mat = "vc") {
    const r = Math.SQRT1_2 * 2;
    const g = new THREE.CylinderGeometry(top, 1, 1, 4, 1).toNonIndexed();
    g.rotateY(Math.PI / 4);
    g.computeVertexNormals();
    return this.add(mat, g, hex, pos, [0, 0, 0], [w / r, h, d / r]);
  }
  cone(hex, r, h, seg, pos, rot, mat = "vc", scl) {
    return this.add(mat, new THREE.ConeGeometry(r, h, seg), hex, pos, rot, scl);
  }
  ring(hex, r, tube, pos, rot = [0, 0, 0], mat = "spirit") {
    return this.add(mat, new THREE.TorusGeometry(r, tube, 6, 28), hex, pos, rot);
  }
  ball(hex, r, pos, scl = [1, 1, 1], mat = "vc", seg = 10) {
    return this.add(mat, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 3)), hex, pos, [0, 0, 0], scl);
  }
  col(name, size, pos, rot = [0, 0, 0], shape = "box") {
    this.cols.push({ name, size, pos, rot, shape });
    return this;
  }
}

const models = [];
const model = (name) => {
  const m = new Model(name);
  models.push(m);
  return m;
};

// 색
const C = {
  stone: 0x6b6a66, stoneDark: 0x4e4d4a, plaster: 0xe8dcc0, wood: 0x7a4b2a, woodDark: 0x3b2a1e, woodRed: 0x6e2a1f,
  lacquer: 0xb8362a, roofSlate: 0x33363d, roofTeal: 0x2e5a55, navy: 0x2c3e6b, gold: 0xd4a24a, lantern: 0xff8a3d,
  window: 0xffcf7a, grass: 0x2f4a2a, pine: 0x23402e, bamboo: 0x6f8f3a, skin: 0xe8c39e, hair: 0x1c1a1a, cloth: 0xffffff,
  ink: 0x1d1a1a, cushion: 0xb83a2e, tire: 0x2a2320, straw: 0xc8a659, rock: 0x6b6862,
};

// ---------- 상점 (1층) ----------
{
  const m = model("shop_a");
  m.box(C.stone, [6.4, 0.3, 5.4], [0, 0.15, 0]);
  m.box(C.plaster, [6, 2.8, 5], [0, 1.7, 0]);
  for (const x of [-2.95, 2.95]) for (const z of [-2.45, 2.45]) m.box(C.woodDark, [0.26, 2.9, 0.26], [x, 1.75, z]);
  m.box(C.woodDark, [6.1, 0.22, 5.1], [0, 3.05, 0]);
  m.box(0x2a1d14, [4.4, 1.7, 0.08], [0, 1.55, 2.52]);
  m.box(C.window, [4.0, 1.2, 0.05], [0, 1.6, 2.5], undefined, "glow");
  m.box(C.wood, [4.6, 0.9, 0.6], [0, 0.75, 2.85]);
  m.box(C.navy, [5.2, 0.08, 1.5], [0, 2.75, 3.1], [0, -0.32, 0]);
  m.roof(C.roofSlate, 7.4, 6.4, 1.8, 0.18, [0, 4.05, 0]);
  for (const x of [-2.7, 2.7]) {
    m.ball(C.lantern, 0.27, [x, 2.35, 3.15], [1, 1.35, 1], "glow");
    m.cyl(C.ink, 0.12, 0.12, 0.08, 8, [x, 2.73, 3.15]);
  }
  m.col("col_body", [6.2, 3.4, 5.2], [0, 1.7, 0]);
  m.col("col_counter", [4.6, 0.9, 0.6], [0, 0.45, 2.85]);
}

// ---------- 상점 (2층) ----------
{
  const m = model("shop_b");
  m.box(C.stone, [5.6, 0.3, 5.6], [0, 0.15, 0]);
  m.box(0x5a3a25, [5, 2.6, 5], [0, 1.6, 0]);
  m.box(C.plaster, [5.4, 2.2, 5.4], [0, 4.0, 0]);
  for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) m.box(C.woodDark, [0.24, 2.2, 0.24], [x, 4.0, z]);
  m.box(C.woodDark, [5.7, 0.2, 5.7], [0, 2.95, 0]);
  for (const x of [-1.3, 1.3]) m.box(C.window, [1.5, 1.1, 0.06], [x, 4.0, 2.72], undefined, "glow");
  m.box(C.lacquer, [5.6, 0.12, 0.12], [0, 3.55, 3.05]);
  for (let i = 0; i < 8; i++) m.box(C.lacquer, [0.08, 0.5, 0.08], [-2.6 + i * 0.74, 3.3, 3.05]);
  m.box(C.woodDark, [5.6, 0.1, 0.6], [0, 3.05, 2.85]);
  m.box(0x2a1d14, [2.2, 2.1, 0.08], [0, 1.35, 2.52]);
  m.box(C.navy, [2.4, 1.0, 0.04], [0, 1.95, 2.58]);
  m.roof(C.roofSlate, 7, 7, 1.9, 0.12, [0, 6.05, 0]);
  m.ball(C.lantern, 0.3, [1.9, 2.3, 2.75], [1, 1.35, 1], "glow");
  m.col("col_body", [5.6, 6.2, 5.6], [0, 3.1, 0]);
}

// ---------- 등불관 (마을 한가운데 4층 온천장, 오리지널 디자인) ----------
{
  const m = model("hall");
  m.box(C.stone, [23, 0.9, 23], [0, 0.45, 0]);
  // 정문 계단: 한 칸 0.3m (걸어서 오를 수 있게, 충돌 상자도 같은 크기)
  m.box(C.stoneDark, [8, 0.3, 0.6], [0, 0.15, 12.4]);
  m.box(C.stoneDark, [8, 0.6, 0.6], [0, 0.3, 11.8]);
  const tiers = [
    { s: 18, h: 4.2, wall: C.woodRed, roof: C.roofTeal },
    { s: 15, h: 3.6, wall: C.plaster, roof: C.roofTeal },
    { s: 12, h: 3.4, wall: C.woodRed, roof: C.roofTeal },
    { s: 8.5, h: 3.2, wall: C.plaster, roof: C.roofTeal },
  ];
  let y = 0.9;
  tiers.forEach((t, i) => {
    m.box(t.wall, [t.s, t.h, t.s], [0, y + t.h / 2, 0]);
    // 기둥
    const half = t.s / 2;
    for (const p of [-half, -half / 3, half / 3, half]) {
      for (const q of [-half, half]) {
        m.box(C.lacquer, [0.45, t.h, 0.45], [p, y + t.h / 2, q]);
        m.box(C.lacquer, [0.45, t.h, 0.45], [q, y + t.h / 2, p]);
      }
    }
    // 창문 띠 (네 면)
    const n = i === 3 ? 2 : 4;
    for (let k = 0; k < n; k++) {
      const off = -half + (t.s / n) * (k + 0.5);
      const wy = y + t.h * 0.55;
      const ww = (t.s / n) * 0.55;
      m.box(C.window, [ww, t.h * 0.38, 0.06], [off, wy, half + 0.02], undefined, "glow");
      m.box(C.window, [ww, t.h * 0.38, 0.06], [off, wy, -half - 0.02], undefined, "glow");
      m.box(C.window, [0.06, t.h * 0.38, ww], [half + 0.02, wy, off], undefined, "glow");
      m.box(C.window, [0.06, t.h * 0.38, ww], [-half - 0.02, wy, off], undefined, "glow");
    }
    // 처마 난간
    m.box(C.woodDark, [t.s + 1.2, 0.25, t.s + 1.2], [0, y + t.h + 0.12, 0]);
    y += t.h + 0.25;
    const rw = t.s + 3.6;
    m.roof(t.roof, rw, rw, i === 3 ? 3.2 : 1.5, i === 3 ? 0.05 : 0.62, [0, y + (i === 3 ? 1.6 : 0.75), 0]);
    // 처마 끝 등불
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.ball(C.lantern, 0.38, [sx * (rw / 2 - 0.4), y - 0.3, sz * (rw / 2 - 0.4)], [1, 1.3, 1], "glow");
    y += i === 3 ? 3.2 : 0.9;
  });
  m.cyl(C.gold, 0.08, 0.2, 2.6, 8, [0, y + 1.1, 0]);
  m.ball(C.lantern, 0.6, [0, y + 2.6, 0], [1, 1.25, 1], "glow");
  // 정문과 현판
  m.box(0x1a120c, [4.2, 3.2, 0.1], [0, 2.5, 9.03]);
  m.box(C.window, [3.6, 2.6, 0.05], [0, 2.4, 9.0], undefined, "glow");
  m.box(0x2a1a10, [4.8, 1.1, 0.25], [0, 4.6, 9.15]);
  m.box(C.gold, [4.2, 0.7, 0.05], [0, 4.6, 9.3]);
  m.col("col_base", [23, 0.9, 23], [0, 0.45, 0]);
  m.col("col_step1", [8, 0.3, 0.6], [0, 0.15, 12.4]);
  m.col("col_step2", [8, 0.6, 0.6], [0, 0.3, 11.8]);
  m.col("col_body", [18.4, 17, 18.4], [0, 9.4, 0]);
}

// ---------- 탕 건물 3종 (8m × 8m, 앞(+z) 가운데에 너비 1.8m 문) ----------
const BATH_DOOR_W = 1.8, BATH_DOOR_H = 2.4;
function bathModel(name, signHex, roofHex, open) {
  const m = model(name);
  const H = open ? 2.4 : 3.2;
  const wall = open ? 0xa8b06a : C.plaster;
  m.box(C.stone, [8.8, 0.3, 8.8], [0, 0.15, 0]);
  m.box(wall, [8, H, 0.3], [0, 0.3 + H / 2, -3.85]);
  m.box(wall, [0.3, H, 8], [-3.85, 0.3 + H / 2, 0]);
  m.box(wall, [0.3, H, 8], [3.85, 0.3 + H / 2, 0]);
  const segW = (8 - BATH_DOOR_W) / 2;
  m.box(wall, [segW, H, 0.3], [-(BATH_DOOR_W / 2 + segW / 2), 0.3 + H / 2, 3.85]);
  m.box(wall, [segW, H, 0.3], [BATH_DOOR_W / 2 + segW / 2, 0.3 + H / 2, 3.85]);
  if (!open) m.box(wall, [BATH_DOOR_W, H - BATH_DOOR_H, 0.3], [0, 0.3 + BATH_DOOR_H + (H - BATH_DOOR_H) / 2, 3.85]);
  // 문틀
  for (const x of [-BATH_DOOR_W / 2 - 0.12, BATH_DOOR_W / 2 + 0.12]) m.box(C.woodDark, [0.22, BATH_DOOR_H + 0.3, 0.42], [x, 0.3 + (BATH_DOOR_H + 0.3) / 2, 3.85]);
  m.box(C.woodDark, [BATH_DOOR_W + 0.5, 0.24, 0.42], [0, 0.3 + BATH_DOOR_H + 0.12, 3.85]);
  // 모서리 기둥
  for (const x of [-3.95, 3.95]) for (const z of [-3.95, 3.95]) m.box(C.woodDark, [0.3, H + 0.1, 0.3], [x, 0.3 + H / 2, z]);
  // 안쪽 탕
  m.box(C.rock, [6.6, 0.5, 4.2], [0, 0.45, -1.3]);
  m.box(0x8fd0e8, [6, 0.1, 3.6], [0, 0.66, -1.3], undefined, "water");
  // 지붕
  if (!open) m.roof(roofHex, 10.4, 10.4, 2.2, 0.15, [0, 0.3 + H + 1.1, 0]);
  else {
    m.box(C.woodDark, [8.4, 0.2, 0.2], [0, 0.3 + H + 0.1, 3.9]);
    m.box(roofHex, [3.2, 0.12, 1.4], [0, 0.3 + H + 0.3, 4.3], [0, 0.25, 0]);
  }
  // 간판과 문 옆 등불
  m.box(0x2a1a10, [2.6, 0.75, 0.12], [0, open ? 3.3 : 3.0, 4.05]);
  m.box(signHex, [2.2, 0.5, 0.05], [0, open ? 3.3 : 3.0, 4.13], undefined, "glow");
  for (const x of [-1.6, 1.6]) m.ball(C.lantern, 0.26, [x, 2.2, 4.3], [1, 1.35, 1], "glow");
  m.col("col_back", [8, H, 0.3], [0, 0.3 + H / 2, -3.85]);
  m.col("col_left", [0.3, H, 8], [-3.85, 0.3 + H / 2, 0]);
  m.col("col_right", [0.3, H, 8], [3.85, 0.3 + H / 2, 0]);
  m.col("col_frontl", [segW + 0.2, H, 0.42], [-(BATH_DOOR_W / 2 + segW / 2) - 0.1, 0.3 + H / 2, 3.85]);
  m.col("col_frontr", [segW + 0.2, H, 0.42], [BATH_DOOR_W / 2 + segW / 2 + 0.1, 0.3 + H / 2, 3.85]);
  m.col("col_pool", [6.6, 0.6, 4.2], [0, 0.4, -1.3]);
}
bathModel("bath_open", 0x5fd0c4, 0x2e5a55, true);
bathModel("bath_herb", 0x8fd36a, 0x3d4a2e, false);
bathModel("bath_fall", 0x6fb2ff, 0x2b3c5a, false);

// ---------- 문짝 (경첩이 원점, +x 로 1.76m) ----------
{
  const m = model("door");
  m.box(C.wood, [1.74, 2.34, 0.1], [0.88, 1.18, 0]);
  for (const y of [0.5, 1.2, 1.9]) m.box(C.woodDark, [1.74, 0.08, 0.13], [0.88, y, 0]);
  m.box(C.woodDark, [0.08, 2.34, 0.13], [0.04, 1.18, 0]);
  m.box(C.gold, [0.08, 0.3, 0.16], [1.55, 1.15, 0]);
  m.col("col_leaf", [1.74, 2.34, 0.12], [0.88, 1.18, 0]);
}

// ---------- 붉은 다리 (x 방향 24m, 가운데가 1m 높음, 양 끝 상판 높이 0) ----------
{
  const m = model("bridge");
  const rise = 1.0, rampL = 8, flatL = 8, W = 5;
  const ang = Math.atan2(rise, rampL);
  const rampLen = Math.hypot(rise, rampL);
  const pieces = [
    { cx: -flatL / 2 - rampL / 2, cy: rise / 2, rot: ang, len: rampLen }, // 서쪽 오르막 (+x 로 올라감)
    { cx: 0, cy: rise, rot: 0, len: flatL },
    { cx: flatL / 2 + rampL / 2, cy: rise / 2, rot: -ang, len: rampLen },
  ];
  pieces.forEach((p, i) => {
    // 상판 윗면이 cy 가 되도록 0.15 내림 (회전축 z)
    m.add("vc", new THREE.BoxGeometry(p.len + 0.3, 0.3, W), C.wood, [p.cx, p.cy - 0.15, 0], [0, 0, 0]);
    // 회전은 z 축이라 add 의 rot(YXZ) 로 처리하기 위해 다시 적용
    const g = m.parts.vc[m.parts.vc.length - 1];
    g.translate(-p.cx, -(p.cy - 0.15), 0);
    g.rotateZ(p.rot);
    g.translate(p.cx, p.cy - 0.15, 0);
    for (const z of [-W / 2 + 0.1, W / 2 - 0.1]) {
      m.add("vc", new THREE.BoxGeometry(p.len, 0.14, 0.14), C.lacquer, [p.cx, p.cy + 0.95, z]);
      const r = m.parts.vc[m.parts.vc.length - 1];
      r.translate(-p.cx, -(p.cy + 0.95), -z);
      r.rotateZ(p.rot);
      r.translate(p.cx, p.cy + 0.95, z);
      m.col(`col_rail${i}${z > 0 ? "s" : "n"}`, [p.len, 1.2, 0.25], [p.cx, p.cy + 0.6, z], [0, 0, p.rot]);
    }
    m.col(`col_deck${i}`, [p.len + 0.3, 0.3, W], [p.cx, p.cy - 0.15, 0], [0, 0, p.rot]);
  });
  // 난간 기둥과 기둥 위 등불
  for (let x = -12; x <= 12; x += 3) {
    const top = Math.abs(x) <= flatL / 2 ? rise : rise * (1 - (Math.abs(x) - flatL / 2) / rampL);
    for (const z of [-W / 2 + 0.1, W / 2 - 0.1]) m.box(C.lacquer, [0.18, 1.1, 0.18], [x, top + 0.5, z]);
  }
  for (const x of [-12, 12]) for (const z of [-W / 2 + 0.1, W / 2 - 0.1]) m.ball(C.lantern, 0.24, [x, 1.45, z], [1, 1.3, 1], "glow");
  // 다리 아래 받침
  for (const x of [-4, 4]) m.box(C.stoneDark, [0.8, 5, W - 0.6], [x, rise - 2.8, 0]);
}

// ---------- 나루터 (상판 윗면 y=0, +z 로 12m) ----------
{
  const m = model("dock");
  m.box(0x7d5a3a, [7, 0.3, 12], [0, -0.15, 6]);
  for (let z = 0.5; z < 12; z += 1.2) m.box(0x5e4329, [7, 0.04, 0.1], [0, 0.01, z]);
  for (const x of [-3.3, 3.3]) for (const z of [0.5, 6, 11.5]) m.cyl(C.woodDark, 0.15, 0.15, 3, 8, [x, -1.2, z]);
  // 작은 나룻배
  m.box(0x5a3d26, [2, 0.6, 5], [5.5, -0.75, 7]);
  m.box(0x2b1d12, [1.6, 0.2, 4.4], [5.5, -0.4, 7]);
  // 나루터 등불 장대
  m.box(C.woodDark, [0.16, 3.4, 0.16], [-3.2, 1.6, 0.8]);
  m.ball(C.lantern, 0.34, [-3.2, 3.2, 0.8], [1, 1.3, 1], "glow");
  m.col("col_deck", [7, 0.3, 12], [0, -0.15, 6]);
}

// ---------- 인력거 (앞 = +x, 차체 원점) ----------
{
  const m = model("rickshaw");
  m.box(C.ink, [1.2, 0.12, 1.2], [-0.25, 0.25, 0]);
  m.box(C.cushion, [0.8, 0.22, 1.0], [-0.3, 0.42, 0]);
  m.box(C.cushion, [0.18, 0.8, 1.0], [-0.72, 0.85, 0], [0, 0, 0.18]);
  for (const z of [-0.62, 0.62]) {
    m.box(C.ink, [1.1, 0.5, 0.06], [-0.3, 0.55, z]);
    m.box(C.wood, [2.6, 0.08, 0.08], [1.1, 0.42, z * 0.85]); // 손잡이 막대
    m.box(C.ink, [0.05, 1.1, 0.05], [-0.8, 1.3, z * 0.95]);
  }
  m.box(C.wood, [0.08, 0.08, 1.15], [2.35, 0.42, 0]);
  m.box(C.ink, [0.4, 0.06, 0.9], [0.35, 0.18, 0]); // 발판
  m.box(0x2b2b2b, [1.0, 0.06, 1.3], [-0.5, 1.85, 0], [0, 0, 0.2]); // 덮개
  m.ball(C.lantern, 0.14, [0.45, 0.75, 0.66], [1, 1.3, 1], "glow");
}
{
  const m = model("wheel"); // 반지름 0.45, 축 = z
  m.cyl(C.tire, 0.45, 0.45, 0.07, 18, [0, 0, 0], [Math.PI / 2, 0, 0]);
  m.cyl(C.wood, 0.37, 0.37, 0.075, 18, [0, 0, 0], [Math.PI / 2, 0, 0]);
  m.cyl(C.woodDark, 0.08, 0.08, 0.12, 8, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) m.box(C.woodDark, [0.05, 0.72, 0.03], [0, 0, 0.045], [0, 0, (i * Math.PI) / 6]);
}

// ---------- 인력거 꾸미기 (인력거와 같은 좌표에 겹쳐 붙임, 모양만 바뀜) ----------
{
  // 등불 인력거: 덮개 둘레 작은 등불 줄 + 뒤쪽 높은 등불 + 손잡이 끝 등불
  const m = model("deco_lantern");
  for (const z of [-0.68, 0.68]) {
    for (const x of [-0.95, -0.65, -0.35, -0.05]) {
      const y = 1.85 + (x + 0.5) * 0.2 - 0.2;
      m.cyl(C.ink, 0.008, 0.008, 0.12, 4, [x, y + 0.12, z]);
      m.ball(C.lantern, 0.075, [x, y, z], [1, 1.3, 1], "glow", 8);
    }
    m.box(0xb8362a, [1.05, 0.02, 0.02], [-0.5, 1.81, z], [0, 0, 0.2]); // 줄
  }
  m.cyl(C.woodDark, 0.03, 0.03, 1.0, 6, [-1.05, 2.1, 0]);
  m.box(C.woodDark, [0.35, 0.04, 0.04], [-1.0, 2.58, 0]);
  m.ball(C.lantern, 0.16, [-0.85, 2.4, 0], [1, 1.35, 1], "glow", 10);
  for (const z of [-0.52, 0.52]) m.ball(C.lantern, 0.1, [2.35, 0.6, z], [1, 1.3, 1], "glow", 8);
}
{
  // 꽃가마 인력거: 분홍 지붕 + 금빛 꼭지 + 꽃 장식 + 걷어 올린 붉은 발
  const m = model("deco_flower");
  m.roof(0xd9577a, 1.35, 1.55, 0.42, 0.18, [-0.5, 2.17, 0]);
  m.box(0xf2c6d3, [1.4, 0.06, 1.6], [-0.5, 1.95, 0]); // 처마
  m.ball(C.gold, 0.07, [-0.5, 2.45, 0]);
  const flowers = [0xff8fb1, 0xfff1f5, 0xffd34d, 0xff6f91];
  let k = 0;
  for (const x of [-1.15, -0.85, -0.5, -0.15, 0.15]) for (const z of [-0.8, 0.8]) m.ball(flowers[k++ % 4], 0.075, [x, 1.95, z], [1, 0.8, 1], "vc", 8);
  for (const z of [-0.55, -0.2, 0.2, 0.55]) m.ball(flowers[k++ % 4], 0.075, [0.18, 1.95, z], [1, 0.8, 1], "vc", 8);
  for (const z of [-0.67, 0.67]) {
    for (const x of [-0.95, -0.05]) m.box(0xb8303a, [0.16, 0.85, 0.03], [x, 1.45, z]); // 걷은 발
    m.box(C.gold, [0.95, 0.05, 0.035], [-0.5, 1.1, z]);
  }
  for (const z of [-0.52, 0.52]) m.ball(0xff8fb1, 0.08, [2.35, 0.48, z], [1, 1, 1], "vc", 8);
}
{
  // 금빛 용 인력거: 금빛 지붕(처마 끝이 들림) + 금빛 옆판 + 손잡이 끝 용머리 + 여의주
  const m = model("deco_dragon");
  m.roof(C.gold, 1.35, 1.55, 0.4, 0.15, [-0.5, 2.16, 0]);
  m.box(0x8a1f1f, [1.4, 0.06, 1.6], [-0.5, 1.95, 0]);
  for (const x of [-1.2, 0.2]) for (const z of [-0.8, 0.8]) m.cone(C.gold, 0.05, 0.22, 6, [x, 2.02, z], [x > -0.5 ? 0 : 0, 0, x > -0.5 ? -0.6 : 0.6]);
  m.ball(0xdff6ff, 0.08, [-0.5, 2.42, 0], [1, 1, 1], "spirit", 10);
  for (const z of [-0.665, 0.665]) {
    m.box(C.gold, [1.12, 0.5, 0.02], [-0.3, 0.55, z]);
    m.box(0x2e7a6e, [0.8, 0.12, 0.025], [-0.3, 0.55, z]);
  }
  // 용머리 (손잡이 가로대 가운데)
  m.box(0x2e7a6e, [0.3, 0.2, 0.22], [2.5, 0.55, 0]);
  m.box(C.gold, [0.16, 0.1, 0.18], [2.68, 0.5, 0]);
  for (const z of [-0.07, 0.07]) {
    m.cone(0xf0e2b0, 0.03, 0.22, 5, [2.42, 0.72, z], [0, 0, 0.7]);
    m.ball(C.lantern, 0.03, [2.6, 0.6, z * 1.4], [1, 1, 1], "glow", 6);
  }
  m.ball(0xdff6ff, 0.07, [2.82, 0.5, 0], [1, 1, 1], "spirit", 10);
}

// ---------- 사람 (발이 원점, 앞 = +z) ----------
function personModel(name, outfitMat, outfitHex, hat) {
  const m = model(name);
  for (const x of [-0.11, 0.11]) m.box(0x2a2a30, [0.15, 0.8, 0.16], [x, 0.4, 0]);
  m.cyl(outfitHex, 0.24, 0.34, 0.95, 10, [0, 1.12, 0], undefined, outfitMat);
  for (const x of [-0.33, 0.33]) m.box(outfitHex, [0.13, 0.62, 0.14], [x, 1.2, 0], [0, 0, x > 0 ? -0.15 : 0.15], outfitMat);
  m.box(C.ink, [0.5, 0.08, 0.36], [0, 1.0, 0]);
  m.ball(C.skin, 0.17, [0, 1.75, 0]);
  m.ball(C.hair, 0.175, [0, 1.79, -0.03], [1, 0.85, 1]);
  m.ball(C.ink, 0.022, [-0.06, 1.77, 0.155], [1, 1, 1], "vc", 6);
  m.ball(C.ink, 0.022, [0.06, 1.77, 0.155], [1, 1, 1], "vc", 6);
  if (hat) m.cyl(C.straw, 0.06, 0.42, 0.22, 12, [0, 1.98, 0]);
}
personModel("porter", "vc", 0x2b3f6b, true);

// ---------- 신령 손님 5분 (발이 원점, 앞 = +z, 키 약 1.9m) ----------
// 우리 옛이야기의 신령을 바탕으로 새로 디자인한 모습
function eyes(m, y, z, r = 0.022) {
  for (const x of [-0.06, 0.06]) m.ball(C.ink, r, [x, y, z], [1, 1, 1], "vc", 6);
}
function robe(m, hex, top = 0.24, bottom = 0.42, h = 1.45) {
  m.cyl(hex, top, bottom, h, 12, [0, h / 2, 0]); // 발까지 덮는 긴 옷
  for (const x of [-0.34, 0.34]) m.box(hex, [0.16, 0.6, 0.16], [x, 1.15, 0.02], [0.2, 0, x > 0 ? -0.2 : 0.2]); // 소매
}
{
  // 산신령: 흰 옷, 흰 상투, 긴 흰 수염, 지팡이, 등 뒤 후광
  const m = model("god_mountain");
  robe(m, 0xe9e4d6);
  m.box(0x8a6b3a, [0.52, 0.08, 0.4], [0, 1.0, 0]); // 띠
  m.ball(C.skin, 0.18, [0, 1.66, 0]);
  m.ball(0xf4f1ea, 0.185, [0, 1.71, -0.03], [1, 0.8, 1]);
  m.ball(0xf4f1ea, 0.09, [0, 1.9, -0.02]); // 상투
  m.cone(0xf4f1ea, 0.13, 0.55, 8, [0, 1.36, 0.13], [Math.PI, 0, 0]); // 수염
  for (const x of [-0.07, 0.07]) m.box(0xf4f1ea, [0.08, 0.025, 0.03], [x, 1.73, 0.165]); // 눈썹
  eyes(m, 1.68, 0.165);
  m.cyl(0x6b4a2a, 0.035, 0.04, 1.9, 6, [0.5, 0.95, 0.12]); // 지팡이
  m.ball(0x6b4a2a, 0.08, [0.5, 1.92, 0.12]);
  m.ring(0xfff1c4, 0.34, 0.025, [0, 1.72, -0.22]);
}
{
  // 바람신 영등할매: 아래는 구름, 위는 하늘빛 옷, 회색 쪽머리, 등 뒤 바람 고리
  const m = model("god_wind");
  for (const [x, y, z, r] of [[0, 0.3, 0, 0.42], [0.3, 0.38, 0.12, 0.3], [-0.3, 0.36, -0.1, 0.32], [0.1, 0.62, -0.2, 0.3], [-0.15, 0.6, 0.2, 0.28]]) m.ball(0xe6f0f7, r, [x, y, z], [1, 0.75, 1]);
  m.cyl(0x8fc3e6, 0.22, 0.36, 0.8, 12, [0, 1.05, 0]);
  for (const x of [-0.32, 0.32]) m.box(0x8fc3e6, [0.15, 0.55, 0.15], [x, 1.15, 0.05], [0.3, 0, x > 0 ? -0.5 : 0.5]);
  m.ball(C.skin, 0.17, [0, 1.62, 0]);
  m.ball(0x9a9a9a, 0.175, [0, 1.66, -0.03], [1, 0.85, 1]);
  m.ball(0x9a9a9a, 0.1, [0, 1.62, -0.2]); // 쪽머리
  m.box(0xd4a24a, [0.26, 0.03, 0.03], [0, 1.62, -0.22]); // 비녀
  eyes(m, 1.63, 0.155);
  m.ring(0xfff1c4, 0.42, 0.02, [0, 1.25, -0.15], [0.3, 0, 0]);
  m.ring(0xfff1c4, 0.3, 0.018, [0, 1.25, -0.15], [-0.4, 0.6, 0]);
}
{
  // 조왕신(부뚜막 신): 붉은 옷, 둥근 몸, 머리 위에 타오르는 불씨
  const m = model("god_hearth");
  robe(m, 0xb8442a, 0.3, 0.46, 1.4);
  m.ball(0xb8442a, 0.36, [0, 1.05, 0], [1, 0.9, 1]); // 둥근 배
  m.box(0x2b2320, [0.7, 0.09, 0.5], [0, 0.95, 0]); // 검은 띠
  m.ball(C.skin, 0.19, [0, 1.6, 0]);
  m.ball(0xd0603a, 0.05, [0, 1.58, 0.18]); // 붉은 코
  eyes(m, 1.64, 0.17, 0.026);
  m.cone(C.lantern, 0.16, 0.5, 8, [0, 1.98, 0], undefined, "glow"); // 불꽃
  m.ball(C.lantern, 0.17, [0, 1.8, 0], [1, 0.8, 1], "glow");
  m.cone(0xffd46a, 0.07, 0.28, 6, [0.05, 1.98, 0.03], undefined, "glow");
}
{
  // 달님: 은빛 옷, 은은하게 빛나는 둥근 달 얼굴, 초승달 머리꽂이
  const m = model("god_moon");
  robe(m, 0x9aa3d6, 0.22, 0.4, 1.4);
  m.box(0xd8dcf0, [0.5, 0.08, 0.38], [0, 1.0, 0]);
  m.ball(0xfff6d8, 0.27, [0, 1.68, 0], [1, 1, 0.9], "spirit", 14); // 달 얼굴
  eyes(m, 1.72, 0.235, 0.028);
  m.box(0xd36a8a, [0.08, 0.02, 0.02], [0, 1.6, 0.24]); // 미소
  m.ring(0xfff1c4, 0.12, 0.03, [0.2, 1.92, 0], [0, 0, 0.6]); // 초승달 머리꽂이
  m.ring(0xfff1c4, 0.4, 0.015, [0, 1.68, -0.18]);
}
{
  // 용왕님: 청록 옷, 금빛 띠와 관, 뿔, 긴 수염, 빛나는 여의주
  const m = model("god_dragon");
  robe(m, 0x2e7a6e, 0.28, 0.46, 1.45);
  m.box(0xd4a24a, [0.62, 0.1, 0.48], [0, 1.0, 0]);
  m.box(0xd4a24a, [0.08, 0.6, 0.02], [0, 1.3, 0.25]);
  m.ball(0xc9d9a8, 0.19, [0, 1.66, 0]); // 연둣빛 얼굴
  m.cyl(0xd4a24a, 0.16, 0.2, 0.14, 10, [0, 1.85, 0]); // 관
  for (const x of [-0.12, 0.12]) m.cone(0xf0e2b0, 0.04, 0.32, 6, [x * 1.3, 2.0, -0.05], [-0.35, 0, x > 0 ? -0.5 : 0.5]); // 뿔
  for (const x of [-0.1, 0.1]) m.box(0x1d3a33, [0.025, 0.025, 0.5], [x * 1.6, 1.6, 0.35], [0.3, x > 0 ? 0.5 : -0.5, 0]); // 수염
  eyes(m, 1.69, 0.17, 0.026);
  m.ball(0xdff6ff, 0.12, [0.36, 1.05, 0.28], [1, 1, 1], "spirit", 12); // 여의주
}

// ---------- 떠다니는 등불 (중심 원점) ----------
{
  const m = model("float_lantern");
  m.ball(C.lantern, 0.32, [0, 0, 0], [1, 1.25, 1], "glow", 12);
  for (const y of [-0.38, 0.38]) m.cyl(C.ink, 0.13, 0.13, 0.07, 8, [0, y, 0]);
  m.cyl(0xc0392b, 0.02, 0.04, 0.3, 5, [0, -0.56, 0]); // 술
}

// ---------- 나무통 (중심 원점, 반지름 0.43, 높이 0.9) ----------
{
  const m = model("barrel");
  m.cyl(0x7a4f2c, 0.4, 0.4, 0.9, 14, [0, 0, 0]);
  m.cyl(0x8e6038, 0.43, 0.43, 0.5, 14, [0, 0, 0]);
  for (const y of [-0.3, 0.3]) m.cyl(0x3a2c22, 0.435, 0.435, 0.07, 14, [0, y, 0]);
  m.col("col_barrel", [0.86, 0.9, 0.86], [0, 0, 0], [0, 0, 0], "cyl");
}

// ---------- 등불 기둥 ----------
{
  const m = model("lantern_post");
  m.box(C.stoneDark, [0.4, 0.2, 0.4], [0, 0.1, 0]);
  m.box(C.woodDark, [0.14, 2.7, 0.14], [0, 1.35, 0]);
  m.box(C.woodDark, [0.55, 0.08, 0.08], [0.22, 2.62, 0]);
  m.ball(C.lantern, 0.24, [0.42, 2.2, 0], [1, 1.4, 1], "glow");
  m.cyl(C.ink, 0.1, 0.1, 0.06, 8, [0.42, 2.56, 0]);
  m.cyl(C.ink, 0.1, 0.1, 0.06, 8, [0.42, 1.86, 0]);
  m.col("col_post", [0.2, 2.7, 0.2], [0, 1.35, 0]);
}

// ---------- 나무·대나무·바위·폭포 절벽 ----------
{
  const m = model("pine");
  m.cyl(0x4a3222, 0.14, 0.22, 2.6, 7, [0, 1.3, 0]);
  m.cyl(C.pine, 0.05, 1.7, 2.2, 8, [0, 2.8, 0]);
  m.cyl(0x2a4c36, 0.05, 1.35, 1.8, 8, [0, 3.8, 0]);
  m.cyl(0x325a40, 0.02, 0.95, 1.5, 8, [0, 4.7, 0]);
  m.col("col_trunk", [0.4, 2.6, 0.4], [0, 1.3, 0]);
}
{
  const m = model("bamboo");
  const spots = [[0, 0], [0.5, 0.3], [-0.4, 0.4], [0.3, -0.5], [-0.5, -0.3], [0.1, 0.7]];
  spots.forEach(([x, z], i) => {
    const h = 5.5 + (i % 3) * 1.1;
    m.cyl(C.bamboo, 0.06, 0.07, h, 6, [x, h / 2, z]);
    m.cyl(0x587a2c, 0.01, 0.45, 1.2, 6, [x, h - 0.2, z]);
  });
}
{
  const m = model("rock");
  m.add("vc", new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), C.rock, [0, 0.5, 0], [0, 0, 0], [1.3, 0.9, 1.1]);
  m.col("col_rock", [2.2, 1.6, 1.8], [0, 0.5, 0]);
}
{
  const m = model("cliff");
  const rocks = [[-3, 2, 0, 3.2, 4, 3], [3, 2.5, 0.5, 3.4, 5, 3], [0, 4.2, -1.5, 5, 3.5, 3.4], [-1.5, 1, 1.5, 2.6, 2, 2.4], [2.2, 0.8, 1.8, 2.2, 1.6, 2]];
  for (const [x, y, z, sx, sy, sz] of rocks) m.add("vc", new THREE.IcosahedronGeometry(0.6, 0).toNonIndexed(), 0x5b5852, [x, y, z], [0, x * 0.3, 0], [sx, sy, sz]);
}

// ---------- GLB 쓰기 ----------
await MeshoptEncoder.ready;
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("village");
const mats = {
  vc: doc.createMaterial("vc").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0),
  glow: doc.createMaterial("glow").setBaseColorFactor([1, 1, 1, 1]).setEmissiveFactor([1, 0.62, 0.3]).setRoughnessFactor(0.6).setMetallicFactor(0),
  spirit: doc.createMaterial("spirit").setBaseColorFactor([1, 1, 1, 1]).setEmissiveFactor([1, 0.93, 0.75]).setRoughnessFactor(0.5).setMetallicFactor(0),
  water: doc.createMaterial("water").setBaseColorFactor([0.55, 0.85, 0.95, 0.8]).setAlphaMode("BLEND").setRoughnessFactor(0.15).setMetallicFactor(0),
};
const strength = doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(2.4);
mats.glow.setExtension("KHR_materials_emissive_strength", strength);
mats.spirit.setExtension("KHR_materials_emissive_strength", strength);

let tris = 0;
for (const m of models) {
  const node = doc.createNode(m.name);
  for (const [matName, geos] of Object.entries(m.parts)) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    const pos = merged.attributes.position.array;
    const nrm = merged.attributes.normal.array;
    const col = merged.attributes.color.array;
    tris += pos.length / 9;
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(nrm)).setBuffer(buffer))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setArray(new Float32Array(col)).setBuffer(buffer))
      .setMaterial(mats[matName]);
    const mesh = doc.createMesh(`${m.name}_${matName}`).addPrimitive(prim);
    node.addChild(doc.createNode(`${m.name}_${matName}`).setMesh(mesh));
  }
  for (const c of m.cols) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...c.rot, "YXZ"));
    node.addChild(
      doc.createNode(c.name).setTranslation(c.pos).setRotation([q.x, q.y, q.z, q.w]).setScale(c.size).setExtras({ collider: c.shape }),
    );
  }
  scene.addChild(node);
}

await doc.transform(dedup(), weld(), reorder({ encoder: MeshoptEncoder }), quantize(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
mkdirSync("public/media/models", { recursive: true });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRMaterialsEmissiveStrength]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
await io.write(OUT, doc);
const { statSync } = await import("node:fs");
console.log(`✅ ${OUT}  모델 ${models.length}개 · 삼각형 ${Math.round(tris)}개 · ${(statSync(OUT).size / 1024).toFixed(1)} KB`);
