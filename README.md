# diri.pp.ua

Personal portfolio built with SvelteKit, TypeScript, and Svelte 5. The Cloudflare adapter builds the site for Workers. D1 stores application data, and the private `mine` R2 bucket stores uploaded media.

## License

Copyright (C) 2026 abyn365. This project is licensed under the GNU Affero General Public License, version 3 only. See [LICENSE](./LICENSE). The site footer links to the source repository and license.

## Documentation

Start at the [documentation index](./docs/README.md) for setup, deployment, configuration, API routes, and feature notes.

## Local development

Install Bun and Node.js 22.17 or newer. Then run:

```sh
bun install
cp .env.example .env
bun run dev
```

The development command applies migrations to Wrangler's local D1 database before starting Vite. Add only the integration credentials you need to `.env`. Do not commit `.env`.

On Windows, use the [Windows setup guide](./docs/windows_testing.md).

## Cloudflare deployment

The deployment guide covers the Cloudflare account, D1 and R2 bindings, Turnstile keys, admin setup, migrations, and the interactive deployment command:

```sh
bun run deploy:setup
```

The command requires an interactive terminal. It checks the current worktree and Cloudflare resources before deploying. It asks for required credentials, creates the admin password hash locally, and lets you skip optional integrations.
It also recognizes music integration values in the shell or local environment: Spotify credentials, Spotify Canvas credentials, Paxsenix, and Last.fm. AMLL TTML lyrics and LRCLIB require no credentials.

## Data migration

To migrate an existing `kv.sqlite` database, export its unexpired entries and apply the SQL file to D1:

```sh
bun scripts/export-legacy-kv.ts kv.sqlite legacy-kv-import.sql
bunx wrangler d1 execute abyndotxyz --remote --file=legacy-kv-import.sql
```

The export contains stored sessions and other application data. Keep it private and delete it after a successful import. For legacy blog and photo records stored in R2, follow the importer steps in the [deployment guide](./docs/cloudflare-deployment.md#move-legacy-r2-records).
