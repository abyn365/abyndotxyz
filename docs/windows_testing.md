# Local development on Windows

Install Bun and Node.js 20.9 or newer. From the repository root, run:

```powershell
bun install
Copy-Item .env.example .env
bun run dev
```

The site runs at `http://localhost:3000`. The development command applies migrations to Wrangler's local D1 database before starting Next.js. Add credentials to `.env` only for integrations you plan to test.

Run the test suite with:

```powershell
bun test
```

For general setup, see [Local development](../README.md#local-development). For production, use the [Cloudflare deployment guide](./cloudflare-deployment.md).
