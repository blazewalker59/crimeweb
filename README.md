# CrimeWeb

What have the major true crime programs just aired, and has that case been covered before, by the same program or another one?

Invite-only: access is a hand-maintained allowlist, enforced at Google sign-in.

## What it does

- **Latest** (`/`): every new episode from Dateline, 20/20, 48 Hours and the other episodic programs in the catalogue. Newest first, grouped by day, and filterable by program. Each episode shows its case and a stamp: **First time covered**, or a red **Covered before** with the programs that covered it and when. The same program is marked ↻. Open the stamp to see every earlier telling and how long before it aired.
- **Case** (`/case/:id`): every telling of a case across all programs, newest first. Each one is marked as the first coverage, a new program, or the same program again.
- **Search** (`/search`): cases and episodes, each with its stamp. Full-text, via D1 FTS5.
- **Fix** (`/fix`): confirm or reject uncertain case links, merge duplicate cases, and undo either.
- **Ingest**: a daily TMDb refresh, weekly guarded discovery, and a four-hourly extraction drain on Cloudflare cron. It runs over a versioned, hand-verified catalogue of episodic shows, docuseries and documentary films (ADR-0005). Docuseries and films count as prior coverage but are not listed in Latest (ADR-0009).

The coverage rules live in `src/lib/coverage.ts` and are written out in ADR-0009.

## Tech Stack

- **Framework**: [TanStack Start](https://tanstack.com/start) (React)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Build**: [Vite](https://vite.dev/) 8, [Vitest](https://vitest.dev/) 4, ESLint + Prettier
- **Package manager**: [Bun](https://bun.sh/)
- **Database**: Cloudflare D1 + Drizzle
- **Auth**: better-auth with Google, behind an invite allowlist
- **Extraction**: Workers AI
- **Data**: [TMDb API](https://www.themoviedb.org/documentation/api)
- **Deployment**: Cloudflare Workers

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) installed
- A Google OAuth client, for sign-in
- TMDb API key (get one at [themoviedb.org](https://www.themoviedb.org/settings/api)) — only to run ingest

### Installation

```bash
# Clone the repository
git clone https://github.com/blazewalker59/crimeweb.git
cd crimeweb

# Install dependencies
bun install

# Local secrets (see the file for what each one is)
cp .dev.vars.example .dev.vars

# Create the local D1 schema
bun run db:migrate:local
```

The local database starts empty. Ingest is cron-driven and its extraction step
needs Workers AI, which has no local implementation. To get data to look at,
load the v1 catalogue and the hand-verified development cases:

```bash
bunx wrangler d1 execute crimeweb-db --local --file scripts/import-v1-catalogue.sql
bunx wrangler d1 execute crimeweb-db --local --file scripts/seed-local-cases.sql
```

### Development

```bash
bun run dev
```

The app will be available at `http://localhost:3000`.

### Building for Production

```bash
bun run build
```

Deploys happen in CI: merging to `main` runs `.github/workflows/ci.yml`, which
calls the shared workflow in [blazewalker59/ci](https://github.com/blazewalker59/ci).
It builds once, applies D1 migrations, ships that exact `dist/` to Cloudflare
Workers and checks `/health`. `bun run ship` does the same thing locally.

## Project Structure

```
src/
├── components/      # Coverage stamps, the shared broadcast pieces, Header/Footer, common states
├── db/              # Drizzle schema and the per-request D1 client
├── lib/             # Coverage rules (coverage.ts), auth, allowlist, dates
├── routes/          # TanStack Router pages (file-based)
├── server/          # Server functions, one module per surface
│   └── ingest/      # The cron pipeline: refresh, discover, extract
├── __tests__/       # Unit tests (node) and integration/ (real D1 under workerd)
├── worker.ts        # Worker entry: TanStack Start fetch + scheduled ingest
└── styles.css       # Tailwind theme
drizzle/             # Generated migrations, applied by CI before deploy
docs/                # Schema notes, ADRs and research
scripts/             # One-off import, local seed, ingest dry run, extraction benchmark
```

## Scripts

| Command                    | Description                                         |
| -------------------------- | --------------------------------------------------- |
| `bun run dev`              | Start development server                            |
| `bun run build`            | Build for production                                |
| `bun run fmt:check`        | Prettier check                                      |
| `bun run lint`             | ESLint, no warnings allowed                         |
| `bun run typecheck`        | Type-check only                                     |
| `bun run test`             | Unit + tear properties, then integration (real D1)  |
| `bun run test:unit`        | Unit tests and tear properties once                 |
| `bun run test:integration` | Integration tests against a real local D1           |
| `bun run test:model`       | tear model tests (fixed seeds)                      |
| `bun run test:watch`       | Unit tests in watch mode                            |
| `bun run ci`               | Everything CI runs, cheapest first, then the build  |
| `bun run db:generate`      | Generate a migration from `src/db/schema.ts`        |
| `bun run db:migrate:local` | Apply migrations to the local D1                    |
| `bun run ingest:dry-run`   | What the curated catalogue would ingest (no writes) |
| `bun run ship`             | `ci`, migrate D1, deploy `dist/`, smoke `/health`   |
| `bun run cf:tail`          | Tail production Worker logs                         |

## Look

**Broadcast** (see [docs/design.md](docs/design.md)): a late-night broadcast,
deep black and one broadcast red, the same on the landing page and in the app.
Each program gets its own colour chip; red is kept for a red "Covered before"
stamp, what aired tonight (and the ON AIR light), and primary actions. The
shared pieces (stamps, monitor, chyron, evidence tags, tape) are in
`src/components/broadcast.tsx`, and the tokens in `src/styles.css`.
Program colours are in `src/lib/programs.ts`, where you add a colour for a
new program; a test checks it passes AA.

## Secrets and configuration

Secrets are Worker secrets (`wrangler secret put`), and `.dev.vars` locally:

| Secret                 | Used by                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`   | Session signing                                                       |
| `GOOGLE_CLIENT_ID`     | Google sign-in                                                        |
| `GOOGLE_CLIENT_SECRET` | Google sign-in                                                        |
| `TMDB_API_KEY`         | Ingest (daily refresh, weekly discovery), and `ingest:dry-run --live` |

Unused since ADR-0009 and safe to delete from production: `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `HARK_WEBHOOK_URL`, and
`TMDB_API_READ_ACCESS_TOKEN`.

Plain configuration lives in `wrangler.toml` `[vars]`: `BETTER_AUTH_URL` (the
canonical origin, https://crimeweb.blaze.red), `BETTER_AUTH_EXTRA_HOSTS` (the
legacy workers.dev host, which can still complete sign-in on itself), and
`ALLOWLIST_EMAILS`, the comma-separated invite list. The list fails closed —
if it is empty, nobody can sign in.

## Data Attribution

Episode data provided by [TMDb](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.

## License

MIT
