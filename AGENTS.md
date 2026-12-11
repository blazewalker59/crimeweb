# Agent Rules

## Build & Development

- **Never run the dev server** (`bun run dev`) as part of your workflow. The user will run this themselves.
- Use `bun run build` to compile the project for production.
- Use `bun run typecheck` to type-check without emitting files.
- Use `bun run fmt:check` and `bun run lint` for Prettier and ESLint, and `bun run lint:fix` / `bun run format` to fix.
- Use `bun run ci` to run exactly what CI runs before pushing.
- **Bun is the package manager.** `bun.lock` is committed and CI installs with
  `--frozen-lockfile`; do not introduce a second lockfile.
- The production server can be tested briefly with `node .output/server/index.mjs` if needed, but prefer letting the user handle this.

## Auth

- Every route that shows the case graph guards itself in `beforeLoad`, but that
  only stops the page rendering. Every server function is also a public HTTP
  endpoint, so each handler that reads or writes the graph must call
  `requireUser()` from `src/server/auth.ts` itself.

## Service worker

`public/sw.js` caches hashed build assets and icons only. Never cache a page
or a server-function response there: every page is signed-in. Sign-out goes
through `signOutOfThisDevice` (src/lib/sign-out.ts), which purges caches.

## Coverage (ADR-0009)

- The product is one question: has this case been covered before, by the
  same program or another? The rules live in `src/lib/coverage.ts` (pure,
  unit-tested) and which rows count lives in SQL in
  `src/server/coverage-data.ts` (integration-tested). Keep it that way round.
- Only confirmed links count as prior coverage; proposed ones are shown and
  labelled. Latest lists curated episode-scope Sources only (`FEED_SOURCE`),
  but every Source counts as coverage.
- Lists of ids go to D1 as one JSON parameter with `json_each` — D1 caps a
  statement at 100 bound parameters.
- Workers AI is used for extraction only, under `src/server/ingest/ai-budget.ts`.
  A new call site must record its neurons there.
- Keep it small. Before adding a surface, ask whether it helps answer the one
  question; ADR-0009 lists what was cut and why.

## Testing

- Run `bun run test:unit` for the unit suite (examples and tear properties),
  and `bun run test:model` for the tear model tests in `src/__tests__/model/`.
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

One pipeline, `.github/workflows/ci.yml`, for PRs, main and a nightly run. It
calls the shared reusable workflow in `blazewalker59/ci` (pinned by SHA). The
`ci` job runs `bun run ci` once (format, lint, typecheck, unit + integration
tests, tear model tests, build) and uploads `dist/`; on main, `deploy` runs
`migrate:remote`, then `deploy:dist` ships that exact artifact (no rebuild),
then polls `/health`. Worker secrets are managed out-of-band with
`wrangler secret put` and are not uploaded per-deploy.

Migrations are applied **before** the deploy step, so a migration failure
blocks the deploy rather than leaving new code against an old schema. Migrations must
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
- `/src/lib/` - Coverage rules, auth, the allowlist, and shared pure helpers
- `/src/components/` - Reusable UI components
- `/drizzle/` - Generated migrations, applied by CI before deploy

## Environment

- Secrets are Worker secrets, set with `wrangler secret put`, not `.env`:
  `TMDB_API_KEY`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`. Locally they go in `.dev.vars` (see
  `.dev.vars.example`). Nothing reads `TMDB_API_READ_ACCESS_TOKEN`, `VAPID_*` or
  `HARK_WEBHOOK_URL`; don't reintroduce them.
- `wrangler types` cannot see secrets; they are declared in `src/secrets.d.ts`,
  which augments `Cloudflare.Env` (not the global `Env` — merging there is silent)
- Runtime: Bun
- Framework: TanStack Start (React) on Cloudflare Workers
