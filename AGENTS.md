# 프로젝트 규칙 — 등불 온천 마을 (Lantern Springs)

이 파일은 Claude Code · Codex · Gemini 등 모든 에이전트가 함께 따르는 규칙입니다. (`CLAUDE.md` 는 `@AGENTS.md` 로 이 파일을 불러옵니다.)

## 무엇을 만드는가
- 밤의 오리지널 온천 마을에서 **인력거로 신령 손님 5분을 각자 주문한 탕까지 빨리·살살 안내**하는 3D 오픈 월드 게임. 기획은 `PRD.md`.
- 실제 작품(영화·애니메이션)의 건물·캐릭터·이름은 쓰지 않습니다. 모든 디자인은 이 프로젝트의 오리지널.

## 유형과 모듈
- 유형: **3D 월드** (three.js `three/webgpu` + Rapier 물리, Vite, TypeScript)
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
- Worker 이름 **`lantern-springs`** → `https://lantern-springs.shininjeong.workers.dev`, 저장소 `shininjeong/lantern-springs`(공개)
- 배포: **`npm run deploy`** (Wrangler). 이 저장소는 Workers Builds 자동 배포가 아직 연결돼 있지 않습니다.
- 처음 설치·DB·Hyperdrive·비밀값·배포는 `scripts/lantern_setup.sh` 가 한 번에 합니다. 다시 실행해도 안전합니다.

## 비밀값
- 비밀값은 **`wrangler secret put`(배포)** 과 **`.dev.vars`(로컬)** 에만 둡니다. 이 앱의 비밀값: `PERSON_SALT`(사람 구분 해시용), DB 연결 문자열(로컬 `.dev.vars` 의 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`, 배포는 Hyperdrive 안).
- 연결 문자열·비밀번호를 화면에 출력하거나 커밋 메시지·로그에 남기지 않습니다. 공개 저장소라 Git 기록 전체가 공개됩니다.
- `wrangler.jsonc` 의 `vars`, 소스 코드, `VITE_` 환경변수, Git 에 비밀값을 넣지 않습니다. `VITE_` 값은 브라우저에 공개됩니다.
- 예시는 `.dev.vars.example`, `.env.example` 에만 (가짜 값으로) 적습니다.

## 빌드·캐시·주소
- 빌드 파일은 **해시가 붙은 이름**(`assets/[name]-[hash].*`)으로 나오고, `public/_headers` 로 **1년 immutable 캐시**(`max-age=31536000, immutable`)를 겁니다. `index.html` 은 `no-cache`.
- 3D 모델·텍스처·이미지 등 **에셋 주소는 반드시 `src/lib/mediaUrl.ts` 의 `mediaUrl()` 하나로** 만듭니다. 문자열로 경로를 직접 쓰지 않습니다.
- `public/media/` 처럼 해시 없는 파일을 바꿀 때는 파일 이름에 버전을 붙입니다 (예: `world.v3.glb`).

## 3D 에셋
- 모델은 `scripts/build-models.mjs` 가 코드로 만들어 `public/media/models/village.vN.glb` 하나로 저장합니다 (`npm run assets:build`). 모양을 바꾸면 파일 이름 버전(`vN`)을 올리고 `src/world/assets.ts` 도 같이 바꿉니다.
- GLB 안의 `col_` 노드 = 충돌 상자(크기 = scale). 화면에는 안 그립니다.
- 모델은 **GLB**, 지오메트리 압축은 **Meshopt 또는 Draco**, 텍스처는 **KTX2**(Basis). 로더는 `GLTFLoader` + `MeshoptDecoder`/`DRACOLoader` + `KTX2Loader` 조합을 씁니다.
- **첫 화면 로딩 합계 10MB 이내** (JS·폰트·첫 장면 에셋 포함). 나머지는 지연 로딩합니다.
- **품질 3단계** `low` / `medium` / `high` (`src/lib/quality.ts`). 새 효과·그림자·후처리는 단계별 값을 함께 정합니다.
- 목표 프레임: **모바일 30fps · 데스크톱 60fps**. 성능을 떨어뜨리는 변경은 `low` 단계에서 먼저 끌 수 있게 만듭니다.
- 글꼴은 **Pretendard** (`pretendard` 패키지, dynamic subset). 다른 웹폰트를 추가하지 않습니다.

## 데이터
- 위치·속도·회전·애니메이션 같은 **순간 상태(움직임)는 DB에 쓰지 않습니다.** 메모리(클라이언트)에서만 다룹니다. DB 에 쓰는 것은 판 시작·끝(`runs`: 실제 시간·등불 수·별 합계)과 방명록(`guestbook`)뿐. 인내심·말풍선·불꽃 같은 진행 중 상태는 저장하지 않습니다. 받은 인력거·고른 인력거는 기기(localStorage)에만 둡니다.
- 표는 **`db/migrations/NNNN_이름.sql` 마이그레이션 파일로만** 만들고 바꿉니다. 이미 적용된 파일은 고치지 말고 새 파일을 추가합니다. 적용: `npm run db:migrate`.
- 스키마 변경은 Neon 브랜치에서 먼저 시험합니다.

## /api 규칙 (`worker/`)
- POST 는 같은 사이트 Origin·JSON·2KB 이하만. 모든 입력은 `worker/validate.ts` 로 검사합니다 (길이·글자 종류·범위·링크 금지).
- 한 사람당 제한(사람 = `SHA-256(PERSON_SALT + IP)`, 원래 IP 저장 안 함): 시작 1시간 30번, 기록 제출 1시간 20번, 방명록 하루 3번·1분 1번.
- 기록은 서버가 잰 시간(시작~끝)보다 빠르면 거절, 90초 미만 거절, 같은 판 두 번 제출 불가.
- 사용자 글은 화면에서 항상 `textContent` 로 표시합니다 (HTML 로 넣지 않음).

## 물리 (Rapier)
- 주인공 = 캐릭터 컨트롤러, 인력거 = 레이캐스트 차량 컨트롤러(바퀴 광선은 센서 제외), 나무통 = 강체+CCD, 탕 문 = 회전 관절+모터, 구역 = 센서, 지형 = 높이맵, 떠다니는 등불 = 물리 없이 거리 검사. 물리는 1/60초 고정 간격.

## 확인용 주소 옵션
- `?renderer=webgl` WebGL2 강제 · `?quality=low|medium|high` · `?touch=1` 터치 조작 보기 · `?test=1` 자동 확인용 `window.__refs` (서버 검사에는 영향 없음)

## 명령어
- `npm run dev` — 화면 개발 서버 (Vite)
- `npm run build` — 타입 검사 + 빌드 (`dist`)
- `npm run cf:dev` — `.dev.vars` 를 불러와 Worker 로 로컬 실행 (`/api`·Hyperdrive 포함)
- `npm run preview` — 빌드 후 `npm run cf:dev`
- `npm run deploy` — 빌드 후 Cloudflare 배포
- `npm run db:migrate` — DB 마이그레이션 적용 (`.dev.vars` 연결 문자열 사용)
- `npm run assets:build` — 3D 모델 GLB 다시 만들기
- `npm run check:worker` — Worker 타입 검사
- `npx neonctl ...` — Neon 관리 (프로젝트 로컬 설치)

## 하지 말 것
- 보안 설정(Cloudflare·GitHub·Neon 권한, 방화벽, 접근 정책)을 바꾸지 않습니다.
- `node_modules`, `dist`, `.env`, `.dev.vars`, `.wrangler` 를 Git 에 올리지 않습니다.
