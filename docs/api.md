# API reference

The site uses same-origin API routes. Production examples use `https://diri.pp.ua`; local development uses `http://localhost:3000`.

## Public data routes

| Route                         | Purpose                                                                                  | Configuration                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /api/discord-status`     | Normalized Discord presence from Lanyard, including general activity and Spotify status. | None beyond the configured Discord user.                                                  |
| `GET /api/discord-profile`    | Allow-listed public Discord profile data from DCDN.                                      | Cached for 24 hours to avoid repeated upstream profile requests.                          |
| `GET /api/top-tracks`         | Spotify top tracks for a selected period.                                                | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_REFRESH_TOKEN`; uses D1 cache. |
| `GET /api/now-playing`        | Current Spotify playback status and queue metadata.                                      | Spotify credentials. Does not proxy audio.                                                |
| `GET /api/location`           | Stored site location.                                                                    | D1.                                                                                       |
| `POST /api/location`          | Geocodes and stores a new site location.                                                 | `LOCATION_SECRET` or `LOCATION_UPDATE_SECRET`.                                            |
| `GET /api/weather`            | Weather for the stored location.                                                         | Open-Meteo; uses the location stored in D1.                                               |
| `GET /api/lyrics`             | Lyrics lookup for an artist and track.                                                   | `artist` and `song` query parameters; results are cached in D1.                           |
| `GET /api/canvas`             | Spotify Canvas URL lookup.                                                               | `artist` and `title` query parameters; optional Spotify/Paxsenix credentials.             |
| `GET`, `HEAD /api/media/:key` | Reads supported uploads from the private `mine` R2 bucket.                               | Only keys under `blog/assets/` are public.                                                |

## Blog and community

| Route | Purpose | Access |
| --- | --- | --- |
| `GET /api/blog` | Lists published posts; an admin session also receives drafts. | Public, with extra results for admins. |
| `GET /api/blog/:slug` | Returns a post, its likes, and its comments. | Published posts are public; drafts require an admin session. |
| `POST /api/blog/comment` | Adds a comment. | Visitor session and CSRF token required. |
| `DELETE /api/blog/comment` | Removes a comment. | Comment author or admin session, plus CSRF token. |
| `POST /api/blog/like` | Toggles a post like. | Visitor session and CSRF token required. |
| `GET /api/guestbook` | Lists guestbook entries. | Public. |
| `POST /api/guestbook` | Adds a guestbook entry. | Turnstile verification required. |
| `POST /api/guestbook/like` | Toggles an entry like. | Visitor session and CSRF token required. |
| `POST /api/guestbook/reply` | Adds a reply. | Visitor session and CSRF token required. |

Authors whose username matches the configured `ADMIN_USERNAME` receive a public `isAdmin` marker in comment and guestbook responses. The configured username itself is not returned as a separate field.

Admin and visitor login endpoints accept five credential submissions per source IP in a fixed one-hour window. Further submissions return `429` with a `Retry-After` header; a successful login clears that IP's counter.

## Visitor security and moderation

| Route | Purpose | Access |
| --- | --- | --- |
| `POST /api/security/visit` | Records the current page pathname and the Cloudflare-provided visitor IP. | Public; returns `204` when the trusted IP header is unavailable. |
| `GET /api/admin/community` | Lists recent guestbook entries and blog comments. | Admin session required. |
| `DELETE /api/admin/community` | Deletes a guestbook entry or blog comment. | Admin session and CSRF token required. |
| `GET /api/admin/security?page=N` | Lists recent visitor logs and one page of IP bans (25 per page). | Admin session required. |
| `POST /api/admin/security` | Adds an exact IPv4 or IPv6 address ban. | Admin session and CSRF token required. |
| `DELETE /api/admin/security` | Removes an exact IP address ban. | Admin session and CSRF token required. |

Visitor logs keep the pathname without query strings, suppress the same IP/path for 15 minutes, and accept at most 1,000 writes per UTC day. Rows older than 30 days are pruned when a visit is recorded or an admin reads the logs, so cleanup can be delayed during inactivity. When configured, VPNAPI.io lookups are limited to one per IP per UTC day and 800 reservations per UTC day; these flags never create bans automatically. See [Environment and Worker configuration](./configuration.md) for retention, caching, and secret setup.

## Discord profile

```sh
curl https://diri.pp.ua/api/discord-profile
```

The route returns public profile fields used by the profile card, such as the display name, avatar, banner, nameplate, badges, connected accounts, and available profile metadata. It filters out private account fields and only retains approved public connection counters. It does not expose email addresses, phone numbers, or authentication fields.

The route caches data for 24 hours. DCDN profile data is not realtime, so the site does not poll it.

## Discord status

```sh
curl https://diri.pp.ua/api/discord-status
```

`activity` is `null` when no supported non-Spotify activity is available. `spotify` is `null` when Spotify is not playing. Unsupported methods return `405`; upstream or processing failures return an error response.

## Top tracks

```sh
curl 'https://diri.pp.ua/api/top-tracks?period=short'
```

| Parameter | Values                    | Default |
| --------- | ------------------------- | ------- |
| `period`  | `short`, `medium`, `long` | `short` |

The values map to Spotify's `short_term`, `medium_term`, and `long_term` ranges. D1 caches results by period. If Spotify returns `429`, the route records retry metadata and may return a `retry-after` header. When fresh data is unavailable, the route can return cached results.

## Location and weather

`GET /api/location` returns the stored city, country, coordinates, timezone, and update time. If no location has been saved, the site uses its configured fallback.

Send a city and country to update the location:

```sh
curl -X POST https://diri.pp.ua/api/location \
  -H "Authorization: Bearer $LOCATION_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"city":"Yogyakarta","country":"Indonesia"}'
```

Use the authorization header. The API also accepts a secret in the request body or query string for compatibility, but URLs can be logged. The handler accepts `Authorization`, `X-Location-Secret`, or `X-API-Key`; the `Authorization` value may include the `Bearer` prefix.

`GET /api/weather` uses the saved coordinates and timezone. It returns weather details along with location metadata. Location updates return `400` for invalid input, `401` for invalid credentials, and `405` for unsupported methods. Upstream geocoding or weather failures return an error response.

## Lyrics and Canvas

```sh
curl --get https://diri.pp.ua/api/lyrics \
  --data-urlencode "artist=YOUR_ARTIST" \
  --data-urlencode "song=YOUR_TRACK"
curl --get https://diri.pp.ua/api/canvas \
  --data-urlencode "artist=YOUR_ARTIST" \
  --data-urlencode "title=YOUR_TRACK"
```

Replace the example values with the artist and track you want to look up.

Both routes require their listed query parameters. Lyrics results are cached in D1 for seven days. Canvas results are cached for seven days when found and for ten minutes when lookup fails or returns no result. The lyrics route returns plain lyrics when timed lines are unavailable. The Canvas route returns an empty `canvasUrl` when no URL is found.

## Media

`GET` and `HEAD /api/media/:key` serve files from R2 through the Worker. Only keys under `blog/assets/` are publicly readable. Keep the bucket private and use the same-origin media route in page content.
