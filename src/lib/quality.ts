// 품질 3단계와 목표 프레임(모바일 30fps · 데스크톱 60fps)
export type Quality = "low" | "medium" | "high";
export const QUALITIES: Quality[] = ["low", "medium", "high"];

export const isMobile =
  matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);

export const TARGET_FPS = isMobile ? 30 : 60;

export interface QualityPreset {
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  pointLights: number; // 플레이어 근처 등불에 붙는 실제 빛 개수
  bloom: boolean;
  steam: number; // 김(입자) 개수
  trees: number; // 나무 비율 0~1
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  low: { pixelRatio: Math.min(devicePixelRatio, 1), shadows: false, shadowMapSize: 512, pointLights: 0, bloom: false, steam: 40, trees: 0.5 },
  medium: { pixelRatio: Math.min(devicePixelRatio, 1.5), shadows: true, shadowMapSize: 1024, pointLights: 4, bloom: false, steam: 120, trees: 0.8 },
  high: { pixelRatio: Math.min(devicePixelRatio, 2), shadows: true, shadowMapSize: 2048, pointLights: 8, bloom: true, steam: 240, trees: 1 },
};

const KEY = "lantern-quality";

export function initialQuality(): Quality {
  const q = new URLSearchParams(location.search).get("quality");
  if (q === "low" || q === "medium" || q === "high") return q;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "low" || saved === "medium" || saved === "high") return saved;
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
  return isMobile ? "low" : "medium";
}

export function saveQuality(q: Quality) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    /* 무시 */
  }
}

export const nextQuality = (q: Quality): Quality => QUALITIES[(QUALITIES.indexOf(q) + 1) % 3];
export const lowerQuality = (q: Quality): Quality | null => (q === "high" ? "medium" : q === "medium" ? "low" : null);
