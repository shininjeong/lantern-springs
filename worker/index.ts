// Worker 하나가 화면 정적 파일과 /api 를 함께 처리합니다.
// 정적 파일은 assets 설정이 처리하고, /api/* 만 이 코드로 들어옵니다.

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  // Hyperdrive 를 만든 뒤 wrangler.jsonc 의 주석을 풀면 사용할 수 있어요.
  HYPERDRIVE?: { connectionString: string };
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, db: env.HYPERDRIVE ? "hyperdrive-bound" : "not-configured" });
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "not_found" }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
