# CrimeWeb

A true crime tracker built around **cases** rather than releases — and every case is a story. CrimeWeb finds every programme's telling of a case, puts the tellings back in story order, and never tells you how it ends before you get there.

Invite-only: access is a hand-maintained allowlist, enforced at Google sign-in.

## Features

- **Stories** - Each case told in chapters (crime → trail → accused → trial → verdict → after), classified from every telling's synopsis, with untold chapters shown in place and story order drawn against air order (ADR-0006)
- **AI narration** - Chapter titles, loglines and a "Previously on…" recap written per chapter by Workers AI, once per telling set, from the cron — never on read — and checked by the classifier so it can't spoil; editable in the Cutting Room (ADR-0007)
- **Tell me when** - Alerts when a followed story gets a new chapter, breaks wide or reaches an ending, by Web Push; new stories to the owner by Hark, batched into digests during backfills; spoiler-safe copy, quiet hours, per-story toggles (ADR-0008)
- **Watch it in order** - Follow a story, mark tellings watched; the watch order sorts by what each telling covers, not when it aired, and keeps duplicate tellings as alternate angles
- **Spoiler shield** - Seals chapter names, outcomes and the accused's name past your place in the story — on the server, so the words never reach the page; per-user and per-story
- **Now Following** - The home shelf: continue, new chapters, stories that broke wide, stories told once so far, stories still waiting for an ending
- **Broke Wide** - Each convergence read as a relay — who told it first, who followed and how far behind, whether it was a revival — with "pick your telling" and a ledger of which programmes tend to lead (ADR-0004)
- **The Reel** - Every telling as it aired, newest first, with where else the story was told
- **Heat** - Stories ranked by recency of coverage multiplied by how many distinct programmes converged on them
- **The Cutting Room** - A triage inbox for links the pipeline was not confident about, merge for stories minted twice, and the narration bench, all undoable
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

# Optional: AI narration for two local stories, from the tests' fixtures
# (no Workers AI call; drop --fixture to use the real model, `wrangler login`)
bun scripts/narrate-local.ts --fixture case_dev_idaho case_dev_read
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
| `VAPID_PUBLIC_KEY`     | Web Push alerts; `bun scripts/vapid-keys.ts` makes a pair (optional)  |
| `VAPID_PRIVATE_KEY`    | Web Push alerts (optional; never commit it)                           |
| `VAPID_SUBJECT`        | Web Push contact, `mailto:` or `https:` (optional)                    |
| `HARK_WEBHOOK_URL`     | The owner's Hark alerts (optional; a credential — never logged)       |

Plain configuration lives in `wrangler.toml` `[vars]`: `BETTER_AUTH_URL`, and
`ALLOWLIST_EMAILS`, the comma-separated invite list. The list fails closed —
if it is empty, nobody can sign in. Two optional vars tune alerts:
`PUBLIC_BASE_URL` (the origin links in notifications use; defaults to
`BETTER_AUTH_URL`) and `ALERT_OWNER_EMAIL` (who receives Hark; defaults to the
first allowlisted email). An alert channel without its secrets is simply off.

## Data Attribution

Episode data provided by [TMDb](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.

## License

MIT
