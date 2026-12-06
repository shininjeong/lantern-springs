#!/bin/bash
# 등불 온천 마을 — Mac 에서 한 번 실행:
#   프로젝트 받기 → 설치 → 로그인 확인 → Neon DB(싱가포르) → 마이그레이션 → Hyperdrive → 배포(비밀값 포함)
#   → 공개 전 비밀값 검사 → GitHub 공개 저장소
# 다시 실행해도 안전합니다 (이미 있는 건 그대로 씀).
# 비밀번호·연결 문자열은 화면에 출력하지 않고 .dev.vars(Git 제외)와 Hyperdrive 에만 넣습니다.
set -euo pipefail

NAME="lantern-springs"
DB_NAME="lantern-springs-db"
REGION="aws-ap-southeast-1"
DIR="$HOME/Projects/$NAME"

say() { printf "\n\033[1;33m▶ %s\033[0m\n" "$1"; }
ok() { printf "  ✅ %s\n" "$1"; }
fail() { printf "\n\033[1;31m❌ %s\033[0m\n" "$1"; exit 1; }
json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);console.log(($1)??'')}catch{console.log('')}})"; }

say "1/9 프로젝트 받기"
BUNDLE=$(ls -t "$HOME/Downloads/$NAME"*.bundle 2>/dev/null | head -1 || true)
if [ -d "$DIR/.git" ]; then
  if [ -n "$BUNDLE" ]; then git -C "$DIR" pull -q --no-rebase --no-edit "$BUNDLE" main; fi
else
  [ -n "$BUNDLE" ] || fail "다운로드 폴더에 $NAME.bundle 이 없어요. 채팅의 파일을 먼저 내려받아 주세요."
  git clone -q -b main "$BUNDLE" "$DIR"
  git -C "$DIR" remote remove origin
fi
cd "$DIR"
ok "$DIR (커밋 $(git rev-list --count HEAD)개)"

say "2/9 패키지 설치 (1~2분)"
npm install --no-fund --no-audit --loglevel=error
ok "설치 완료"

say "3/9 로그인 확인"
gh auth status >/dev/null 2>&1 || fail "GitHub 로그인이 필요해요: gh auth login --web"
npx wrangler whoami 2>&1 | grep -qiE "logged in|associated with the email" || fail "Cloudflare 로그인이 필요해요: npx wrangler login"
npx neonctl me -o json >/dev/null 2>&1 || fail "Neon 로그인이 필요해요: npx neonctl auth"
ok "GitHub · Cloudflare · Neon 로그인 확인"

say "4/9 Neon DB 준비 ($REGION)"
ORG=$(npx neonctl orgs list -o json 2>/dev/null | json "(Array.isArray(j)?j:(j.organizations||j.orgs||[]))[0]?.id" || true)
ORGFLAG=()
[ -n "$ORG" ] && ORGFLAG=(--org-id "$ORG")
PID=$(npx neonctl projects list ${ORGFLAG[@]+"${ORGFLAG[@]}"} -o json 2>/dev/null | json "(Array.isArray(j)?j:(j.projects||[])).find(p=>p.name==='$NAME')?.id" || true)
if [ -z "$PID" ]; then
  PID=$(npx neonctl projects create --name "$NAME" --region-id "$REGION" ${ORGFLAG[@]+"${ORGFLAG[@]}"} -o json | json "j.project?.id")
  [ -n "$PID" ] || fail "Neon 프로젝트를 만들지 못했어요."
  ok "새 프로젝트 $NAME ($PID)"
else
  ok "있는 프로젝트 사용 $NAME ($PID)"
fi
umask 077
CONN=$(npx neonctl connection-string --project-id "$PID" 2>/dev/null | tail -1)
[[ "$CONN" == postgres* ]] || fail "연결 문자열을 받지 못했어요."
PASS=$(node -e "console.log(decodeURIComponent(new URL(process.argv[1]).password))" "$CONN")
if [ -f .dev.vars ] && grep -q '^PERSON_SALT=' .dev.vars; then
  SALT=$(grep '^PERSON_SALT=' .dev.vars | head -1 | cut -d'"' -f2)
else
  SALT=$(openssl rand -hex 32)
fi
printf 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="%s"\nPERSON_SALT="%s"\n' "$CONN" "$SALT" > .dev.vars
ok ".dev.vars 에 연결 문자열·소금 저장 (화면에 표시 안 함, Git 제외)"
mask() { local s="$1"; s="${s//"$PASS"/****}"; s="${s//"$SALT"/****}"; printf '%s\n' "$s"; }

say "5/9 표 만들기 (마이그레이션)"
npm run -s db:migrate

say "6/9 Hyperdrive 연결"
HID=$(npx wrangler hyperdrive list 2>/dev/null | grep "$DB_NAME" | grep -oE '[0-9a-f]{32}' | head -1 || true)
if [ -z "$HID" ]; then
  OUT=$(npx wrangler hyperdrive create "$DB_NAME" --connection-string="$CONN" --update-config=false 2>&1 || true)
  HID=$(printf '%s' "$OUT" | grep -oE '[0-9a-f]{32}' | head -1 || true)
  [ -n "$HID" ] || { mask "$OUT" | tail -15; fail "Hyperdrive 를 만들지 못했어요."; }
  ok "새 Hyperdrive $DB_NAME ($HID)"
else
  ok "있는 Hyperdrive 사용 $DB_NAME ($HID)"
fi
node -e "
const fs=require('fs');const f='wrangler.jsonc';let s=fs.readFileSync(f,'utf8');
s=s.replace(/(\"binding\": \"HYPERDRIVE\",\s*\"id\": \")[0-9a-f]{32}(\")/, '\$1'+process.argv[1]+'\$2');fs.writeFileSync(f,s);" "$HID"
grep -q "$HID" wrangler.jsonc || fail "wrangler.jsonc 에 Hyperdrive id 를 넣지 못했어요."
if ! git diff --quiet wrangler.jsonc; then git commit -q -m "Hyperdrive($DB_NAME) 연결" wrangler.jsonc; fi
ok "wrangler.jsonc 연결"

say "7/9 빌드 · 배포 (Wrangler)"
npm run -s build >/dev/null 2>/tmp/lantern-build.log || { tail -20 /tmp/lantern-build.log; fail "빌드에 실패했어요."; }
SECF=$(mktemp)
printf '{"PERSON_SALT":"%s"}' "$SALT" > "$SECF"
OUT=$(npx wrangler deploy --secrets-file "$SECF" 2>&1) || { rm -f "$SECF"; mask "$OUT" | tail -20; fail "배포에 실패했어요."; }
rm -f "$SECF"
URL=$(printf '%s' "$OUT" | grep -oE "https://$NAME\.[a-z0-9-]+\.workers\.dev" | head -1 || true)
[ -n "$URL" ] || URL="https://$NAME.$(npx wrangler whoami 2>/dev/null | grep -oE '[a-z0-9-]+\.workers\.dev' | head -1)"
ok "배포: $URL"

say "8/9 공개 전 비밀값 검사 (Git 기록 전체)"
HIST=$(git log -p --all)
if printf '%s' "$HIST" | grep -qF -- "$PASS"; then fail "Git 기록에 DB 비밀번호가 있어요! 공개를 멈췄어요."; fi
if printf '%s' "$HIST" | grep -qF -- "$SALT"; then fail "Git 기록에 PERSON_SALT 가 있어요! 공개를 멈췄어요."; fi
if printf '%s' "$HIST" | grep -qE 'npg_[A-Za-z0-9]{8,}'; then fail "Git 기록에 Neon 비밀번호 형식이 있어요! 공개를 멈췄어요."; fi
if git ls-files | grep -qE '^(\.dev\.vars|\.env|\.neon)$'; then fail "비밀 파일이 Git 에 들어 있어요! 공개를 멈췄어요."; fi
ok "비밀값 없음"

say "9/9 GitHub 공개 저장소"
LOGIN=$(gh api user --jq .login)
if gh repo view "$LOGIN/$NAME" >/dev/null 2>&1; then
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$LOGIN/$NAME.git"
  git push -q -u origin main
else
  gh repo create "$NAME" --public --source=. --remote=origin --push \
    --description "등불 온천 마을 — 인력거로 손님을 탕까지 모시는 3D 오픈 월드 (three.js WebGPU · Rapier · Cloudflare Workers · Neon)"
fi
REPO="https://github.com/$LOGIN/$NAME"
ok "저장소: $REPO"

HEALTH=""
for _ in 1 2 3 4 5 6 7 8; do
  HEALTH=$(curl -s "$URL/api/health" || true)
  printf '%s' "$HEALTH" | grep -q '"db":"up"' && break
  sleep 5
done

printf "\n\033[1;32m▶ 끝! 아래 세 줄을 Claude 에게 보내 주세요\033[0m\n"
echo "배포: $URL"
echo "저장소: $REPO"
echo "상태: $HEALTH"
