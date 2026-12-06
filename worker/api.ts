import { Client } from "pg";
import { ApiError, UUID_RE, checkOrigin, readJson, validEnum, validInt, validMessage, validName } from "./validate";

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  HYPERDRIVE: { connectionString: string };
  PERSON_SALT?: string;
}

// 한 사람당 제한
const LIMITS = {
  startPerHour: 30,
  finishPerHour: 20,
  guestbookPerDay: 3,
  guestbookPerMinute: 1,
};
const MIN_REAL_MS = 90_000; // 손님 5명을 90초 안에 안내하는 건 불가능 → 거절
const MAX_LANTERNS = 15; // 월드에 떠 있는 등불 수 (src/game/lanterns.ts 와 같아야 함)
const CLOCK_SLACK_MS = 3_000; // 서버가 잰 시간보다 빠르게 적으면 거절 (통신 지연 여유 3초)

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });

async function personHash(request: Request, env: Env) {
  if (!env.PERSON_SALT) throw new ApiError(500, "config", "서버 설정이 아직 안 됐어요.");
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const data = new TextEncoder().encode(`${env.PERSON_SALT}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 요청마다 새 연결 (Hyperdrive 가 실제 연결을 모아 둠)
async function withDb<T>(env: Env, ctx: ExecutionContext, fn: (db: Client) => Promise<T>) {
  const db = new Client({ connectionString: env.HYPERDRIVE.connectionString });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    ctx.waitUntil(db.end());
  }
}

export async function handleApi(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method;
  try {
    if (method === "POST") checkOrigin(request);

    if (path === "/api/health" && method === "GET") {
      const db = await withDb(env, ctx, async (c) => (await c.query("SELECT 1 AS ok")).rows[0]?.ok === 1).catch(() => false);
      return json({ ok: true, db: db ? "up" : "down" });
    }

    if (path === "/api/runs/start" && method === "POST") {
      const body = await readJson(request);
      const renderer = validEnum(body.renderer, ["webgpu", "webgl"] as const, "bad_renderer");
      const quality = validEnum(body.quality, ["low", "medium", "high"] as const, "bad_quality");
      const person = await personHash(request, env);
      return await withDb(env, ctx, async (db) => {
        const { rows } = await db.query(
          "SELECT count(*)::int AS n FROM runs WHERE person_hash = $1 AND started_at > now() - interval '1 hour'",
          [person],
        );
        if (rows[0].n >= LIMITS.startPerHour) throw new ApiError(429, "too_many_runs", "잠시 쉬었다가 다시 시작해 주세요. (1시간에 30판까지)");
        const r = await db.query(
          "INSERT INTO runs (person_hash, renderer, quality) VALUES ($1, $2, $3) RETURNING id, started_at",
          [person, renderer, quality],
        );
        return json({ runId: r.rows[0].id, startedAt: r.rows[0].started_at }, 201);
      });
    }

    const finish = path.match(/^\/api\/runs\/([^/]+)\/finish$/);
    if (finish && method === "POST") {
      const runId = finish[1];
      if (!UUID_RE.test(runId)) throw new ApiError(400, "bad_run", "판 번호가 올바르지 않아요.");
      const body = await readJson(request);
      const name = validName(body.name, 2, 12);
      const durationMs = validInt(body.durationMs, 30_000, 1_800_000, "bad_duration");
      validInt(body.guests, 5, 5, "bad_guests");
      const lanterns = body.lanterns === undefined ? 0 : validInt(body.lanterns, 0, MAX_LANTERNS, "bad_lanterns");
      const stars = body.stars === undefined ? null : validInt(body.stars, 5, 15, "bad_stars");
      if (durationMs < MIN_REAL_MS) throw new ApiError(400, "impossible", "이 기록은 받을 수 없어요.");
      const person = await personHash(request, env);
      return await withDb(env, ctx, async (db) => {
        const lim = await db.query(
          "SELECT count(*)::int AS n FROM runs WHERE person_hash = $1 AND status = 'finished' AND finished_at > now() - interval '1 hour'",
          [person],
        );
        if (lim.rows[0].n >= LIMITS.finishPerHour) throw new ApiError(429, "too_many_finishes", "기록은 1시간에 20번까지 올릴 수 있어요.");
        const upd = await db.query(
          `UPDATE runs
              SET status = 'finished', finished_at = now(), player_name = $2, duration_ms = $3, guests_served = 5,
                  lanterns = $6, stars = $7
            WHERE id = $1 AND person_hash = $4 AND status = 'started'
              AND started_at > now() - interval '30 minutes'
              AND $3 >= extract(epoch FROM (now() - started_at)) * 1000 - $5
          RETURNING id`,
          [runId, name, durationMs, person, CLOCK_SLACK_MS, lanterns, stars],
        );
        if (!upd.rowCount) {
          const chk = await db.query(
            "SELECT status, person_hash = $2 AS mine, started_at > now() - interval '30 minutes' AS fresh FROM runs WHERE id = $1",
            [runId, person],
          );
          const r = chk.rows[0];
          if (!r || !r.mine) throw new ApiError(404, "run_not_found", "이 판을 찾을 수 없어요.");
          if (r.status === "finished") throw new ApiError(409, "already_finished", "이미 제출한 판이에요.");
          if (!r.fresh) throw new ApiError(410, "run_expired", "너무 오래된 판이에요. 새로 시작해 주세요.");
          throw new ApiError(400, "too_fast", "서버가 잰 시간보다 빠른 기록은 받을 수 없어요.");
        }
        const scoreMs = durationMs - lanterns * 1000;
        const best = await db.query("SELECT score_ms FROM leaderboard WHERE player_name = $1", [name]);
        const bestMs: number = best.rows[0].score_ms;
        const rank = await db.query(
          "SELECT count(*)::int + 1 AS rank FROM leaderboard WHERE score_ms < $1 AND player_name <> $2",
          [bestMs, name],
        );
        return json({ rank: rank.rows[0].rank, bestMs, scoreMs, isBest: bestMs === scoreMs });
      });
    }

    if (path === "/api/leaderboard" && method === "GET") {
      return await withDb(env, ctx, async (db) => {
        const { rows } = await db.query(
          "SELECT player_name, score_ms, lanterns, stars, renderer FROM leaderboard ORDER BY score_ms, finished_at LIMIT 20",
        );
        const top = rows.map((r, i) => ({
          rank: i + 1,
          name: r.player_name,
          ms: r.score_ms,
          lanterns: r.lanterns,
          stars: r.stars,
          renderer: r.renderer,
        }));
        return json({ top }, 200, { "cache-control": "public, max-age=30" });
      });
    }

    if (path === "/api/guestbook" && method === "GET") {
      return await withDb(env, ctx, async (db) => {
        const { rows } = await db.query(
          "SELECT name, message, created_at FROM guestbook WHERE NOT hidden ORDER BY created_at DESC LIMIT 30",
        );
        return json({ entries: rows.map((r) => ({ name: r.name, message: r.message, at: r.created_at })) }, 200, { "cache-control": "public, max-age=15" });
      });
    }

    if (path === "/api/guestbook" && method === "POST") {
      const body = await readJson(request);
      const name = validName(body.name, 1, 12);
      const message = validMessage(body.message);
      const person = await personHash(request, env);
      return await withDb(env, ctx, async (db) => {
        const { rows } = await db.query(
          `SELECT count(*)::int AS day,
                  count(*) FILTER (WHERE created_at > now() - interval '1 minute')::int AS minute
             FROM guestbook WHERE person_hash = $1 AND created_at > now() - interval '1 day'`,
          [person],
        );
        if (rows[0].day >= LIMITS.guestbookPerDay) throw new ApiError(429, "guestbook_daily", "방명록은 하루에 3번까지 남길 수 있어요.");
        if (rows[0].minute >= LIMITS.guestbookPerMinute) throw new ApiError(429, "guestbook_slow", "1분 뒤에 다시 남겨 주세요.");
        await db.query("INSERT INTO guestbook (name, message, person_hash) VALUES ($1, $2, $3)", [name, message, person]);
        return json({ ok: true }, 201);
      });
    }

    throw new ApiError(404, "not_found", "없는 주소예요.");
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.code, message: err.message }, err.status);
    console.error(JSON.stringify({ msg: "api_error", path, error: String((err as Error)?.message ?? err) }));
    return json({ error: "server", message: "잠시 문제가 생겼어요. 다시 시도해 주세요." }, 500);
  }
}
