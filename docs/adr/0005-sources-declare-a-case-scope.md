# Sources declare a case scope; a docuseries is resolved once

> **Status: in force.** Since [ADR-0009](0009-back-to-basics.md), case scope also decides what Latest lists (episode scope only) and that a docuseries counts as one telling of a case.

Until now every Source was a Dateline: an endless run of episodes, each about a different Case, each extracted on its own (ADR-0003). That model fit the five curated network shows and almost nothing else. Most of the coverage CrimeWeb lacks — and that Cold Open's Stories need to run longer than one to three Tellings — lives in long-form docuseries and documentary films. Their shape is the opposite of Dateline's: _Making a Murderer_ is twenty episodes about one Case, and its third episode ("Plight of the Accused") never names the victim at all, so per-episode extraction would mint a fragment of a Provisional Case for every chapter.

We give every Source a **case scope**, stored on `sources.case_scope`:

- **`episode`** — each Media Item is its own Case candidate. Dateline, Forensic Files and the other episodic staples, anthology docuseries (_Death in the Dorms_, _The Confession Tapes_), and the documentary films bucket.
- **`season`** — one Case per season, for anthologies whose seasons each follow one case (_Wild Crime_).
- **`series`** — one Case across every episode (_Making a Murderer_, _The Jinx_, _Sins of Our Mother_).

For `series` and `season` scope, extraction makes **one** model call per group, over the series overview plus every episode's title and overview, and attaches every episode to the resulting Case. Resolution, the confidence threshold and the review queue are unchanged: the group's Case still resolves onto an existing Case by person name (so _Low Country: The Murdaugh Dynasty_ lands on the Murdaugh Case Dateline already created), follows the merge chain, and links below 0.75 confidence are `proposed`, for /review. Episodes that arrive later — a _Part Two_ years on — inherit the group's live link without another call. A film is one Media Item, so it needs no special case: `episode` scope, one call, one Case.

A **curated catalogue** (`src/server/ingest/catalogue.ts`, versioned) declares the scope of each hand-picked Source, verified against its TMDb page. Discovery infers scope for everything else, conservatively.

## Considered options

- **Infer scope from TMDb's `type`** (Miniseries vs Documentary). Rejected as the sole signal: TMDb types _Death in the Dorms_, an anthology, as Miniseries; types _Making a Murderer_, a single case, as Documentary; and types _American Justice_, _The FBI Files_ and Netflix's _Unsolved Mysteries_ as Scripted. Type is one input to discovery's heuristic, which only chooses `series` on strong evidence and otherwise falls back to `episode`.
- **Keep per-episode extraction and rely on person-name resolution to join episodes.** Rejected: docuseries episodes are chapters, and chapters often name no one. It would also spend one model call per episode where one per series does better, because the model sees the whole story at once.
- **Model a docuseries as a Case Series.** Rejected: a Case Series groups several incidents (ADR-0001). Most single-case docuseries are about exactly one incident. Serial-killer docuseries (_Night Stalker_, _Conversations with a Killer_) are the exception; they resolve onto one Case, which a human can re-target to a Series. Automatic Series minting is future work.
- **One Source per film.** Rejected for now: it would flood the source filter with one-item Sources. Films share the `Documentary films` bucket, so two films about one Case do not count as Convergence between themselves. They still converge with every TV Source.

## Consequences

- **One additive migration** (`0002_source_case_scope`): `sources.case_scope` (default `episode`, so every existing row keeps today's behaviour), plus `overview` (the series description the group prompt reads), `tmdb_status` and `refreshed_at` (scheduling). It must be applied to remote D1 before the new Worker runs, which CI's `migrate` job already does.
- **Refresh is scheduled and budgeted.** Sources are walked least-recently-refreshed first, under a per-run TMDb request budget. `refreshed_at` is stamped only after a complete walk, so a backfill that outgrows one run resumes in the next. Ended shows are re-walked monthly, not daily. A docuseries' first walk takes every season, and so does a curated episodic Source marked `backfill: "all"`. Season 0 ("Specials") and not-yet-aired placeholder episodes are never ingested.
- **Extraction is budgeted in model calls, not items**, and a four-hourly drain cron (no TMDb) clears the catalogue's one-time backfill of ~2,300 calls in about a week, inside Workers AI's free daily allocation. See `bun run ingest:dry-run`.
- **Discovery gains guardrails.** The Documentary genre is required; disqualifying genres, off-topic subjects (air disasters, paranormal), non-English titles and unreleased titles are rejected; and each new show is screened again on its full details. Older unguarded discoveries are re-screened at refresh and ingest nothing if they fail.
- **Franchise spin-offs are separate Sources.** _Dateline: Secrets Uncovered_ re-reports Dateline cases, so a Case can "converge" across a flagship and its own spin-off. This is accepted for now because the spin-off is re-reported coverage that aired separately, but Heat may over-count franchise depth. A `parent source` grouping is the fix if it shows up in the briefing.
