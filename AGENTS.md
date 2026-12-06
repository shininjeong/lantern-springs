# 프로젝트 규칙 — Open World 3D

이 파일은 Claude Code · Codex · Gemini 등 모든 에이전트가 함께 따르는 규칙입니다. (`CLAUDE.md` 는 `@AGENTS.md` 로 이 파일을 불러옵니다.)

## 유형과 모듈
- 유형: **3D 월드** (three.js + Rapier 물리, Vite, TypeScript)
- 모듈 상태
  | 모듈 | 상태 |
  |---|---|
  | DB | **on** |
  | 3D 에셋 | **on** |
  | 실시간 | off |
  | 업로드 | off |
  | 영상 | off |
  | 비공개 미디어 | off |
- **켠 모듈의 규칙만 지키고, 꺼진 모듈의 리소스는 만들지 않습니다.** 실시간(Durable Objects·WebSocket·Neon Realtime), 업로드(R2 업로드·Neon Object Storage), 영상(Stream), 비공개 미디어(서명 URL·Access 보호 버킷)용 바인딩·버킷·테이블·코드를 추가하지 마세요. 설치된 관련 스킬이 있어도 쓰지 않습니다. 모듈을 켜야 하면 먼저 사람에게 물어보세요.

## 인프라
- **Worker 1개**가 화면 정적 파일(`dist`)과 `/api/*` 를 함께 처리합니다. (`wrangler.jsonc` 의 `assets` + `run_worker_first: ["/api/*"]`)
- Worker 실행 위치: `placement.region = "aws:ap-southeast-1"`
- DB: **Neon** (`aws-ap-southeast-1`) + **Hyperdrive**. Worker에서는 항상 `env.HYPERDRIVE.connectionString` 으로 연결하고, 요청마다 클라이언트를 새로 만듭니다. Neon 연결 문자열을 코드에 직접 넣지 않습니다.
- Worker 를 새로 만들거나 늘리지 않습니다. Pages·별도 API 서버도 만들지 않습니다.
- 배포: `main` 에 push 하면 Cloudflare Workers Builds 가 `npm run build` → `npx wrangler deploy` 를 자동 실행합니다. 결과 확인: `gh api repos/shininjeong/open-world-3d/commits/main/check-runs`

## 비밀값
- 비밀값은 **`wrangler secret put`(배포)** 과 **`.dev.vars`(로컬)** 에만 둡니다.
- `wrangler.jsonc` 의 `vars`, 소스 코드, `VITE_` 환경변수, Git 에 비밀값을 넣지 않습니다. `VITE_` 값은 브라우저에 공개됩니다.
- 예시는 `.dev.vars.example`, `.env.example` 에만 (가짜 값으로) 적습니다.

## 빌드·캐시·주소
- 빌드 파일은 **해시가 붙은 이름**(`assets/[name]-[hash].*`)으로 나오고, `public/_headers` 로 **1년 immutable 캐시**(`max-age=31536000, immutable`)를 겁니다. `index.html` 은 `no-cache`.
- 3D 모델·텍스처·이미지 등 **에셋 주소는 반드시 `src/lib/mediaUrl.ts` 의 `mediaUrl()` 하나로** 만듭니다. 문자열로 경로를 직접 쓰지 않습니다.
- `public/media/` 처럼 해시 없는 파일을 바꿀 때는 파일 이름에 버전을 붙입니다 (예: `world.v3.glb`).

## 3D 에셋
- 모델은 **GLB**, 지오메트리 압축은 **Meshopt 또는 Draco**, 텍스처는 **KTX2**(Basis). 로더는 `GLTFLoader` + `MeshoptDecoder`/`DRACOLoader` + `KTX2Loader` 조합을 씁니다.
- **첫 화면 로딩 합계 10MB 이내** (JS·폰트·첫 장면 에셋 포함). 나머지는 지연 로딩합니다.
- **품질 3단계** `low` / `medium` / `high` (`src/lib/quality.ts`). 새 효과·그림자·후처리는 단계별 값을 함께 정합니다.
- 목표 프레임: **모바일 30fps · 데스크톱 60fps**. 성능을 떨어뜨리는 변경은 `low` 단계에서 먼저 끌 수 있게 만듭니다.
- 글꼴은 **Pretendard** (`pretendard` 패키지, dynamic subset). 다른 웹폰트를 추가하지 않습니다.

## 데이터
- 위치·속도·회전·애니메이션 같은 **순간 상태(움직임)는 DB에 쓰지 않습니다.** 메모리(클라이언트)에서만 다룹니다.
- DB에는 오래 남아야 하는 데이터(계정, 저장 지점, 인벤토리, 설정 등)만 씁니다. 스키마 변경은 Neon 브랜치에서 먼저 시험합니다.

## 명령어
- `npm run dev` — 화면 개발 서버 (Vite)
- `npm run build` — 타입 검사 + 빌드 (`dist`)
- `npm run cf:dev` — `.dev.vars` 를 불러와 Worker 로 로컬 실행 (`/api`·Hyperdrive 포함)
- `npm run preview` — 빌드 후 `npm run cf:dev`
- `git push` (main) — **자동 빌드·배포 (기본 배포 방법)**
- `npm run deploy` — 수동 배포. 자동 배포가 실패했을 때만 사용
- `npx neonctl ...` — Neon 관리 (프로젝트 로컬 설치)

## 하지 말 것
- 보안 설정(Cloudflare·GitHub·Neon 권한, 방화벽, 접근 정책)을 바꾸지 않습니다.
- `node_modules`, `dist`, `.env`, `.dev.vars`, `.wrangler` 를 Git 에 올리지 않습니다.
