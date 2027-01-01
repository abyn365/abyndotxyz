# Optional Render deployment

Cloudflare Workers is the primary deployment target. Render remains available as a Bun-powered Node adapter service. Cloudflare D1 and R2 remain external data services; the Render filesystem is not used for persistent content or uploads.

## Deploy

1. Connect this repository to Render and create a Blueprint from `render.yaml`.
2. Set the Blueprint's secret values in Render:
   - `CF_ACCOUNT_ID`
   - `CF_D1_DATABASE_ID`
   - `CF_API_TOKEN` with D1 read/write access
   - `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` for the `mine` bucket
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`
   - `JWT_SECRET`
3. Add the remaining optional integration variables used by the site in the Render dashboard.
4. Add both the custom domain and the Render hostname to the Turnstile widget's allowed hostnames while testing. Point the domain to Render only after the health check succeeds.

The Cloudflare API token and R2 credentials are server-side secrets. Do not put them in the browser or commit them. Existing D1 data and R2 objects remain in place; no database or media migration is required.

For local development, `bun run dev` uses Wrangler's local D1 and Cloudflare adapter. `bun run dev:render` runs Vite with the Render storage adapter and uses the configured Cloudflare D1/R2 credentials; point it at staging resources unless you intentionally want to work against production. The matching production build is `bun run build:render`; Cloudflare builds use `bun run build:cloudflare`.

If you need to create a fresh admin password hash, generate it locally and enter the result into Render's `ADMIN_PASSWORD_HASH` field:

```sh
read -r -s -p "Admin password: " ADMIN_PASSWORD; printf '\n'
ADMIN_PASSWORD="$ADMIN_PASSWORD" bun -e 'import { hashPassword } from "./src/lib/password.ts"; process.stdout.write(await hashPassword(process.env.ADMIN_PASSWORD ?? ""))'
unset ADMIN_PASSWORD
```

The Render API key and service ID are created in Render and kept local for the deploy command; the script never prints the API key. Cloudflare's D1 API token and R2 S3 access keys are still entered once in Render's Blueprint setup because they are credentials that must not be copied automatically from local files.

For ongoing deployments, push to the Blueprint's connected branch for automatic deploys, or set `RENDER_API_KEY` and `RENDER_SERVICE_ID` locally and run `bun run deploy:render`. The script verifies the Cloudflare CLI login, shows the configured D1/R2 resources, applies pending D1 migrations after confirmation, and triggers the latest pushed commit on Render. It does not create replacement databases/buckets or copy data, preventing accidental deployment against empty resources.

## Runtime and cost

The Blueprint uses Render's Free web service, which sleeps after 15 minutes without inbound traffic and has a cold start when it wakes. The page polls Discord only while visible, so presence requests stop when no visitor is actively viewing the site; there is no always-on sync worker. Free compute has no persistent disk, which is why D1/R2 remain the durable stores. Cloudflare D1/R2 usage and any optional integrations are billed separately.

The Turnstile site gate protects rendered pages and public API routes with a server-verified, eight-hour access cookie. The health endpoint and static assets are exempt so Render can check service health and the browser can load the challenge. Turnstile raises the cost of automated scraping but is not a guarantee against all bots or direct media downloads.

## D1 and media access

The Render adapter calls Cloudflare's D1 REST API and the S3-compatible R2 API. Keep the existing `mine` bucket and database ID in Cloudflare; set `R2_BUCKET_NAME` to `mine`. The app serves private bucket objects through `/api/media`.

For the primary deployment, run `bun run deploy` and follow the [Cloudflare deployment guide](./cloudflare-deployment.md).
