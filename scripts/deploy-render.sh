#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

for command_name in bun curl git; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required command not found: $command_name" >&2
    exit 1
  fi
done

if [[ -z "${RENDER_API_KEY:-}" || -z "${RENDER_SERVICE_ID:-}" ]]; then
  echo "Set RENDER_API_KEY and RENDER_SERVICE_ID after creating the Render Blueprint." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Commit and push changes before deploying; Render builds the connected branch." >&2
  exit 1
fi
if ! git rev-parse --verify '@{u}' >/dev/null 2>&1 ||
  [[ "$(git rev-parse HEAD)" != "$(git rev-parse '@{u}')" ]]; then
  echo "Push the current commit to its upstream branch before deploying." >&2
  exit 1
fi

echo "Checking existing Cloudflare storage; this reuses the configured D1 database and mine R2 bucket."
bunx wrangler whoami
bunx wrangler d1 list
bunx wrangler r2 bucket list
bunx wrangler d1 migrations list DB --remote

read -r -p "Apply pending D1 migrations and trigger the Render deploy? [y/N] " answer
if [[ ! "$answer" =~ ^[Yy]$ ]]; then
  echo "Deployment cancelled."
  exit 0
fi

bunx wrangler d1 migrations apply DB --remote

echo "Triggering the Render deploy for the latest pushed commit..."
curl --fail-with-body --silent --show-error \
  --request POST \
  --url "https://api.render.com/v1/services/${RENDER_SERVICE_ID}/deploys" \
  --header "Authorization: Bearer ${RENDER_API_KEY}" \
  --header "Accept: application/json" \
  --header "Content-Type: application/json" \
  --data '{"clearCache":"do_not_clear"}'
printf '\n'
echo "Render accepted the deploy request."
