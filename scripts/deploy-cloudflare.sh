#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required. Install it before deploying." >&2
  exit 1
fi

if ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 17) ? 0 : 1)'; then
  echo "SvelteKit builds require Node.js 22.17 or newer." >&2
  exit 1
fi

if ! command -v cf >/dev/null 2>&1; then
  echo "The Cloudflare CLI is required to deploy this project. Install it with: npm install --global cf" >&2
  exit 1
fi

if [[ "${AUTO_CONFIRM_DEPLOY:-0}" != "0" && "${AUTO_CONFIRM_DEPLOY:-0}" != "1" ]]; then
  echo "AUTO_CONFIRM_DEPLOY must be 0 or 1." >&2
  exit 2
fi

if [[ ! -t 0 && "${AUTO_CONFIRM_DEPLOY:-0}" != "1" ]]; then
  echo "Run this deployment setup from an interactive terminal." >&2
  exit 1
fi

require_interactive_input() {
  if [[ ! -t 0 ]]; then
    echo "$1 is required for a non-interactive deployment; provide it through the environment or a local env file." >&2
    exit 1
  fi
}

confirm() {
  local answer
  read -r -p "$1 [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]]
}

confirm_required() {
  if [[ "${AUTO_CONFIRM_DEPLOY:-0}" == "1" ]]; then
    printf '%s [AUTO_CONFIRM_DEPLOY=1: yes]\n' "$1"
    return 0
  fi
  confirm "$1"
}

confirm_optional() {
  if [[ "${AUTO_CONFIRM_DEPLOY:-0}" == "1" ]]; then
    return 1
  fi
  confirm "$1"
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

inspect_worker_site_key() {
  local status_json active_versions version_id version_json binding_status result="matches" saw_active=0

  if ! status_json="$(bunx wrangler deployments status --json)"; then
    return 2
  fi
  if ! active_versions="$(
    printf '%s' "$status_json" |
      bun -e '
        const status = JSON.parse(await Bun.stdin.text());
        if (!Array.isArray(status.versions)) throw new Error("Worker deployment status has no versions list.");
        for (const version of status.versions) {
          if (typeof version.version_id !== "string" || typeof version.percentage !== "number") {
            throw new Error("Worker deployment status contains an invalid version.");
          }
          if (version.percentage > 0) console.log(version.version_id);
        }
      '
  )"; then
    return 2
  fi
  [[ -n "$active_versions" ]] || { printf 'no_active_deployment\n'; return 0; }

  while IFS= read -r version_id; do
    [[ -n "$version_id" ]] || continue
    saw_active=1
    if ! version_json="$(bunx wrangler versions view "$version_id" --json)"; then
      return 2
    fi
    if ! binding_status="$(
      printf '%s' "$version_json" |
        NEXT_PUBLIC_TURNSTILE_SITE_KEY="$NEXT_PUBLIC_TURNSTILE_SITE_KEY" bun -e '
          const version = JSON.parse(await Bun.stdin.text());
          const binding = version.resources?.bindings?.find(({ name }) => name === "NEXT_PUBLIC_TURNSTILE_SITE_KEY");
          if (!binding) console.log("missing");
          else if (binding.type !== "plain_text") console.log("wrong_type");
          else if (typeof binding.text !== "string" || binding.text.length === 0) console.log("empty");
          else console.log(binding.text === process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? "matches" : "different");
        '
    )"; then
      return 2
    fi
    if [[ "$binding_status" != "matches" ]]; then
      result="$binding_status"
    fi
  done <<< "$active_versions"

  [[ "$saw_active" == "1" ]] || { printf 'no_active_deployment\n'; return 0; }
  printf '%s\n' "$result"
}

queue_secret() {
  pending_secret_names+=("$1")
  pending_secret_values["$1"]="$2"
}

save_public_site_key() {
  NEXT_PUBLIC_TURNSTILE_SITE_KEY="$NEXT_PUBLIC_TURNSTILE_SITE_KEY" bun -e '
    const path = ".env.local";
    const current = await Bun.file(path).text().catch(() => "");
    const lines = current.split(/\r?\n/).filter((line) => !line.startsWith("NEXT_PUBLIC_TURNSTILE_SITE_KEY="));
    lines.push(`NEXT_PUBLIC_TURNSTILE_SITE_KEY=${JSON.stringify(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)}`);
    await Bun.write(path, `${lines.filter(Boolean).join("\n")}\n`);
  '
}

save_storage_api_key() {
  MEDIA_STORAGE_API_KEY="$MEDIA_STORAGE_API_KEY" bun -e '
    const path = ".env.local";
    const current = await Bun.file(path).text().catch(() => "");
    const lines = current.split(/\r?\n/).filter((line) => !line.startsWith("MEDIA_STORAGE_API_KEY="));
    lines.push(`MEDIA_STORAGE_API_KEY=${JSON.stringify(process.env.MEDIA_STORAGE_API_KEY)}`);
    await Bun.write(path, `${lines.filter(Boolean).join("\n")}\n`);
  '
  chmod 600 .env.local
}

trap 'unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM ADMIN_PASSWORD_HASH TURNSTILE_SECRET_KEY MEDIA_STORAGE_API_KEY; unset pending_secret_values' EXIT

if [[ -n "$(git status --porcelain)" ]]; then
  echo "This working tree has uncommitted changes; deployment includes all of them:"
  git status --short
  if ! confirm_required "Deploy the full working tree, including every listed change?"; then
    echo "Stopped before building or changing Cloudflare resources."
    exit 0
  fi
fi

echo "Checking Cloudflare account and configured resources..."
cf auth whoami
bunx wrangler whoami
bunx wrangler d1 list
bunx wrangler r2 bucket list

if ! confirm_required "Are these resources in the account that owns diri.pp.ua, the configured D1 database, and bucket mine?"; then
  echo "Stopped before building or changing Cloudflare resources."
  exit 0
fi

echo "Checking which Worker secrets are already configured..."
worker_exists=0
if secret_list_output="$(bunx wrangler secret list --format=json 2>&1)"; then
  worker_exists=1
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

if [[ -z "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" && -n "${TURNSTILE_SITE_KEY:-}" ]]; then
  NEXT_PUBLIC_TURNSTILE_SITE_KEY="$TURNSTILE_SITE_KEY"
fi

if [[ -z "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" ]]; then
  for env_file in .env.local .env; do
    if [[ -f "$env_file" ]]; then
      NEXT_PUBLIC_TURNSTILE_SITE_KEY="$(
        bun --env-file="$env_file" -e 'process.stdout.write(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || process.env.TURNSTILE_SITE_KEY || "")'
      )"
      [[ -n "$NEXT_PUBLIC_TURNSTILE_SITE_KEY" ]] && break
    fi
  done
fi

if [[ -z "${MEDIA_STORAGE_ALLOWED_ORIGINS:-}" ]]; then
  for env_file in .env.local .env; do
    if [[ -f "$env_file" ]]; then
      MEDIA_STORAGE_ALLOWED_ORIGINS="$(
        unset MEDIA_STORAGE_ALLOWED_ORIGINS
        bun --env-file="$env_file" -e 'process.stdout.write(process.env.MEDIA_STORAGE_ALLOWED_ORIGINS ?? "")'
      )"
      [[ -n "$MEDIA_STORAGE_ALLOWED_ORIGINS" ]] && break
    fi
  done
fi

if [[ -z "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" ]]; then
  require_interactive_input "NEXT_PUBLIC_TURNSTILE_SITE_KEY"
  read -r -p "Turnstile public site key: " NEXT_PUBLIC_TURNSTILE_SITE_KEY
  if [[ -z "$NEXT_PUBLIC_TURNSTILE_SITE_KEY" ]]; then
    echo "The Turnstile site key is required." >&2
    exit 1
  fi
else
  echo "Using the existing Turnstile site key from NEXT_PUBLIC_TURNSTILE_SITE_KEY or TURNSTILE_SITE_KEY."
fi
save_public_site_key

MEDIA_STORAGE_ALLOWED_ORIGINS="$MEDIA_STORAGE_ALLOWED_ORIGINS" bun -e '
  const configPath = "cloudflare.config.ts";
  const config = await Bun.file(configPath).text();
  const configLines = config.split(/\r?\n/);
  const configIndexes = configLines.flatMap((line, index) =>
    /^\s*MEDIA_STORAGE_ALLOWED_ORIGINS:\s*\{/.test(line) ? [index] : []
  );
  if (configIndexes.length !== 1) {
    throw new Error("cloudflare.config.ts must have exactly one MEDIA_STORAGE_ALLOWED_ORIGINS entry.");
  }
  const configIndex = configIndexes[0];
  const indent = configLines[configIndex].match(/^\s*/)[0];
  configLines[configIndex] = `${indent}MEDIA_STORAGE_ALLOWED_ORIGINS: { type: "text", value: ${JSON.stringify(process.env.MEDIA_STORAGE_ALLOWED_ORIGINS)} },`;
  await Bun.write(configPath, `${configLines.join("\n").replace(/\n+$/, "")}\n`);

  const wranglerPath = "wrangler.toml";
  const wrangler = await Bun.file(wranglerPath).text();
  const wranglerLines = wrangler.split(/\r?\n/);
  const wranglerIndexes = wranglerLines.flatMap((line, index) =>
    /^\s*MEDIA_STORAGE_ALLOWED_ORIGINS\s*=/.test(line) ? [index] : []
  );
  if (wranglerIndexes.length !== 1) {
    throw new Error("wrangler.toml must have exactly one MEDIA_STORAGE_ALLOWED_ORIGINS entry.");
  }
  wranglerLines[wranglerIndexes[0]] = `MEDIA_STORAGE_ALLOWED_ORIGINS = ${JSON.stringify(process.env.MEDIA_STORAGE_ALLOWED_ORIGINS)}`;
  await Bun.write(wranglerPath, `${wranglerLines.join("\n").replace(/\n+$/, "")}\n`);
'
export MEDIA_STORAGE_ALLOWED_ORIGINS

NEXT_PUBLIC_TURNSTILE_SITE_KEY="$NEXT_PUBLIC_TURNSTILE_SITE_KEY" bun -e '
  const path = "cloudflare.config.ts";
  const contents = await Bun.file(path).text();
  const lines = contents.split(/\r?\n/);
  const entryIndexes = lines.flatMap((line, index) =>
    /^\s*NEXT_PUBLIC_TURNSTILE_SITE_KEY:\s*\{/.test(line) ? [index] : []
  );
  if (entryIndexes.length !== 1) {
    throw new Error("cloudflare.config.ts must have exactly one NEXT_PUBLIC_TURNSTILE_SITE_KEY entry.");
  }
  const entryIndex = entryIndexes[0];
  const indent = lines[entryIndex].match(/^\s*/)[0];
  const variableLine = `${indent}NEXT_PUBLIC_TURNSTILE_SITE_KEY: { type: "text", value: ${JSON.stringify(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)} },`;
  if (lines[entryIndex] !== variableLine) {
    lines[entryIndex] = variableLine;
    await Bun.write(path, `${lines.join("\n").replace(/\n+$/, "")}\n`);
    console.log("Updated NEXT_PUBLIC_TURNSTILE_SITE_KEY in cloudflare.config.ts.");
  } else {
    console.log("cloudflare.config.ts already has NEXT_PUBLIC_TURNSTILE_SITE_KEY.");
  }
'
export NEXT_PUBLIC_TURNSTILE_SITE_KEY

if [[ "$worker_exists" == "1" ]]; then
  if ! upstream_site_key_status="$(inspect_worker_site_key)"; then
    echo "Could not inspect the deployed Worker variables. Check Wrangler permissions and try again." >&2
    exit 1
  fi
  case "$upstream_site_key_status" in
    matches) echo "Upstream Worker already has the configured Turnstile site key." ;;
    missing) echo "Upstream Worker is missing the Turnstile site-key variable; this deployment will add it." ;;
    empty) echo "Upstream Worker has an empty Turnstile site-key variable; this deployment will replace it." ;;
    different) echo "Upstream Worker has a different Turnstile site key; this deployment will replace it." ;;
    wrong_type) echo "Upstream Worker has the site-key binding with the wrong type; this deployment will replace it." ;;
    no_active_deployment) echo "Worker exists but has no active deployment to inspect; the new deployment will be verified." ;;
    *)
      echo "Could not determine whether the Turnstile site key is configured upstream." >&2
      exit 1
      ;;
  esac
fi

if worker_has_secret ADMIN_USERNAME; then
  echo "Keeping existing Worker secret ADMIN_USERNAME."
else
  if [[ -z "${ADMIN_USERNAME:-}" ]]; then
    for env_file in .env.local .env; do
      if [[ -f "$env_file" ]]; then
        ADMIN_USERNAME="$(bun --env-file="$env_file" -e 'process.stdout.write(process.env.ADMIN_USERNAME ?? "")')"
        [[ -n "$ADMIN_USERNAME" ]] && break
      fi
    done
  fi
  if [[ -z "${ADMIN_USERNAME:-}" ]]; then
    require_interactive_input "ADMIN_USERNAME"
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
    for env_file in .env.local .env; do
      if [[ -f "$env_file" ]]; then
        TURNSTILE_SECRET_KEY="$(
          unset TURNSTILE_SECRET_KEY
          bun --env-file="$env_file" -e 'process.stdout.write(process.env.TURNSTILE_SECRET_KEY ?? "")'
        )"
        [[ -n "$TURNSTILE_SECRET_KEY" ]] && break
      fi
    done
  fi
  if [[ -z "${TURNSTILE_SECRET_KEY:-}" ]]; then
    require_interactive_input "TURNSTILE_SECRET_KEY"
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
  if [[ "${ROTATE_ADMIN_PASSWORD:-0}" != "1" && -z "${ADMIN_PASSWORD_HASH:-}" ]]; then
    for env_file in .env.local .env; do
      if [[ -f "$env_file" ]]; then
        ADMIN_PASSWORD_HASH="$(bun --env-file="$env_file" -e 'process.stdout.write(process.env.ADMIN_PASSWORD_HASH ?? "")')"
        [[ -n "$ADMIN_PASSWORD_HASH" ]] && break
      fi
    done
  fi
  if [[ -z "${ADMIN_PASSWORD_HASH:-}" ]]; then
    require_interactive_input "ADMIN_PASSWORD_HASH or an admin password"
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

if worker_has_secret MEDIA_STORAGE_API_KEY && [[ "${ROTATE_MEDIA_STORAGE_API_KEY:-0}" != "1" ]]; then
  echo "Keeping existing Worker secret MEDIA_STORAGE_API_KEY. Set ROTATE_MEDIA_STORAGE_API_KEY=1 to replace it."
else
  if [[ "${ROTATE_MEDIA_STORAGE_API_KEY:-0}" != "1" && -z "${MEDIA_STORAGE_API_KEY:-}" ]]; then
    for env_file in .env.local .env; do
      if [[ -f "$env_file" ]]; then
        MEDIA_STORAGE_API_KEY="$(
          unset MEDIA_STORAGE_API_KEY
          bun --env-file="$env_file" -e 'process.stdout.write(process.env.MEDIA_STORAGE_API_KEY ?? "")'
        )"
        [[ -n "$MEDIA_STORAGE_API_KEY" ]] && break
      fi
    done
  fi
  if [[ -z "${MEDIA_STORAGE_API_KEY:-}" ]]; then
    MEDIA_STORAGE_API_KEY="$(bun -e 'process.stdout.write(Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join(""))')"
    echo "Generated a private storage API key and saved it in ignored .env.local."
  fi
  if [[ ! "$MEDIA_STORAGE_API_KEY" =~ ^[A-Za-z0-9_-]{32,256}$ ]]; then
    echo "MEDIA_STORAGE_API_KEY must be 32-256 URL-safe characters." >&2
    exit 1
  fi
  save_storage_api_key
  queue_secret MEDIA_STORAGE_API_KEY "$MEDIA_STORAGE_API_KEY"
fi

echo "Running project checks and building the Worker..."
typecheck_status=0
test_status=0
bun run typecheck &
typecheck_pid=$!
bun test &
test_pid=$!
wait "$typecheck_pid" || typecheck_status=$?
wait "$test_pid" || test_status=$?
if [[ "$typecheck_status" != "0" || "$test_status" != "0" ]]; then
  echo "Type-checking or tests failed; stopping before the Cloudflare build." >&2
  exit 1
fi
bun run build:cloudflare

if ! confirm_required "Continue with the Cloudflare deployment?"; then
  unset ADMIN_PASSWORD_HASH TURNSTILE_SECRET_KEY
  echo "Build complete; deployment cancelled."
  exit 0
fi

if confirm_required "Apply pending D1 migrations to the remote database first?"; then
  bunx wrangler d1 migrations apply DB --remote
else
  echo "Deployment cancelled because pending D1 migrations must be applied first." >&2
  exit 1
fi

bun run deploy:cloudflare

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

echo "Verifying the Turnstile site key on the active Worker version..."
site_key_verified=0
for attempt in 1 2 3 4 5; do
  if ! upstream_site_key_status="$(inspect_worker_site_key)"; then
    echo "Deployment finished, but the active Worker variables could not be inspected." >&2
    exit 1
  fi
  if [[ "$upstream_site_key_status" == "matches" ]]; then
    site_key_verified=1
    break
  fi
  sleep 2
done
if [[ "$site_key_verified" != "1" ]]; then
  echo "Deployment finished, but NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set to the configured value on every active Worker version (status: ${upstream_site_key_status})." >&2
  exit 1
fi
echo "Verified NEXT_PUBLIC_TURNSTILE_SITE_KEY on every active Worker version."

optional_secrets=(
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
  AWS_ACCESS_KEY_ID
  AWS_SECRET_ACCESS_KEY
)

declare -A optional_secret_descriptions=(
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
  [AWS_ACCESS_KEY_ID]="Hugging Face bucket S3 access key ID. Optional; needed only for miscellaneous uploads to the private Hugging Face bucket."
  [AWS_SECRET_ACCESS_KEY]="Hugging Face bucket S3 secret access key. Optional; needed only for miscellaneous uploads to the private Hugging Face bucket."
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
  elif confirm_optional "Configure optional Worker secret ${name}? ${optional_secret_descriptions[$name]}"; then
    value="$(read_optional_value "$name")"
    if [[ -z "$value" ]]; then
      require_interactive_input "$name"
      read -r -s -p "${optional_secret_descriptions[$name]} Value: " value
      printf '\n'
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
