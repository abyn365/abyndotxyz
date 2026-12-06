# Environment and Worker configuration

The project reads secrets from `process.env`. For local development, copy `.env.example` to `.env`. For production, set secrets with `bun run deploy:setup` or `wrangler secret put`. Never commit secret values.

## Required for deployment

| Name                             | Where it is used | Setup                                                                                                                                    |
| -------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Browser build    | Required. Create a Turnstile widget for the site and enter its public site key when prompted.                                            |
| `TURNSTILE_SECRET_KEY`           | Worker secret    | Required. Enter the matching secret key when prompted.                                                                                   |
| `ADMIN_USERNAME`                 | Worker secret    | Required. The setup command asks for the admin username.                                                                                 |
| `ADMIN_PASSWORD_HASH`            | Worker secret    | Required. The setup command asks for a password, confirms it, and hashes it locally with PBKDF2-SHA-256 (100,000 iterations). The plaintext password is not stored. |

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
| `DISCORD_WEBHOOK_URL`                                                 | Notifications for configured site events.                                                                                                     |
| `DISCORD_BOT_TOKEN`                                                   | Discord guild and game-profile lookups.                                                                                                       |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`                            | Twitch game-profile details. Set both.                                                                                                        |
| `LOCATION_SECRET` or `LOCATION_UPDATE_SECRET`                         | Authentication for `POST /api/location`. Set one or both.                                                                                     |
| `JWT_SECRET`                                                          | Persistent secret for session and CSRF signing. D1 storage provides a fallback when unset.                                                    |
| `DISCORD_USER_TOKEN` or `DISCORD_TOKEN`                               | Optional legacy game-profile lookup. A user token may violate Discord's terms; leave both unset unless you have confirmed the use is allowed. |

`NEXT_PUBLIC_DISCORD_ID` is an optional build-time fallback. The Worker already receives `DISCORD_ID` from `wrangler.toml`.

## Variables not used by the app

`LASTFM_API_SHARED_SECRET` is not read by the current source code and is not part of deployment setup. Do not configure it unless the application starts using it.

## Local and production values

- `.env.example` lists local variable names without credentials.
- `.env` is for local development and must stay untracked.
- `wrangler.toml` holds non-secret Worker variables and Cloudflare bindings.
- Wrangler Worker secrets hold credentials and other sensitive values.
- `NEXT_PUBLIC_*` values are included in browser code. Never put secrets in them.
