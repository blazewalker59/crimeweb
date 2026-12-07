# Agent Rules

## Build & Development

- **Never run the dev server** (`bun run dev`) as part of your workflow. The user will run this themselves.
- Use `bun run build` to compile the project for production.
- Use `bun run typecheck` to type-check without emitting files.
- Use `bun run check` for Prettier + ESLint, and `bun run lint:fix` / `bun run format` to fix.
- Use `bun run ci` to run exactly what CI runs before pushing.
- **Bun is the package manager.** `bun.lock` is committed and CI installs with
  `--frozen-lockfile`; do not introduce a second lockfile.
- The production server can be tested briefly with `node .output/server/index.mjs` if needed, but prefer letting the user handle this.

## Auth

- Every route that shows the case graph guards itself in `beforeLoad`, but that
  only stops the page rendering. Every server function is also a public HTTP
  endpoint, so each handler that reads or writes the graph must call
  `requireUser()` from `src/server/auth.ts` itself.

## Spoiler shield

Reader-facing surfaces (Stories, the shelf, Broke Wide, The Reel) must not
render a telling's title or synopsis from a raw row. Build the Story with
`buildStory()` (src/lib/story.ts) and render its `Redacted` values with
`<Redacted>` — redaction happens on the server so sealed words never ship. The
Cutting Room and search are uncut on purpose. See ADR-0006.

## Testing

- Run `bun run test:run` for the unit suite.
- Run `bun run test:integration` for the integration suite — real D1 under
  workerd, applying the same `./drizzle` migrations wrangler applies to
  production. Use it for anything touching SQL: CHECK constraints, FTS
  triggers, and SQLite functions are invisible to a fake.
- `bun run ingest:dry-run` reports what the curated catalogue
  (`src/server/ingest/catalogue.ts`) would ingest — per-Source Tellings, model
  and TMDb calls, likely matches to existing Cases — from recorded TMDb data
  and the local D1. It writes nothing and needs no keys; `--live` re-reads
  TMDb with `TMDB_API_KEY`. Adding a catalogue entry means verifying its TMDb
  id and recording it in `docs/research/curated-catalogue.verified.json`
  (see `docs/research/curated-catalogue.md`); the unit suite enforces it.
- Ingest tests never call TMDb or Workers AI: TMDb is faked from
  `src/__tests__/fixtures/tmdb/`, and extraction takes an injected model.
- Ingest runs on cron; there is no manual fetch script. To exercise it locally,
  `wrangler dev --test-scheduled` then POST `/cdn-cgi/handler/scheduled`.
  **Workers AI has no local implementation** — use plain `wrangler dev`, since
  `--local` disables the remote bindings AI requires.

## CI/CD

One pipeline, `.github/workflows/ci.yml`, for both PRs and production. It builds
once in `checks`, uploads `dist/` as an artifact, and the `deploy` job ships that
exact artifact — no rebuild. Worker secrets are managed out-of-band with
`wrangler secret put` and are not uploaded per-deploy.

The `integration` job runs the real-D1 suite, and `migrate` applies D1
migrations **before** `deploy`, as its own job, so a migration failure blocks
the deploy rather than leaving new code against an old schema. Migrations must
therefore stay additive: the old Worker keeps serving against the new schema
until deploy finishes.

## Code Style

- Use TypeScript with strict types.
- Prefer editing existing files over creating new ones.
- Keep functions small and focused.
- Use descriptive variable names.

## Project Structure

- `/src/routes/` - TanStack Router pages
- `/src/db/` - Drizzle schema and D1 client
- `/src/server/` - Server functions; `/src/server/ingest/` is the cron pipeline
- `/src/lib/` - Auth, the allowlist, and shared pure helpers
- `/src/components/` - Reusable UI components
- `/drizzle/` - Generated migrations, applied by CI before deploy

## Environment

- Secrets are Worker secrets, set with `wrangler secret put`, not `.env`:
  `TMDB_API_KEY`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`. Locally they go in `.dev.vars` (see
  `.dev.vars.example`). `TMDB_API_READ_ACCESS_TOKEN` may still be set in
  production but nothing reads it.
- `wrangler types` cannot see secrets; they are declared in `src/secrets.d.ts`,
  which augments `Cloudflare.Env` (not the global `Env` — merging there is silent)
- Runtime: Bun
- Framework: TanStack Start (React) on Cloudflare Workers
