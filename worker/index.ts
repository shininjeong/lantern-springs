// Worker 하나가 화면 정적 파일과 /api 를 함께 처리합니다.
// 정적 파일은 assets 설정이 처리하고, /api/* 만 이 코드로 들어옵니다.
import { handleApi, type Env } from "./api";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
