// /api 호출. 실패하면 서버가 준 한국어 안내를 그대로 보여 줌.
export class ApiFail extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiFail(0, "인터넷 연결을 확인해 주세요.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiFail(res.status, (data as { message?: string }).message ?? "잠시 문제가 생겼어요.");
  return data as T;
}

export interface Top {
  rank: number;
  name: string;
  ms: number;
  lanterns: number;
  stars: number | null;
  renderer: string;
}
export interface Entry {
  name: string;
  message: string;
  at: string;
}

export const api = {
  startRun: (renderer: string, quality: string) =>
    call<{ runId: string }>("/api/runs/start", { method: "POST", body: JSON.stringify({ renderer, quality }) }),
  finishRun: (runId: string, name: string, durationMs: number, lanterns: number, stars: number) =>
    call<{ rank: number; bestMs: number; scoreMs: number; isBest: boolean }>(`/api/runs/${runId}/finish`, {
      method: "POST",
      body: JSON.stringify({ name, durationMs, guests: 5, lanterns, stars }),
    }),
  leaderboard: (fresh = false) => call<{ top: Top[] }>(`/api/leaderboard${fresh ? `?t=${Date.now()}` : ""}`),
  guestbook: (fresh = false) => call<{ entries: Entry[] }>(`/api/guestbook${fresh ? `?t=${Date.now()}` : ""}`),
  sign: (name: string, message: string) => call<{ ok: true }>("/api/guestbook", { method: "POST", body: JSON.stringify({ name, message }) }),
};
