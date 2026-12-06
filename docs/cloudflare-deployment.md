# Cloudflare deployment

The site runs as a Cloudflare Worker built with OpenNext. D1 stores application data. The private R2 bucket `mine` stores uploads and is accessed through the `MEDIA` binding.

## What you need

- Bun and Node.js 18 or newer.
- Wrangler authenticated to the Cloudflare account that manages `diri.pp.ua`.
- The D1 database and R2 bucket named in `wrangler.toml`.
- A Turnstile widget for `diri.pp.ua`, with its public site key and secret key.

The current Worker is created by the first deployment. The D1 database and R2 bucket must already exist. If you use another Cloudflare account, create those resources and update their IDs or names in `wrangler.toml`.

## Prepare Cloudflare

Install dependencies and authenticate Wrangler:

```sh
bun install --frozen-lockfile
bunx wrangler login
bunx wrangler whoami
```

Check that Wrangler can see the configured resources:

```sh
bunx wrangler d1 list
bunx wrangler r2 bucket list
```

Create a Turnstile widget in Cloudflare's dashboard. Add `localhost` to its allowed hostnames if you also want to test it locally. Keep the secret key private.

## Run setup and deploy

Start the interactive setup from the repository root:

```sh
bun run deploy:setup
```

The command:

1. Shows any uncommitted changes and asks whether to deploy the entire worktree.
2. Lists the Cloudflare account's D1/R2 resources so you can confirm they match `wrangler.toml`.
3. Collects the Turnstile keys and admin username/password. It hashes the admin password locally with PBKDF2-SHA-256 (100,000 iterations), the maximum supported by Workers Web Crypto.
4. Runs lint, type-checking, tests, and the Cloudflare build.
5. Asks before applying remote D1 migrations and deploying.
6. Sets the required Worker secrets, then offers optional integration secrets one by one.

The script does not create a Turnstile widget or obtain third-party credentials. Create the widget and have the keys ready before setup. See the [configuration reference](./configuration.md) for all required and optional values.

Do not run `bun run deploy` as a substitute for setup on a new Worker. The setup command configures required admin and Turnstile secrets after the first deployment.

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
