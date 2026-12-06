// 모든 3D 에셋·텍스처·미디어 주소는 이 함수 하나로 만듭니다.
// 나중에 저장 위치(CDN 등)가 바뀌어도 VITE_MEDIA_BASE_URL 만 바꾸면 돼요.
const BASE = (import.meta.env.VITE_MEDIA_BASE_URL ?? "/media/").replace(/\/?$/, "/");

export function mediaUrl(path: string): string {
  return BASE + path.replace(/^\/+/, "");
}
