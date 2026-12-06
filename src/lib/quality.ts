// 품질 3단계와 목표 프레임(모바일 30fps · 데스크톱 60fps)
export type Quality = "low" | "medium" | "high";

export const isMobile =
  matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);

export const TARGET_FPS = isMobile ? 30 : 60;

export const QUALITY_PRESETS: Record<Quality, { pixelRatio: number; shadows: boolean; shadowMapSize: number }> = {
  low: { pixelRatio: 1, shadows: false, shadowMapSize: 512 },
  medium: { pixelRatio: Math.min(devicePixelRatio, 1.5), shadows: true, shadowMapSize: 1024 },
  high: { pixelRatio: Math.min(devicePixelRatio, 2), shadows: true, shadowMapSize: 2048 },
};

export const defaultQuality = (): Quality => (isMobile ? "low" : "medium");
