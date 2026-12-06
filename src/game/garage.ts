import type { RunResult } from "./run";

// 인력거 꾸미기: 내 기록으로 받는 보상. 모양 + 작은 성능 차이 (장점 하나·단점 하나, 무적은 없음)
// 받은 목록과 고른 것은 이 기기(localStorage)에만 저장. DB 에는 쓰지 않음.
export interface Skin {
  id: string;
  name: string;
  icon: string;
  need: string; // 받는 조건 (화면 표시)
  deco: string | null; // GLB 꾸미기 모델 이름
  trail: number | null; // 지나간 자리 반짝이 색
  trailKind: "ember" | "petal" | "gold" | null;
  earned: (r: RunResult) => boolean;
  perk: Perk;
  perkText: string;
}

export interface Perk {
  speed: number; // 최고 속도 배율
  pull: number; // 끄는 힘(가속) 배율
  steer: number; // 방향 트는 힘 배율
  bump: number; // 덜컹일 때 신령 인내심이 깎이는 양 배율
  reach: number; // 등불 줍는 거리 배율
}

const BASE: Perk = { speed: 1, pull: 1, steer: 1, bump: 1, reach: 1 };

export const SKINS: Skin[] = [
  { id: "basic", name: "기본 인력거", icon: "🛺", need: "처음부터", deco: null, trail: null, trailKind: null, earned: () => true,
    perk: BASE, perkText: "모든 게 보통" },
  { id: "lantern", name: "등불 인력거", icon: "🏮", need: "한 판에 등불 10개 이상", deco: "deco_lantern", trail: 0xff8a3d, trailKind: "ember", earned: (r) => r.lanterns >= 10,
    perk: { ...BASE, speed: 1.06, pull: 1.08, bump: 1.25 }, perkText: "가벼워서 조금 빨라요 · 대신 덜컹임이 더 크게 느껴져요" },
  { id: "flower", name: "꽃가마 인력거", icon: "🌸", need: "한 판에 별 13개 이상", deco: "deco_flower", trail: 0xff9ac8, trailKind: "petal", earned: (r) => r.stars >= 13,
    perk: { ...BASE, bump: 0.6, speed: 0.98 }, perkText: "푹신해서 덜컹임이 덜해요 · 대신 꽃장식이 무거워 살짝 느려요" },
  { id: "dragon", name: "금빛 용 인력거", icon: "🐉", need: "기록 3분 30초 안에 완주", deco: "deco_dragon", trail: 0xffd25a, trailKind: "gold", earned: (r) => r.scoreMs <= 210_000,
    perk: { ...BASE, reach: 1.5, pull: 1.05, steer: 0.92 }, perkText: "용의 기운으로 등불을 멀리서 끌어당겨요 · 대신 묵직해서 방향 틀기가 조금 둔해요" },
];

const KEY = "lantern-skins";

interface Saved {
  unlocked: string[];
  selected: string;
}

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (v && Array.isArray(v.unlocked) && typeof v.selected === "string") return v;
  } catch {
    /* 무시 */
  }
  return { unlocked: ["basic"], selected: "basic" };
}

function save(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 무시 */
  }
}

export const garage = {
  isUnlocked(id: string) {
    return id === "basic" || load().unlocked.includes(id);
  },
  get selected(): Skin {
    const v = load();
    return SKINS.find((s) => s.id === v.selected && garage.isUnlocked(s.id)) ?? SKINS[0];
  },
  select(id: string) {
    if (!garage.isUnlocked(id)) return;
    save({ ...load(), selected: id });
  },
  // 판이 끝나면 호출: 이번에 새로 받은 인력거 목록. 새로 받으면 바로 그걸 타도록 골라 둠.
  award(r: RunResult): Skin[] {
    const v = load();
    const fresh = SKINS.filter((s) => !v.unlocked.includes(s.id) && s.id !== "basic" && s.earned(r));
    if (!fresh.length) return [];
    v.unlocked.push(...fresh.map((s) => s.id));
    v.selected = fresh[fresh.length - 1].id;
    save(v);
    return fresh;
  },
};
