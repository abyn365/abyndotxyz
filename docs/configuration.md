# Environment and Worker configuration

The project reads secrets from `process.env`. Use Bun and Node.js 22.17 or newer. For local development, copy `.env.example` to `.env`. For Cloudflare Workers, use `bun run deploy:setup:cloudflare` or `wrangler secret put`; for Render, set the values in the Blueprint/dashboard. Never commit secret values.

`bun run deploy:setup:cloudflare` checks the configured Worker secret names and keeps existing values. Wrangler does not reveal secret values, so the script only prompts for required secrets that are missing. It creates a random storage API key when needed, saves it to ignored `.env.local`, and installs it as a Worker secret. For Turnstile, it checks `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the `TURNSTILE_SITE_KEY` alias in the shell and local env files before prompting; the secret is not saved locally. The public site key is saved to ignored `.env.local` for the build and synchronized to `cloudflare.config.ts` for `cf deploy`. Existing optional integrations are skipped unless you run with `REFRESH_OPTIONAL_SECRETS=1`.

## Required for deployment

| Name                             | Where it is used | Setup                                                                                                                                    |
| -------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Browser build and Worker variable | Required. Public site key for the Turnstile widget. Setup prefers this name, then accepts `TURNSTILE_SITE_KEY` as an alias; it saves the canonical name to `.env.local` and synchronizes it to `cloudflare.config.ts` for `cf deploy`. |
| `TURNSTILE_SECRET_KEY`           | Worker secret    | Required. Setup uses the shell or local env file value, or securely prompts if the Worker and local environment do not already have it. |
| `ADMIN_USERNAME`                 | Worker secret    | Required. Enter the admin username when the Worker does not already have it. |
| `ADMIN_PASSWORD_HASH`            | Worker secret    | Required. Setup asks for a password only when this secret is missing, then hashes it locally with PBKDF2-SHA-256 (100,000 iterations). Use `ROTATE_ADMIN_PASSWORD=1 bun run deploy:setup` to replace it. |
| `MEDIA_STORAGE_API_KEY`          | Worker secret    | Required for the private storage API. Setup generates a random key and saves it to ignored `.env.local`; keep it in your other project's server-side secret store. Use `ROTATE_MEDIA_STORAGE_API_KEY=1` to replace it. |

The script cannot create a Turnstile widget or obtain its keys. Create the widget in Cloudflare's dashboard before running setup.

## Worker variables

These non-secret values are declared in `cloudflare.config.ts` for `cf deploy` and mirrored in `wrangler.toml` for Wrangler commands:

| Name                    | Purpose                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| `DISCORD_ID`            | Discord user ID used by server-side profile and activity routes. |
| `SITE_URL`              | Canonical site URL used in links and notifications.              |
| `MEDIA_PUBLIC_BASE_URL` | Same-origin route used to serve uploaded R2 media.               |
| `MEDIA_STORAGE_ALLOWED_ORIGINS` | Comma-separated exact browser origins allowed by CORS on `/api/storage/*`; empty disables cross-origin access. |

The `DB` D1 binding and `MEDIA` R2 binding are declared in `cloudflare.config.ts` and mirrored in `wrangler.toml`. The Cloudflare account must contain the configured database and bucket.

## Optional integrations

Skip any integration you do not use. The deployment script asks before setting each optional secret.

| Name                                                                  | Enables                                                                                                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`                                                        | Authenticated GitHub requests with a higher API rate limit.                                                                                   |
| `VPNAPI_API_KEY`                                                      | Optional VPNAPI.io lookups for visitor security logs.                                                                                          |
| `DISCORD_WEBHOOK_URL`                                                 | Notifications for configured site events.                                                                                                     |
| `DISCORD_BOT_TOKEN`                                                   | Discord guild and game-profile lookups.                                                                                                       |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`                            | Twitch game-profile details. Set both.                                                                                                        |
| `LOCATION_SECRET` or `LOCATION_UPDATE_SECRET`                         | Authentication for `POST /api/location`. Set one or both.                                                                                     |
| `JWT_SECRET`                                                          | Persistent secret for session and CSRF signing. D1 storage provides a fallback when unset.                                                    |
| `DISCORD_USER_TOKEN` or `DISCORD_TOKEN`                               | Optional legacy game-profile lookup. A user token may violate Discord's terms; leave both unset unless you have confirmed the use is allowed. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`                          | Optional S3 credentials for the private Hugging Face bucket uploader. Store the bucket's S3 keys as Worker secrets; the Hugging Face CLI login is not used by the deployed Worker. |

## Private storage API

The server-to-server API reads and writes objects under the `misc/` prefix in either R2 or the private Hugging Face bucket:

```text
GET  https://diri.pp.ua/api/storage/r2/misc/<key>
PUT  https://diri.pp.ua/api/storage/r2/misc/<key>
GET  https://diri.pp.ua/api/storage/huggingface/misc/<key>
PUT  https://diri.pp.ua/api/storage/huggingface/misc/<key>
Authorization: Bearer <MEDIA_STORAGE_API_KEY>
```

PUT bodies are raw file bytes; set `Content-Type` to the file's MIME type. There is no application-level upload-size cap. R2 uploads stream through the Worker; Hugging Face uploads are buffered for request signing, so Cloudflare request-body and Worker memory limits still apply. The API does not support deletion. It bypasses the site's Turnstile page gate only for this route, while IP bans still apply; the bearer key remains required.

CORS is disabled by default. To allow a browser origin, set `MEDIA_STORAGE_ALLOWED_ORIGINS` in `.env.local` to its exact origin, such as `https://app.example` (comma-separate multiple origins), then deploy; setup mirrors it into `cloudflare.config.ts` and `wrangler.toml`. Wildcards are not supported. CORS is not authentication: never put the bearer key in browser code. Keep it in the other project's backend secrets and proxy browser requests through that backend. Deployment setup writes the generated key to ignored `.env.local`; use it to configure that backend. Rotate it with `ROTATE_MEDIA_STORAGE_API_KEY=1 bun run deploy`.

`NEXT_PUBLIC_DISCORD_ID` is an optional build-time fallback. The Worker already receives `DISCORD_ID` from `wrangler.toml`.

Visitor logs store the Cloudflare-provided IP address, the request's user-agent string (up to 512 characters), requested pathname, and available VPNAPI.io flags. Query strings are not stored. Repeated requests for the same IP and path are recorded at most once every 15 minutes, and all visitor-log writes share a conservative cap of 1,000 rows per UTC day. Rows older than 30 days are pruned when a visit is recorded or an admin explicitly prunes them; reading the logs does not delete records. The daily cap bounds retained logs to about 30,000 rows. When `VPNAPI_API_KEY` is set, lookups are limited to one per IP per UTC day and a hard cap of 800 reservations per UTC day, leaving 20% headroom under VPNAPI's published 1,000-request/day free-plan limit. Successful lookups are cached for 24 hours; failed or quota-limited results are cached for 5 minutes, and a failed lookup is not retried for that IP until the next UTC day. Quota reservations are stored in D1 and old days are pruned on the next lookup. VPN, proxy, Tor, and relay results are informational only. VPNAPI's supplied terms prohibit automated calls in mass; confirm the current terms and quota before enabling per-visitor lookups. Admins can add exact IPv4 or IPv6 addresses to a manual site-wide ban list; `/admin`, `/api/admin/*`, and `/api/auth/*` remain reachable for recovery.

## Local and production values

- `.env.example` lists local variable names without credentials.
- `.env` is for local development and must stay untracked.
- `cloudflare.config.ts` supplies Worker variables and bindings to `cf deploy`; `wrangler.toml` mirrors the non-secret settings and bindings needed by Wrangler.
- Wrangler Worker secrets hold credentials and other sensitive values.
- `NEXT_PUBLIC_*` values are included in browser code. Never put secrets in them.
