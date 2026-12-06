// 등불 온천 마을 지도. 단위 m, +x 동쪽, +z 남쪽(나루터), -z 북쪽(언덕 꼭대기).
export type V2 = [number, number];

export const WORLD_SIZE = 240; // 지형 한 변
export const GRID = 128; // 높이맵 칸 수
export const STREAM_X = 40; // 개울이 흐르는 x
export const LAKE_Z = 98; // 이보다 남쪽은 호수
export const WATER_Y = -0.6;

export type BathId = "open" | "herb" | "fall";

export interface BathSite {
  id: BathId;
  name: string; // 화면 표시 이름
  short: string; // 미니맵 글자
  color: number;
  center: V2; // 탕 건물 중심
  yaw: number; // 건물 앞(문)이 향하는 방향 회전 (0 = +z)
  drop: V2; // 하차 구역 중심
}

// 문은 건물 앞면(+z 로컬) 가운데. yaw 로 돌려 배치.
export const BATHS: Record<BathId, BathSite> = {
  open: { id: "open", name: "노천탕", short: "노", color: 0x5fd0c4, center: [0, -84], yaw: 0, drop: [0, -71] },
  herb: { id: "herb", name: "약초탕", short: "약", color: 0x8fd36a, center: [-68, -8], yaw: Math.PI / 2, drop: [-55, -8] },
  fall: { id: "fall", name: "폭포탕", short: "폭", color: 0x6fb2ff, center: [62, -26], yaw: 0, drop: [62, -13] },
};

export const FERRY = { dock: [0, 104] as V2, guestSpawn: [3.8, 91] as V2, pickup: [0, 89] as V2, start: [1.2, 86] as V2 };
export const HALL: V2 = [0, 0]; // 등불관
export const PLAZA_R = 30;
export const BRIDGE = { from: [28, 30] as V2, to: [52, 30] as V2 };

// 길 (인력거가 다니는 길). 지형 색과 등불 배치에 사용.
const ring: V2[] = Array.from({ length: 25 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return [Math.cos(a) * 19, Math.sin(a) * 19];
});
export const ROADS: V2[][] = [
  [[0, 100], [0, 70], [0, 40], [0, 19]], // 나루터 → 광장 (등불 거리)
  ring, // 등불관 둘레
  [[13, 14], [22, 26], [28, 30], [52, 30], [58, 14], [62, -13]], // 동쪽: 다리 → 폭포탕
  [[0, -19], [0, -45], [0, -71]], // 북쪽: 언덕 → 노천탕
  [[-19, 0], [-38, -4], [-55, -8]], // 서쪽: 대숲 → 약초탕
];
export const ROAD_HALF_WIDTH = 3.4;

// 길을 막는 나무통 무리 (각 3개)와 옆을 막는 바위
export const BARREL_SPOTS: { at: V2; dir: V2 }[] = [
  { at: [0, -40], dir: [1, 0] },
  { at: [-36, -3.6], dir: [0.2, 1] },
  { at: [57, 17], dir: [1, 0.35] },
];

// 손님 5명 (매 판 같은 순서 → 공정한 랭킹)
export const GUEST_ORDER: { bath: BathId; tint: number; name: string }[] = [
  { bath: "open", tint: 0xd9534f, name: "붉은 두루마기 손님" },
  { bath: "herb", tint: 0x4f7bd9, name: "파란 저고리 손님" },
  { bath: "fall", tint: 0xe0b84a, name: "노란 장옷 손님" },
  { bath: "herb", tint: 0x9b59b6, name: "보라 치마 손님" },
  { bath: "open", tint: 0x3aa57a, name: "초록 도포 손님" },
];

// ---- 높이 ----
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function distToSegment(px: number, pz: number, a: V2, b: V2) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / len2));
  const x = a[0] + t * dx - px, z = a[1] + t * dz - pz;
  return Math.sqrt(x * x + z * z);
}

export function distToRoads(x: number, z: number) {
  let d = Infinity;
  for (const road of ROADS) for (let i = 0; i < road.length - 1; i++) d = Math.min(d, distToSegment(x, z, road[i], road[i + 1]));
  return d;
}

// 계단식 언덕: 나루터(0m) → 완만한 오르막 → 광장 평지(6m) → 완만한 오르막 → 노천탕 언덕 평지(12m)
// (광장을 따로 깎아 평평하게 만들면 가장자리에 인력거가 못 오르는 턱이 생겨서 이렇게 만듦)
export const PLAZA_Y = 6;
export function baseHeight(z: number) {
  return PLAZA_Y * smoothstep(92, 24, z) + 6 * smoothstep(-20, -76, z);
}

export function groundNoChannel(x: number, z: number) {
  let y = baseHeight(z);
  const roadD = distToRoads(x, z);
  const wiggle = 0.9 * Math.sin(x * 0.071) * Math.cos(z * 0.063) + 0.45 * Math.sin(x * 0.13 + z * 0.11);
  y += wiggle * smoothstep(ROAD_HALF_WIDTH + 1, ROAD_HALF_WIDTH + 9, roadD);
  // 바깥 테두리는 산처럼 올라감
  const edge = Math.max(Math.abs(x), Math.abs(z < 0 ? z : 0));
  y += 10 * smoothstep(96, 118, edge);
  // 평평한 자리
  const flat = (cx: number, cz: number, r: number, level: number, blend: number) => {
    const d = Math.hypot(x - cx, z - cz);
    const w = 1 - smoothstep(r, r + blend, d);
    y = y * (1 - w) + level * w;
  };
  // 광장은 계단식 언덕의 평지(-20 < z < 24)라서 따로 깎지 않음
  // 탕 자리는 앞쪽(하차 구역) 높이에 맞춰 평평하게 → 들어가는 길에 턱이 없음
  for (const b of Object.values(BATHS)) flat(b.center[0], b.center[1], 12, baseHeight(b.drop[1]), 14);
  // 남쪽 호수
  y -= 4.5 * smoothstep(LAKE_Z + 2, LAKE_Z + 12, z);
  return y;
}

export function groundHeight(x: number, z: number) {
  let y = groundNoChannel(x, z);
  // 개울 (다리로만 건널 수 있게 깊게)
  const d = Math.abs(x - STREAM_X);
  y -= 4.2 * (1 - smoothstep(3.5, 6, d)) * (1 - smoothstep(LAKE_Z - 6, LAKE_Z, z));
  return y;
}

export const streamWaterY = (z: number) => groundNoChannel(STREAM_X, z) - 3.1;
export const bridgeDeckY = () => groundNoChannel(BRIDGE.from[0], BRIDGE.from[1]);

// 정해진 씨앗으로 매번 같은 난수
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 길을 따라 일정 간격의 점 (등불 배치용)
export function pointsAlongRoads(step: number, offset: number) {
  const out: { x: number; z: number; yaw: number }[] = [];
  let side = 1;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let s = step / 2; s < len; s += step) {
        const t = s / len;
        side = -side;
        out.push({ x: ax + (bx - ax) * t + nx * offset * side, z: az + (bz - az) * t + nz * offset * side, yaw: Math.atan2(nx * side, nz * side) });
      }
    }
  }
  return out;
}
