#!/usr/bin/env bash
# Deploys AgentCase to a SiteGround site: builds the single offline HTML (app/dist/index.html) and uploads it over SSH (SiteGround: port 18765,
# key authentication) as index.html, plus its versioned copy (AgentCase_vX_Y_EN.html, named like `npm run release`), into the site's folder.
# Nothing else on the server is touched or deleted.
#
# Settings: environment variables, or a local file tools/deploy-siteground.env (git-ignored; copy tools/deploy-siteground.env.example):
#   SG_HOST   SSH host shown in Site Tools > Devs > SSH Keys Manager (e.g. ssh.example.com or the server's IP)    required
#   SG_USER   SSH user (e.g. u123-abcdefgh)                                                                        required
#   SG_PATH   target folder on the server (e.g. www/example.com/public_html, or .../public_html/agentcase)         required
#   SG_PORT   SSH port                                                                                             default 18765
#   SG_KEY    private key file                                                                                     default: ssh's own
#   SG_URL    public URL of the deployed page, checked after the upload (HTTP 200)                                optional
#
# Usage: tools/deploy-siteground.sh [--dry-run] [--skip-build] [--no-index] [--env FILE]
#   --dry-run      build and show what would be uploaded, upload nothing
#   --skip-build   upload the existing app/dist/index.html
#   --no-index     upload only the versioned file (index.html on the server stays as it is)
#   --env FILE     read the settings from FILE instead of tools/deploy-siteground.env
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/tools/deploy-siteground.env"
DRY=0 BUILD=1 INDEX=1
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --skip-build) BUILD=0 ;;
    --no-index) INDEX=0 ;;
    --env) shift; ENV_FILE="${1:?--env needs a file}" ;;
    -h|--help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done

# shellcheck disable=SC1090
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
SG_PORT="${SG_PORT:-18765}"
missing=()
for v in SG_HOST SG_USER SG_PATH; do [ -n "${!v:-}" ] || missing+=("$v"); done
if [ ${#missing[@]} -gt 0 ] && [ "$DRY" -eq 0 ]; then
  echo "missing setting(s): ${missing[*]} — set them in $ENV_FILE (see tools/deploy-siteground.env.example) or in the environment" >&2
  exit 2
fi

# 1. build (tsc + vite: the single HTML file)
if [ "$BUILD" -eq 1 ]; then
  echo "== build"
  (cd "$ROOT/app" && { [ -d node_modules ] || npm ci; } && npm run build)
fi
HTML="$ROOT/app/dist/index.html"
[ -f "$HTML" ] || { echo "no $HTML: run without --skip-build" >&2; exit 1; }

# 2. the versioned name, from the page's <title> ("AgentCase v22.0 — ..."), as scripts/release.mjs names it
TAG="$(grep -o '<title>AgentCase v[0-9][0-9.]*[^ ]*' "$HTML" | head -n1 | sed 's/<title>AgentCase //')"
[ -n "$TAG" ] || { echo "no version tag in the <title> of $HTML" >&2; exit 1; }
VERSIONED="AgentCase_${TAG//./_}_EN.html"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp "$HTML" "$STAGE/$VERSIONED"
[ "$INDEX" -eq 1 ] && cp "$HTML" "$STAGE/index.html"
echo "== files ($(du -h "$HTML" | cut -f1) each)"
ls -1 "$STAGE"

TARGET="${SG_USER:-USER}@${SG_HOST:-HOST}:${SG_PATH:-PATH}/"
SSH_OPTS=(-p "$SG_PORT" -o StrictHostKeyChecking=accept-new)
[ -n "${SG_KEY:-}" ] && SSH_OPTS+=(-i "$SG_KEY")
if [ "$DRY" -eq 1 ]; then
  echo "== dry run: would upload to $TARGET (port $SG_PORT)"
  exit 0
fi

# 3. upload: rsync when present (only what changed, kept atomic by its temp file), else scp
echo "== upload to $TARGET"
ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "mkdir -p '$SG_PATH'"
if command -v rsync >/dev/null 2>&1; then
  rsync -avz --chmod=F644 -e "ssh ${SSH_OPTS[*]}" "$STAGE"/ "$TARGET"
else
  scp -P "$SG_PORT" ${SG_KEY:+-i "$SG_KEY"} -o StrictHostKeyChecking=accept-new "$STAGE"/* "$TARGET"
  ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "cd '$SG_PATH' && chmod 644 $(cd "$STAGE" && ls | tr '\n' ' ')"
fi
ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "cd '$SG_PATH' && ls -l $(cd "$STAGE" && ls | tr '\n' ' ')"

# 4. check the public page (optional)
if [ -n "${SG_URL:-}" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' "$SG_URL")"
  echo "== $SG_URL → HTTP $code"
  [ "$code" = 200 ] || { echo "the page does not answer 200" >&2; exit 1; }
fi
echo "== deployed $TAG"
