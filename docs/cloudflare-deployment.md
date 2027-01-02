# Cloudflare deployment

The site runs as a Cloudflare Worker built with SvelteKit's Cloudflare adapter. D1 stores application data. The private R2 bucket `mine` stores uploads and is accessed through the `MEDIA` binding. The Cloudflare CLI (`cf`) deploys the Cloudflare build output using `cloudflare.config.ts`. Wrangler remains used for D1 migrations, resource checks, and Worker secrets.

## What you need

- Bun and Node.js 22.17 or newer (`.nvmrc` selects Node 22).
- The Cloudflare CLI (`cf`) and Wrangler, both authenticated to the account that manages `diri.pp.ua`.
- The D1 database and R2 bucket named in `wrangler.toml`.
- A Turnstile widget for `diri.pp.ua`, with its public site key and secret key.

The current Worker is created by the first deployment. The D1 database and R2 bucket must already exist. If you use another Cloudflare account, create those resources and update their IDs or names in both `cloudflare.config.ts` and `wrangler.toml`.

## Prepare Cloudflare

Install dependencies and authenticate both CLIs:

```sh
bun install --frozen-lockfile
npm install --global cf
cf auth login
cf auth whoami
bunx wrangler login
bunx wrangler whoami
```

Check that Wrangler can see the configured resources:

```sh
bunx wrangler d1 list
bunx wrangler r2 bucket list
```

Create a Turnstile widget in Cloudflare's dashboard. Add `localhost` to its allowed hostnames if you also want to test it locally. The site key is public and intended for browser use; keep the distinct secret key private.

## Run setup and deploy

Start the interactive setup from the repository root:

```sh
bun run deploy:setup:cloudflare
```

The command:

1. Shows any uncommitted changes and asks whether to deploy the entire worktree.
2. Lists the Cloudflare account's D1/R2 resources so you can confirm they match `wrangler.toml`.
3. Checks which Worker secrets already exist. Existing required and optional secrets are kept, because Wrangler cannot read their values back.
4. Reuses `NEXT_PUBLIC_TURNSTILE_SITE_KEY` or `TURNSTILE_SITE_KEY` from the shell, `.env.local`, or `.env`. If neither is set, setup asks for the public site key. It saves the selected value as canonical `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in ignored `.env.local`, adds or updates it in `cloudflare.config.ts` (used by `cf deploy`), then checks active upstream Worker versions for the configured value.
5. Prompts only for missing required Worker secrets. For Turnstile, it first checks the shell, `.env.local`, and `.env`, then uses a hidden prompt if no value is set. The secret is sent to the Worker but is not written to a local file. It hashes a newly entered admin password locally with the project's PBKDF2-SHA-256 format (100,000 iterations). It also creates a random `MEDIA_STORAGE_API_KEY` if needed, keeps a local copy in ignored `.env.local`, and installs it as a Worker secret.
6. Runs type-checking and tests in parallel, then builds the Cloudflare Worker.
7. Requires applying pending remote D1 migrations before deployment. Declining cancels the deployment.
8. Deploys, sets newly supplied required Worker secrets, then offers optional integrations that are not already configured.
9. Verifies that every active Worker version has the expected Turnstile site-key variable after deployment. For each selected optional integration, setup reuses a matching shell or local environment value when available. Otherwise it asks for a value, keeps it private while entering it, and stores it with Wrangler.

The admin file library can upload miscellaneous files to Cloudflare R2 or the private Hugging Face bucket `ybnk/abyndotxyz`. Miscellaneous R2 objects are served through `https://diri.pp.ua/api/media/misc/<filename>` after the site access check; blog assets remain served at `/api/media/blog/assets/<path>`. The private storage API reads and writes `misc/` objects on either backend using `GET` or `PUT` at `/api/storage/{r2|huggingface}/misc/<key>`. It bypasses the Turnstile page gate only for this path, still enforces IP bans, and requires `Authorization: Bearer <MEDIA_STORAGE_API_KEY>`. There is no application-level upload-size cap: R2 bodies stream, while Hugging Face uploads are buffered for signing, so Cloudflare request and Worker memory limits still apply. The API does not support deletion.

CORS is disabled unless `MEDIA_STORAGE_ALLOWED_ORIGINS` contains the exact browser origin(s), comma-separated. Put the value in `.env.local` before deployment; setup syncs it into `cloudflare.config.ts` and `wrangler.toml`. Wildcards are rejected. CORS does not protect a bearer token, so keep `MEDIA_STORAGE_API_KEY` in the other project's backend secret store rather than browser code. Setup generates and stores the key in ignored `.env.local`; rotate it with `ROTATE_MEDIA_STORAGE_API_KEY=1`. You can also rotate or replace the Worker secret in Cloudflare's dashboard, then update the other project's secret to match.

Hugging Face uploads require S3 credentials generated from a Hugging Face access token with write permission; use the generated S3 access key ID (`HFAK…`) and secret, not the token or the CLI login. Configure them as the optional `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` Worker secrets. The namespace-specific endpoint (`https://ybnk.s3.hf.co`), `us-east-1` region, and path-style bucket addressing are configured in the Worker. The bucket is private; the admin uploader returns its `hf://` object path, not a public URL.

On later updates, run `bun run deploy:setup:cloudflare` again. To replace the existing admin password, opt in explicitly:

```sh
ROTATE_ADMIN_PASSWORD=1 bun run deploy:setup:cloudflare
```

To automatically accept required production confirmations and skip optional integrations, run:

```sh
AUTO_CONFIRM_DEPLOY=1 bun run deploy
```

This approves deploying the entire working tree and applying remote D1 migrations. Review the diff and confirm the account/resource output first. Missing required credentials are still required; an interactive run prompts for them, while a non-interactive run must provide them through the environment or local env files.

To prompt to replace existing optional integration secrets as well:

```sh
REFRESH_OPTIONAL_SECRETS=1 bun run deploy:setup:cloudflare
```

The script cannot retrieve or back up existing secret values. Keep your own secure copy of any credentials before rotating them. If `ADMIN_PASSWORD_HASH` contains a hash made with the old 600,000-iteration setting, rotate it once with `ROTATE_ADMIN_PASSWORD=1`; the current verifier accepts the 100,000-iteration format.

The script does not create a Turnstile widget or obtain third-party credentials. Create the widget and have the keys ready before setup. See the [configuration reference](./configuration.md) for all required and optional values.

`VPNAPI_API_KEY` is optional and is offered with the other optional Worker secrets. When configured, visitor page views are looked up once per IP per UTC day. Failed results are cached for five minutes, but that IP is not looked up again until the next UTC day; VPN, proxy, Tor, and relay flags never create bans automatically. Visitor IPs and page paths older than 30 days are pruned on a new visit or through the admin prune action; opening the logs does not delete records. IP bans are manual, exact-address bans and stay in effect until removed. Admin and auth routes remain accessible so an administrator can undo a ban.

Do not run `bun run deploy:cloudflare` as a substitute for setup on a new Worker. The setup command configures required admin and Turnstile secrets after the first deployment. This project deploys Cloudflare build output with `cf deploy`; do not use `wrangler deploy` for this project.

## Verify the deployment

After setup finishes, check the main routes:

```sh
curl -fsSI https://diri.pp.ua/
curl -fsSI https://diri.pp.ua/api/discord-profile
curl -fsSI https://diri.pp.ua/api/guestbook
```

Then test admin sign-in and a guestbook submission in a browser. Confirm that Turnstile loads and rejects an unverified submission. Use the local preview before deploying to check local bindings:

```sh
bun run preview
```

If you have an existing upload, request its full `/api/media/<object-key>` URL to check the media route.

## Move legacy R2 records

If older blog or photo records are JSON objects in R2, sign in at `/admin` and use the protected importer once. It preserves existing D1 values, imports supported records, and leaves the source objects in R2.

The importer route is `POST /api/admin/import-legacy-r2`. It requires an admin session and CSRF token. The root [README](../README.md#data-migration) covers importing records from the former SQLite store.

## Roll back

Use Cloudflare's Worker deployment history to restore the previous release. Check that D1 migrations remain compatible with that release before rolling back code.
