# How this site works

I built this portfolio with Next.js, TypeScript, and Tailwind CSS. OpenNext packages it as a Cloudflare Worker.

## Profile and activity

The profile card combines public Discord profile data with presence from Lanyard. The site reads the profile through its own API route, which caches the allow-listed response for 24 hours. Live presence and Spotify listening status use separate routes.

The profile shows available public fields, including badges, linked accounts, nameplate art, and activity. Discord does not provide an asset URL for every profile effect, so some effects can only be identified, not drawn.

## Blog and guestbook

The blog uses a project-local Markdown parser. Posts, comments, and likes are stored in D1. Admins write and publish posts through the site dashboard.

Visitors can register to leave guestbook messages, replies, and likes. Turnstile protects sign-in and guestbook submissions. Configured Discord webhooks receive selected site events.

The admin dashboard includes content moderation, visitor IP logs, and manual IP bans. VPNAPI.io results are informational and do not automatically block visitors.

## Storage and deployment

D1 stores application data, cache entries, visitor IP logs, cached VPNAPI.io results, and manual IP bans. Visitor log cleanup is opportunistic: rows older than 30 days are deleted when another visit is recorded or an admin opens the log, so old rows can remain longer during inactivity. Blog uploads live in the private `mine` R2 bucket and load through `/api/media/`.

The site uses a dark-only theme. See the [deployment guide](../cloudflare-deployment.md) for local setup, Cloudflare resources, secrets, and deployment.
