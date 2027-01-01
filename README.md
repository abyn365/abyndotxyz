# diri.pp.ua

Personal portfolio built with SvelteKit, TypeScript, and Svelte 5. Cloudflare Workers runs the app, D1 stores application data, and the private `mine` R2 bucket stores uploaded media. Render remains an optional deployment target.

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

The development command applies migrations to Wrangler's local D1 database before starting Vite. The Turnstile/IP gate is production-only, so a fresh local setup does not need Turnstile secrets. Add only the integration credentials you need to `.env`. Do not commit `.env`.
`bun run dev` and `bun run build` target Cloudflare by default. Use `bun run dev:render` and `bun run build:render` only to exercise the optional Render adapter against Cloudflare D1/R2 credentials; use staging resources for that workflow.

On Windows, use the [Windows setup guide](./docs/windows_testing.md).

## Cloudflare Workers deployment

The default `bun run deploy` command runs the interactive Cloudflare setup and deployment. The guide covers the account, D1 and R2 bindings, Turnstile keys, admin setup, and migrations:

```sh
bun run deploy
```

The command requires an interactive terminal. It checks the current worktree and Cloudflare resources before deploying. It asks for required credentials, creates the admin password hash locally, and lets you skip optional integrations.

## Optional Render deployment

Render remains available as a secondary target. Its free web service sleeps after inactivity; Cloudflare D1/R2 remain the durable stores. See the [Render deployment guide](./docs/render-deployment.md) for setup and cost behavior.

## Data migration

To migrate an existing `kv.sqlite` database, export its unexpired entries and apply the SQL file to D1:

```sh
bun scripts/export-legacy-kv.ts kv.sqlite legacy-kv-import.sql
bunx wrangler d1 execute abyndotxyz --remote --file=legacy-kv-import.sql
```

The export contains stored sessions and other application data. Keep it private and delete it after a successful import. For legacy blog and photo records stored in R2, follow the importer steps in the [deployment guide](./docs/cloudflare-deployment.md#move-legacy-r2-records).
