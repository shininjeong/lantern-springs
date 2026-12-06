# 등불 온천 마을 · Lantern Springs

밤마다 신령님들이 쉬러 오는 언덕 온천 마을에서, **인력거로 신령 다섯 분을 각자 원하는 탕까지 빨리·살살 모셔다 드리는** 3D 오픈 월드 미니게임. 떠다니는 등불을 모으면 기록이 줄고, 신령님 인내심이 많이 남을수록 별과 팁을 더 받아요.

**플레이:** https://lantern-springs.shininjeong.workers.dev

- three.js `WebGPURenderer` (WebGPU, 안 되면 WebGL2 자동 전환 · `?renderer=webgl` 로 강제)
- Rapier 물리: 캐릭터 컨트롤러 · 레이캐스트 차량 · 강체+CCD · 회전 관절 · 센서 · 높이맵
- Cloudflare Worker 1개(화면 + `/api`) · Neon Postgres(싱가포르) + Hyperdrive
- 랭킹 · 방명록 (입력 검사, 한 사람당 횟수 제한)
- 모든 건물·인물·이름은 이 프로젝트의 오리지널 디자인 (코드로 만든 로우폴리 모델 → GLB/Meshopt)

## 조작
| PC | 모바일 | 하는 일 |
|---|---|---|
| WASD · Shift | 왼쪽 조이스틱 | 걷기·달리기 / 인력거 끌기 |
| 마우스 드래그 | 오른쪽 화면 드래그 | 둘러보기 |
| E | [타기] | 인력거 끌기·내리기, 탕 문 열기 |
| F | [잡기] | 나무통 잡기·던지기 |
| R | [↺] | 인력거 다시 세우기 (+5초) |
| Q · M · Esc | | 품질 · 소리 · 그만하기 |

## 개발
```bash
npm install
npm run dev            # 화면만 (Vite)
npm run preview        # 빌드 후 Worker + /api 로컬 실행 (.dev.vars 필요)
npm run db:migrate     # db/migrations 적용
npm run assets:build   # 3D 모델 GLB 다시 만들기
npm run deploy         # Cloudflare 배포
```
처음 설정(Neon DB · Hyperdrive · 비밀값 · 배포)은 `scripts/lantern_setup.sh` 참고. 프로젝트 규칙은 `AGENTS.md`, 기획은 `PRD.md`.
