# How this site works

I built this portfolio with Next.js, TypeScript, and Tailwind CSS. OpenNext packages it as a Cloudflare Worker.

## Profile and activity

The profile card combines public Discord profile data with presence from Lanyard. The site reads the profile through its own API route, which caches the allow-listed response for 24 hours. Live presence and Spotify listening status use separate routes.

The profile shows available public fields, including badges, linked accounts, nameplate art, and activity. Discord does not provide an asset URL for every profile effect, so some effects can only be identified, not drawn.

## Blog and guestbook

The blog uses a project-local Markdown parser. Posts, comments, and likes are stored in D1. Admins write and publish posts through the site dashboard.

Visitors can register to leave guestbook messages, replies, and likes. Turnstile protects sign-in and guestbook submissions. Configured Discord webhooks receive selected site events.

## Storage and deployment

D1 stores application data and cache entries. Blog uploads live in the private `mine` R2 bucket and load through `/api/media/`.

The site supports light and dark themes. See the [deployment guide](../cloudflare-deployment.md) for local setup, Cloudflare resources, secrets, and deployment.
