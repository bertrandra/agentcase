#!/usr/bin/env bash
# Deploys AgentCase to a SiteGround site: builds the single offline HTML (app/dist/index.html) and installs it as index.html, plus its versioned
# copy (AgentCase_vX_Y_EN.html, named like `npm run release`), in the site's folder. Nothing else in that folder is touched or deleted.
#
# Two ways to run it:
#   - ON THE SERVER (a deploy tool that checks the repository out on the SiteGround account, e.g. in ~/app, and runs this script): no SG_HOST;
#     the files are copied into the web folder. The web folder is SG_PATH, or else, when the account holds one site (~/www/<domain>/public_html),
#     that site's public_html/agentcase (https://<domain>/agentcase/), so the site's own home page is never replaced unless SG_PATH says so.
#   - FROM ANOTHER COMPUTER: set SG_HOST, SG_USER, SG_PATH; the files go over SSH (SiteGround: port 18765, key authentication).
#
# Settings: environment variables, or a local file scripts/deploy.env (git-ignored; copy scripts/deploy.env.example):
#   SG_PATH   target folder (on the server: absolute or relative to $HOME, e.g. www/example.com/public_html/agentcase)
#   SG_HOST, SG_USER   SSH host and user (Site Tools > Devs > SSH Keys Manager): only to deploy from another computer
#   SG_PORT   SSH port (default 18765)      SG_KEY   private key file (default: ssh's own)
#   SG_URL    public URL of the deployed page, checked after the install (HTTP 200)          optional
#
# Usage: scripts/deploy.sh [--dry-run] [--skip-build] [--no-index] [--env FILE]
#   --dry-run      check the target and the tools, build, show what would be installed; install nothing
#   --skip-build   install the existing app/dist/index.html
#   --no-index     install only the versioned file (index.html stays as it is)
#   --env FILE     read the settings from FILE instead of scripts/deploy.env
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/scripts/deploy.env"
DRY=0 BUILD=1 INDEX=1
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run|--check|--test) DRY=1 ;;
    --skip-build) BUILD=0 ;;
    --no-index) INDEX=0 ;;
    --env) shift; ENV_FILE="${1:?--env needs a file}" ;;
    -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done
fail() { echo "deploy: $*" >&2; exit 1; }

# shellcheck disable=SC1090
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
SG_PORT="${SG_PORT:-18765}"

# 0. where to: over SSH (SG_HOST) or into a folder of this account
if [ -n "${SG_HOST:-}" ]; then
  MODE=ssh
  [ -n "${SG_USER:-}" ] && [ -n "${SG_PATH:-}" ] || fail "with SG_HOST, set SG_USER and SG_PATH too (in $ENV_FILE, see scripts/deploy.env.example)"
  DEST="$SG_PATH"
else
  MODE=local
  if [ -n "${SG_PATH:-}" ]; then
    case "$SG_PATH" in /*) DEST="$SG_PATH" ;; *) DEST="$HOME/$SG_PATH" ;; esac
  else
    sites=()
    for d in "$HOME"/www/*/public_html; do [ -d "$d" ] && sites+=("$d"); done
    if [ ${#sites[@]} -eq 1 ]; then
      DEST="${sites[0]}/agentcase"
    elif [ ${#sites[@]} -eq 0 ]; then
      fail "no SG_PATH and no site folder found in $HOME/www/*/public_html: set SG_PATH (the web folder) in $ENV_FILE or in the deploy tool's environment"
    else
      fail "no SG_PATH and several sites on this account (${sites[*]#"$HOME/"}): set SG_PATH, e.g. SG_PATH=${sites[0]#"$HOME/"}/agentcase"
    fi
  fi
fi
echo "== target ($MODE): ${SG_USER:+$SG_USER@$SG_HOST:}$DEST"

# 1. build (tsc + vite: the single HTML file); Vite needs Node.js 20.19 or later
if [ "$BUILD" -eq 1 ]; then
  command -v npm >/dev/null 2>&1 || fail "npm not found: install Node.js 22 on this machine (on SiteGround: nvm, or Site Tools > Devs > Node.js), or build elsewhere and use --skip-build"
  major="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$major" -ge 20 ] || fail "Node.js $(node -v) is too old to build (20.19 or later, 22 recommended)"
  echo "== build (node $(node -v), npm $(npm -v))"
  (cd "$ROOT/app" && npm ci --no-audit --no-fund && npm run build)
fi
HTML="$ROOT/app/dist/index.html"
[ -f "$HTML" ] || fail "no $HTML: run without --skip-build"

# 2. the versioned name, from the page's <title> ("AgentCase v22.0 — ..."), as scripts/release.mjs names it
TAG="$(grep -o '<title>AgentCase v[0-9][0-9.]*[^ ]*' "$HTML" | head -n1 | sed 's/<title>AgentCase //')"
[ -n "$TAG" ] || fail "no version tag in the <title> of $HTML"
VERSIONED="AgentCase_${TAG//./_}_EN.html"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp "$HTML" "$STAGE/$VERSIONED"
if [ "$INDEX" -eq 1 ]; then cp "$HTML" "$STAGE/index.html"; fi
FILES="$(cd "$STAGE" && ls | tr '\n' ' ')"
echo "== files: $FILES($(du -h "$HTML" | cut -f1) each)"
if [ "$DRY" -eq 1 ]; then
  echo "== dry run: nothing installed"
  exit 0
fi

# 3. install
if [ "$MODE" = local ]; then
  mkdir -p "$DEST"
  for f in "$STAGE"/*; do   # each file replaced in one step: a visitor never gets a half-written page
    cp "$f" "$DEST/.$(basename "$f").tmp" && chmod 644 "$DEST/.$(basename "$f").tmp" && mv -f "$DEST/.$(basename "$f").tmp" "$DEST/$(basename "$f")"
  done
  # shellcheck disable=SC2086
  (cd "$DEST" && ls -l $FILES)
else
  SSH_OPTS=(-p "$SG_PORT" -o StrictHostKeyChecking=accept-new)
  [ -n "${SG_KEY:-}" ] && SSH_OPTS+=(-i "$SG_KEY")
  TARGET="$SG_USER@$SG_HOST:$DEST/"
  ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "mkdir -p '$DEST'"
  if command -v rsync >/dev/null 2>&1; then
    rsync -avz --chmod=F644 -e "ssh ${SSH_OPTS[*]}" "$STAGE"/ "$TARGET"
  else
    scp -P "$SG_PORT" ${SG_KEY:+-i "$SG_KEY"} -o StrictHostKeyChecking=accept-new "$STAGE"/* "$TARGET"
    ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "cd '$DEST' && chmod 644 $FILES"
  fi
  ssh "${SSH_OPTS[@]}" "$SG_USER@$SG_HOST" "cd '$DEST' && ls -l $FILES"
fi

# 4. check the public page (optional)
if [ -n "${SG_URL:-}" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' "$SG_URL")"
  echo "== $SG_URL → HTTP $code"
  [ "$code" = 200 ] || fail "the page does not answer 200"
fi
echo "== deployed $TAG to $DEST"
