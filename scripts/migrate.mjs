// db/migrations/*.sql 을 이름 순서대로, 아직 안 한 것만 적용합니다.
// 연결 문자열은 환경변수에서만 읽습니다 (화면에 출력하지 않음).
//   npm run db:migrate   (.dev.vars 를 불러와 실행)
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

const url = process.env.DATABASE_URL || process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE;
if (!url) {
  console.error("❌ DATABASE_URL 이 없어요. .dev.vars 에 CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE 를 넣어 주세요.");
  process.exit(1);
}

const dir = new URL("../db/migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const done = new Set((await client.query("SELECT version FROM schema_migrations")).rows.map((r) => r.version));
  let applied = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(new URL(f, dir), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [f]);
      await client.query("COMMIT");
      console.log(`✅ 적용: ${f}`);
      applied++;
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`${f} 적용 실패: ${err.message}`);
    }
  }
  if (!applied) console.log("✅ 이미 최신이에요 (적용할 마이그레이션 없음)");
} finally {
  await client.end();
}
