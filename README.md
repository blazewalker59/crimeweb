# CrimeWeb

A true crime tracker built around **cases** rather than releases. It surfaces which criminal cases are being covered right now across television and streaming, and cross-references coverage of the same case between sources.

Invite-only: access is a hand-maintained allowlist, enforced at Google sign-in.

## Features

- **Coverage timeline** - Every release, newest first, with a disclosure showing where else a case was covered and how far apart
- **Cases, not episodes** - One Case is one criminal incident; episodes and films are _coverage_ of it
- **Heat** - Cases ranked by recency of coverage multiplied by how many distinct sources converged on them
- **Convergence briefing** - Each recent convergence read as a relay: which source covered the case first, who followed and how far behind, whether it is a revival — plus a ledger of which sources tend to lead
- **Case dossier** - Every case's own page, with its whole coverage history drawn one lane per source, split into waves
- **Correction surface** - A triage inbox for links the pipeline was not confident about, plus merge for cases minted twice
- **Search** - Full-text over cases and media, via D1 FTS5
- **Continuous ingest** - Daily refresh, weekly guarded discovery, and four-hourly extraction drains on Cloudflare cron, over a versioned, hand-verified catalogue of episodic shows, docuseries and documentary films (ADR-0005)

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
needs Workers AI, which has no local implementation, so to get data to look at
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
builds once and ships that exact artifact to Cloudflare Workers. `bun run ship`
does the same thing locally.

## Project Structure

```
src/
├── components/      # Shared UI (common/) and the Header/Footer (layout/)
├── db/              # Drizzle schema and the per-request D1 client
├── lib/             # Auth, allowlist, and small pure helpers
├── routes/          # TanStack Router pages (file-based)
├── server/          # Server functions, one module per surface
│   └── ingest/      # The cron pipeline: refresh, discover, extract, heat
├── __tests__/       # Unit tests (node) and integration/ (real D1 under workerd)
├── worker.ts        # Worker entry: TanStack Start fetch + scheduled ingest
└── styles.css       # Tailwind theme
drizzle/             # Generated migrations, applied by CI before deploy
docs/                # Schema notes, ADRs and research
scripts/             # One-off import, local seed, extraction benchmark
```

## Scripts

| Command                    | Description                                         |
| -------------------------- | --------------------------------------------------- |
| `bun run dev`              | Start development server                            |
| `bun run build`            | Build for production                                |
| `bun run check`            | Prettier check + ESLint                             |
| `bun run typecheck`        | Type-check only                                     |
| `bun run test`             | Tests in watch mode                                 |
| `bun run test:run`         | Unit tests once                                     |
| `bun run test:integration` | Integration tests against a real local D1           |
| `bun run ci`               | Everything CI runs: check, typecheck, tests, build  |
| `bun run db:generate`      | Generate a migration from `src/db/schema.ts`        |
| `bun run db:migrate:local` | Apply migrations to the local D1                    |
| `bun run ingest:dry-run`   | What the curated catalogue would ingest (no writes) |
| `bun run ship`             | `ci`, then deploy to Cloudflare Workers             |
| `bun run cf:tail`          | Tail production Worker logs                         |

## Theme

CrimeWeb uses a crime scene inspired dark theme:

- **Background**: True black (`#000000`, `#0a0a0a`)
- **Accents**: Blood red (`#b91c1c`, `#dc2626`)
- **Text**: Chalk white (`#ffffff`)
- **Highlights**: Evidence tape yellow (`#eab308`)

## Secrets and configuration

Secrets are Worker secrets (`wrangler secret put`), and `.dev.vars` locally:

| Secret                 | Used by                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`   | Session signing                                                       |
| `GOOGLE_CLIENT_ID`     | Google sign-in                                                        |
| `GOOGLE_CLIENT_SECRET` | Google sign-in                                                        |
| `TMDB_API_KEY`         | Ingest (daily refresh, weekly discovery), and `ingest:dry-run --live` |

Plain configuration lives in `wrangler.toml` `[vars]`: `BETTER_AUTH_URL`, and
`ALLOWLIST_EMAILS`, the comma-separated invite list. The list fails closed —
if it is empty, nobody can sign in.

## Data Attribution

Episode data provided by [TMDb](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.

## License

MIT
