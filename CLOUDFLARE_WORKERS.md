# Cloudflare Workers deployment

> Local-first status: the current application changes have not been validated
> against a cloud database or deployed to Cloudflare. Keep using the local
> PostgreSQL setup described in `ИНСТРУКЦИЯ.txt`; do not deploy these changes
> until cloud testing is explicitly requested.

## Why the old Pages build failed

The Cloudflare Pages project uses the deprecated `@cloudflare/next-on-pages` adapter. It requires every dynamic route to use Next.js Edge Runtime. This app's API routes use the Node.js PostgreSQL driver (`pg`) and Drizzle, so adding `export const runtime = "edge"` would not be a safe fix. The new build uses the OpenNext Cloudflare adapter and deploys the app as a Worker instead of a Pages static site.

The OpenNext build was verified locally with Node 22.22.3. It compiles Next.js and bundles the Worker at `.open-next/worker.js`.

## Create a separate Worker

Keep the existing Pages project untouched until a Worker Preview is verified. In Workers & Pages, create a **Worker** connected to this GitHub repository using Workers Builds. Do not use the existing Pages project's build command or Pages output directory.

Use these commands in the Worker build settings:

- **Build command:** `npm run build:cloudflare`
- **Deploy command:** `npx wrangler deploy`

The repository includes `wrangler.jsonc` and the OpenNext settings. Workers Builds reads the Wrangler file from the repository for the Worker runtime configuration. `.nvmrc` pins the build to Node 22.22.3.

## HTTPS and security headers

Production requests that arrive over HTTP are redirected to HTTPS. Responses also send a one-year HSTS policy (without `includeSubDomains`). When running behind a reverse proxy, expose only the proxy and make sure it overwrites `X-Forwarded-Proto` with the real client-facing scheme; do not let browsers connect directly to an untrusted origin. For a Cloudflare custom domain, enable the zone's **Always Use HTTPS** setting as an edge-level backup.

## Database and secrets

Cloudflare cannot reach a PostgreSQL server that is available only on the Windows PC (for example, `localhost`). The cloud Worker needs a separate PostgreSQL endpoint reachable from Cloudflare. Do not expose the Windows database directly to the public internet.

Choose one connection method:

1. **Direct PostgreSQL URL:** set `DATABASE_URL` as a **Secret** on the Worker. The app's `pg` version includes the Cloudflare socket implementation. This URL must point to a database provider that permits Worker TCP connections.
2. **Hyperdrive (recommended for connection pooling):** create a Hyperdrive configuration for the remote PostgreSQL database, then add its binding to `wrangler.jsonc` using the non-secret Hyperdrive configuration ID:

   ```jsonc
   "hyperdrive": [
     { "binding": "HYPERDRIVE", "id": "<Cloudflare Hyperdrive configuration ID>" }
   ]
   ```

   Insert this as a top-level property in the Wrangler file and replace the placeholder; do not copy the angle brackets. The database credentials stay inside Hyperdrive. The app prefers this binding; `DATABASE_URL` remains the local-development fallback.

Set `JWT_SECRET` as a **Secret** on the Worker too; it must contain at least 32 random bytes. Pages secrets do not automatically transfer to a Worker. Never put passwords or tokens in `wrangler.jsonc`, Git, logs, or screenshots.

Login and registration throttling currently uses a process-local in-memory limiter. It is useful for a single local process but is not a shared/distributed control for a public Worker; cloud deployment would need a reviewed shared rate-limit mechanism or upstream protection first.

The Wrangler configuration defaults `ADMINTRACK_READ_ONLY` to `true`. Worker Previews use a separate `previews.vars` block, so this safety setting must be defined there as well; the repository keeps it `true` for both. API writes are rejected with HTTP 405; login is read-only and skips automatic owner/last-login writes. Keep Preview read-only and use a separate staging database for it. The current Worker setup is intentionally read-only until a separate Production configuration and database are reviewed; do not turn writes on globally while Preview builds use the same configuration.

## Build and deployment commands

- `npm run build:cloudflare` — build the Worker bundle; does not run migrations or import CSV.
- `npm run preview:cloudflare` — build and run a local Wrangler preview. Configure its database carefully; database-backed GET requests can still read from the configured database.
- `npm run deploy:cloudflare` — build and deploy with Wrangler after Cloudflare authentication and the database connection are configured.

The ordinary Windows workflow remains `npm run dev` with the local `.env.local`. Copy `.env.example` to `.env.local` and replace every placeholder; never commit `.env.local`. For a brand-new local database, the first owner is created only when both `ADMINTRACK_BOOTSTRAP_USERNAME` and a unique `ADMINTRACK_BOOTSTRAP_PASSWORD` (at least 12 characters and no more than 72 UTF-8 bytes) are configured. Existing owner accounts are left untouched; there is no built-in default account. `drizzle-kit` reads `DATABASE_URL` from `.env.local` through `drizzle.config.ts`. No database schema or data changes are performed by build/deployment commands.

After a Worker Preview and its database connection have been verified, disable the old Pages Git deployment so it stops producing the incompatible `next-on-pages` check. Keep the Pages deployment until then so the current site is not removed prematurely.
