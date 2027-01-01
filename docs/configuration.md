# Environment and Worker configuration

The project reads secrets from `process.env`. Use Bun and Node.js 20.9 or newer. For local development, copy `.env.example` to `.env`. For production, set secrets with `bun run deploy:setup` or `wrangler secret put`. Never commit secret values.

`bun run deploy:setup` checks the configured Worker secret names and keeps existing values. Wrangler does not reveal secret values, so the script only prompts for required secrets that are missing. Existing optional integrations are skipped unless you run with `REFRESH_OPTIONAL_SECRETS=1`. The public Turnstile site key is a build-time value, not a Worker secret. Setup reuses it from the shell, `.env.local`, or `.env`, and saves a newly entered key in ignored `.env.local`.

## Required for deployment

| Name                             | Where it is used | Setup                                                                                                                                    |
| -------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Browser build    | Required. Create a Turnstile widget for the site. Setup reads the public site key from the shell or local env files, or prompts and saves it to `.env.local`. |
| `TURNSTILE_SECRET_KEY`           | Worker secret    | Required. Enter the matching secret key when the Worker does not already have it. |
| `ADMIN_USERNAME`                 | Worker secret    | Required. Enter the admin username when the Worker does not already have it. |
| `ADMIN_PASSWORD_HASH`            | Worker secret    | Required. Setup asks for a password only when this secret is missing, then hashes it locally with PBKDF2-SHA-256 (100,000 iterations). Use `ROTATE_ADMIN_PASSWORD=1 bun run deploy:setup` to replace it. |

The script cannot create a Turnstile widget or obtain its keys. Create the widget in Cloudflare's dashboard before running setup.

## Worker variables

These non-secret values are declared in `wrangler.toml`:

| Name                    | Purpose                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| `DISCORD_ID`            | Discord user ID used by server-side profile and activity routes. |
| `SITE_URL`              | Canonical site URL used in links and notifications.              |
| `MEDIA_PUBLIC_BASE_URL` | Same-origin route used to serve uploaded R2 media.               |

The `DB` D1 binding and `MEDIA` R2 binding are also configured in `wrangler.toml`. The Cloudflare account must contain the configured database and bucket.

## Optional integrations

Skip any integration you do not use. The deployment script asks before setting each optional secret.

| Name                                                                  | Enables                                                                                                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`                                                        | Authenticated GitHub requests with a higher API rate limit.                                                                                   |
| `LASTFM_USERNAME`, `LASTFM_API_KEY`                                   | Last.fm listening history and stats. Set both.                                                                                                |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` | Spotify now-playing and top-track routes. Set all three.                                                                                      |
| `SPOTIFY_SP_DC`                                                       | Spotify Canvas lookup through the Spotify resolver.                                                                                           |
| `PAXSENIX_API_KEY`                                                    | Fallback provider for Spotify Canvas lookup.                                                                                                  |
| `VPNAPI_API_KEY`                                                      | Optional VPNAPI.io lookups for visitor security logs.                                                                                          |
| `DISCORD_WEBHOOK_URL`                                                 | Notifications for configured site events.                                                                                                     |
| `DISCORD_BOT_TOKEN`                                                   | Discord guild and game-profile lookups.                                                                                                       |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`                            | Twitch game-profile details. Set both.                                                                                                        |
| `LOCATION_SECRET` or `LOCATION_UPDATE_SECRET`                         | Authentication for `POST /api/location`. Set one or both.                                                                                     |
| `JWT_SECRET`                                                          | Persistent secret for session and CSRF signing. D1 storage provides a fallback when unset.                                                    |
| `DISCORD_USER_TOKEN` or `DISCORD_TOKEN`                               | Optional legacy game-profile lookup. A user token may violate Discord's terms; leave both unset unless you have confirmed the use is allowed. |

`NEXT_PUBLIC_DISCORD_ID` is an optional build-time fallback. The Worker already receives `DISCORD_ID` from `wrangler.toml`.

## Music and lyrics credentials

The following integrations do not require a new application credential:

| Provider or feature | Credential status |
| --- | --- |
| AMLL TTML lyrics search and retrieval | No credential required. |
| LRCLIB synchronized or plain lyrics | No credential required. |
| Public YouTube or YouTube Music playback embedded with the IFrame Player API | No credential or secret key required for ordinary browser playback. |

Spotify remains optional. Configure `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_REFRESH_TOKEN` only for Spotify synchronization, now-playing data, and queue access. `SPOTIFY_SP_DC` is optional and server-only for in-house Spotify Canvas resolution. `PAXSENIX_API_KEY` is optional and server-only for Canvas/media fallback.

When a music provider needs a private key, account token, or cookie, keep it in a Worker secret. Never add it to `NEXT_PUBLIC_*` variables or source files. The deployment setup only sends values with `wrangler secret put`.

Visitor logs store the Cloudflare-provided IP address, the request's user-agent string (up to 512 characters), requested pathname, and available VPNAPI.io flags. Query strings are not stored. Repeated requests for the same IP and path are recorded at most once every 15 minutes, and all visitor-log writes share a conservative cap of 1,000 rows per UTC day. Rows older than 30 days are pruned when a visit is recorded or an admin explicitly prunes them; reading the logs does not delete records. The daily cap bounds retained logs to about 30,000 rows. When `VPNAPI_API_KEY` is set, lookups are limited to one per IP per UTC day and a hard cap of 800 reservations per UTC day, leaving 20% headroom under VPNAPI's published 1,000-request/day free-plan limit. Successful lookups are cached for 24 hours; failed or quota-limited results are cached for 5 minutes, and a failed lookup is not retried for that IP until the next UTC day. Quota reservations are stored in D1 and old days are pruned on the next lookup. VPN, proxy, Tor, and relay results are informational only. VPNAPI's supplied terms prohibit automated calls in mass; confirm the current terms and quota before enabling per-visitor lookups. Admins can add exact IPv4 or IPv6 addresses to a manual site-wide ban list; `/admin`, `/api/admin/*`, and `/api/auth/*` remain reachable for recovery.

## Variables not used by the app

`LASTFM_API_SHARED_SECRET` is not read by the current source code and is not part of deployment setup. Do not configure it unless the application starts using it.

## Local and production values

- `.env.example` lists local variable names without credentials.
- `.env` is for local development and must stay untracked.
- `wrangler.toml` holds non-secret Worker variables and Cloudflare bindings.
- Wrangler Worker secrets hold credentials and other sensitive values.
- `NEXT_PUBLIC_*` values are included in browser code. Never put secrets in them.
