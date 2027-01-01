#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required. Install it before deploying." >&2
  exit 1
fi

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "$node_major" != "22" ]]; then
  node22_bin=""
  for nvm_root in "${NVM_DIR:-}" "$HOME/.nvm" "$HOME/nvm"; do
    [[ -n "$nvm_root" && -d "$nvm_root/versions/node" ]] || continue
    for candidate in "$nvm_root"/versions/node/v22*/bin; do
      if [[ -x "$candidate/node" ]]; then
        node22_bin="$candidate"
        break 2
      fi
    done
  done

  if [[ -z "$node22_bin" ]]; then
    echo "Cloudflare builds require Node 22. Install it or run 'nvm use 22', then retry." >&2
    exit 1
  fi

  PATH="$node22_bin:$PATH"
  export PATH
  echo "Using Node $(node --version) for the OpenNext build."
fi

if [[ ! -t 0 ]]; then
  echo "Run this deployment setup from an interactive terminal." >&2
  exit 1
fi

confirm() {
  local answer
  read -r -p "$1 [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]]
}

existing_secret_names=()
pending_secret_names=()
declare -A pending_secret_values=()

worker_has_secret() {
  local existing_name
  for existing_name in "${existing_secret_names[@]}"; do
    [[ "$existing_name" == "$1" ]] && return 0
  done
  return 1
}

queue_secret() {
  pending_secret_names+=("$1")
  pending_secret_values["$1"]="$2"
}

trap 'unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM ADMIN_PASSWORD_HASH TURNSTILE_SECRET_KEY; unset pending_secret_values' EXIT

if [[ -n "$(git status --porcelain)" ]]; then
  echo "This working tree has uncommitted changes; deployment includes all of them:"
  git status --short
  if ! confirm "Deploy the full working tree, including every listed change?"; then
    echo "Stopped before building or changing Cloudflare resources."
    exit 0
  fi
fi

echo "Checking Cloudflare account and configured resources..."
bunx wrangler whoami
bunx wrangler d1 list
bunx wrangler r2 bucket list

if ! confirm "Are these resources in the account that owns diri.pp.ua, the configured D1 database, and bucket mine?"; then
  echo "Stopped before building or changing Cloudflare resources."
  exit 0
fi

echo "Checking which Worker secrets are already configured..."
if secret_list_output="$(bunx wrangler secret list --format=json 2>&1)"; then
  if ! secret_names="$(
    printf '%s' "$secret_list_output" |
      bun -e '
        const secrets = JSON.parse(await Bun.stdin.text());
        if (!Array.isArray(secrets) || secrets.some((secret) => typeof secret.name !== "string")) {
          process.exit(1);
        }
        for (const { name } of secrets) console.log(name);
      '
  )"; then
    echo "Could not read the Worker secret list. No secrets were changed." >&2
    exit 1
  fi
  while IFS= read -r secret_name; do
    [[ -n "$secret_name" ]] && existing_secret_names+=("$secret_name")
  done <<< "$secret_names"
elif [[ "$secret_list_output" == *'Worker "'*'not found'* ]]; then
  echo "No Worker exists yet; required secrets will be configured after its first deployment."
else
  printf '%s\n' "$secret_list_output" >&2
  exit 1
fi

if [[ -z "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" ]]; then
  for env_file in .env.local .env; do
    if [[ -f "$env_file" ]]; then
      NEXT_PUBLIC_TURNSTILE_SITE_KEY="$(
        bun --env-file="$env_file" -e 'process.stdout.write(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "")'
      )"
      [[ -n "$NEXT_PUBLIC_TURNSTILE_SITE_KEY" ]] && break
    fi
  done
fi

if [[ -z "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" ]]; then
  read -r -p "Turnstile public site key: " NEXT_PUBLIC_TURNSTILE_SITE_KEY
  if [[ -z "$NEXT_PUBLIC_TURNSTILE_SITE_KEY" ]]; then
    echo "The Turnstile site key is required." >&2
    exit 1
  fi
  NEXT_PUBLIC_TURNSTILE_SITE_KEY="$NEXT_PUBLIC_TURNSTILE_SITE_KEY" bun -e '
    const path = ".env.local";
    const current = await Bun.file(path).text().catch(() => "");
    const lines = current.split(/\r?\n/).filter((line) => !line.startsWith("NEXT_PUBLIC_TURNSTILE_SITE_KEY="));
    lines.push(`NEXT_PUBLIC_TURNSTILE_SITE_KEY=${JSON.stringify(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)}`);
    await Bun.write(path, `${lines.filter(Boolean).join("\n")}\n`);
  '
fi
export NEXT_PUBLIC_TURNSTILE_SITE_KEY

if worker_has_secret ADMIN_USERNAME; then
  echo "Keeping existing Worker secret ADMIN_USERNAME."
else
  if [[ -z "${ADMIN_USERNAME:-}" ]]; then
    read -r -p "Admin username: " ADMIN_USERNAME
  fi
  if [[ -z "$ADMIN_USERNAME" ]]; then
    echo "The admin username is required." >&2
    exit 1
  fi
  queue_secret ADMIN_USERNAME "$ADMIN_USERNAME"
fi

if worker_has_secret TURNSTILE_SECRET_KEY; then
  echo "Keeping existing Worker secret TURNSTILE_SECRET_KEY."
else
  if [[ -z "${TURNSTILE_SECRET_KEY:-}" ]]; then
    read -r -s -p "Turnstile secret key: " TURNSTILE_SECRET_KEY
    printf '\n'
  fi
  if [[ -z "$TURNSTILE_SECRET_KEY" ]]; then
    echo "The Turnstile secret key is required." >&2
    exit 1
  fi
  queue_secret TURNSTILE_SECRET_KEY "$TURNSTILE_SECRET_KEY"
fi

if worker_has_secret ADMIN_PASSWORD_HASH && [[ "${ROTATE_ADMIN_PASSWORD:-0}" != "1" ]]; then
  echo "Keeping existing Worker secret ADMIN_PASSWORD_HASH. Set ROTATE_ADMIN_PASSWORD=1 to replace it."
else
  if [[ "${ROTATE_ADMIN_PASSWORD:-0}" == "1" ]]; then
    unset ADMIN_PASSWORD_HASH
  fi
  if [[ -z "${ADMIN_PASSWORD_HASH:-}" ]]; then
    read -r -s -p "Admin password: " ADMIN_PASSWORD
    printf '\n'
    read -r -s -p "Confirm admin password: " ADMIN_PASSWORD_CONFIRM
    printf '\n'
    if [[ -z "$ADMIN_PASSWORD" || "$ADMIN_PASSWORD" != "$ADMIN_PASSWORD_CONFIRM" ]]; then
      unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM
      echo "Passwords must be non-empty and match." >&2
      exit 1
    fi
    ADMIN_PASSWORD_HASH="$(
      printf '%s' "$ADMIN_PASSWORD" |
        bun -e 'import { hashPassword } from "./src/lib/password.ts"; process.stdout.write(await hashPassword(await Bun.stdin.text()))'
    )"
    unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM
  fi
  queue_secret ADMIN_PASSWORD_HASH "$ADMIN_PASSWORD_HASH"
fi

if ! worker_has_secret ADMIN_PASSWORD_HASH || [[ "${ROTATE_ADMIN_PASSWORD:-0}" == "1" ]]; then
  if [[ ! "$ADMIN_PASSWORD_HASH" =~ ^\$pbkdf2-sha256\$100000\$[a-f0-9]{32}\$[a-f0-9]{64}$ ]]; then
    echo "Admin password hash must use PBKDF2-SHA-256 with 100,000 iterations." >&2
    exit 1
  fi
fi

echo "Running project checks and building the Worker..."
bun run lint
bun x tsc --noEmit
bun test
bun run build

if ! confirm "Continue with the Cloudflare deployment?"; then
  unset ADMIN_PASSWORD_HASH TURNSTILE_SECRET_KEY
  echo "Build complete; deployment cancelled."
  exit 0
fi

if confirm "Apply pending D1 migrations to the remote database first?"; then
  bunx wrangler d1 migrations apply DB --remote
else
  echo "Deployment cancelled because pending D1 migrations must be applied first." >&2
  exit 1
fi

bun run deploy

store_worker_secret() {
  local name="$1"
  local value="$2"
  printf '%s' "$value" | bunx wrangler secret put "$name"
}

if [[ "${#pending_secret_names[@]}" -gt 0 ]]; then
  echo "Setting newly provided Worker secrets..."
  for name in "${pending_secret_names[@]}"; do
    store_worker_secret "$name" "${pending_secret_values[$name]}"
  done
else
  echo "No required Worker secrets need updating."
fi
unset ADMIN_PASSWORD_HASH TURNSTILE_SECRET_KEY

optional_secrets=(
  LASTFM_USERNAME
  LASTFM_API_KEY
  SPOTIFY_CLIENT_ID
  SPOTIFY_CLIENT_SECRET
  SPOTIFY_REFRESH_TOKEN
  SPOTIFY_SP_DC
  PAXSENIX_API_KEY
  VPNAPI_API_KEY
  GITHUB_TOKEN
  DISCORD_WEBHOOK_URL
  DISCORD_BOT_TOKEN
  DISCORD_USER_TOKEN
  DISCORD_TOKEN
  TWITCH_CLIENT_ID
  TWITCH_CLIENT_SECRET
  LOCATION_SECRET
  LOCATION_UPDATE_SECRET
  JWT_SECRET
)

declare -A optional_secret_descriptions=(
  [LASTFM_USERNAME]="Last.fm username. Enables the music dashboard."
  [LASTFM_API_KEY]="Last.fm API key. Server-only. Enables Last.fm stats."
  [SPOTIFY_CLIENT_ID]="Spotify app client ID. Server-only. Enables Spotify synchronization."
  [SPOTIFY_CLIENT_SECRET]="Spotify app client secret. Server-only. Enables Spotify synchronization."
  [SPOTIFY_REFRESH_TOKEN]="Spotify user refresh token. Server-only. Enables now-playing and queue access."
  [SPOTIFY_SP_DC]="Spotify sp_dc cookie. Optional server-only credential for in-house Canvas resolution."
  [PAXSENIX_API_KEY]="PaxSenix API key. Optional server-only credential for YouTube Music search, Spotify Canvas, and media lookups."
  [VPNAPI_API_KEY]="VPNAPI.io API key. Optional server-only credential for IP security lookups."
  [GITHUB_TOKEN]="GitHub token. Optional server-only credential for higher REST API limits."
  [DISCORD_WEBHOOK_URL]="Discord webhook URL. Optional server-only credential for notifications."
  [DISCORD_BOT_TOKEN]="Discord bot token. Optional server-only credential for game and guild lookups."
  [DISCORD_USER_TOKEN]="Discord user token. Optional server-only credential for richer game lookups."
  [DISCORD_TOKEN]="Discord token fallback. Optional server-only credential for Discord integrations."
  [TWITCH_CLIENT_ID]="Twitch app client ID. Optional server-only credential for game lookups."
  [TWITCH_CLIENT_SECRET]="Twitch app client secret. Optional server-only credential for game lookups."
  [LOCATION_SECRET]="Location update secret. Optional server-only credential for location updates."
  [LOCATION_UPDATE_SECRET]="Alternate location update secret. Optional server-only credential."
  [JWT_SECRET]="JWT signing secret. Server-only. Used for visitor and admin session tokens."
)

read_optional_value() {
  local name="$1"
  local value="${!name:-}"

  if [[ -n "$value" ]]; then
    printf '%s' "$value"
    return
  fi

  for env_file in .env.local .env; do
    if [[ -f "$env_file" ]]; then
      value="$(
        bun --env-file="$env_file" -e "process.stdout.write(process.env.${name} ?? '')"
      )"
      if [[ -n "$value" ]]; then
        printf '%s' "$value"
        return
      fi
    fi
  done
}

for name in "${optional_secrets[@]}"; do
  if worker_has_secret "$name" && [[ "${REFRESH_OPTIONAL_SECRETS:-0}" != "1" ]]; then
    echo "Keeping existing optional Worker secret ${name}."
  elif confirm "Configure optional Worker secret ${name}? ${optional_secret_descriptions[$name]}"; then
    value="$(read_optional_value "$name")"
    if [[ -z "$value" ]]; then
      if [[ "$name" == "LASTFM_USERNAME" ]]; then
        read -r -p "${optional_secret_descriptions[$name]} Value: " value
      else
        read -r -s -p "${optional_secret_descriptions[$name]} Value: " value
        printf '\n'
      fi
    fi
    if [[ -z "$value" ]]; then
      echo "Skipped ${name}: no value was provided."
    else
      store_worker_secret "$name" "$value"
      unset value
    fi
  else
    echo "Skipped ${name}."
  fi
done

echo "Deployment setup finished. Verify the live routes and configured secrets."
