# Convergence is an event with a shape, not a multiplier

> **Status: superseded in part by [ADR-0009](0009-back-to-basics.md).** The briefing, Waves, Heat and the dossier lanes were removed. What survives: merged-away case ids redirect to their survivor, and only confirmed coverage counts.

CrimeWeb's premise is that the interesting unit is the Case and the interesting signal is Convergence — distinct Sources covering the same Case within the decay window. Until now the product only used that signal _implicitly_: as the `2 × source_count_90d` term inside Heat, and as a red dot plus an "Also on X" disclosure on the timeline. Nothing showed a Convergence as the thing it is — an event, with an order (who covered it first), a tempo (how far behind the others were) and a history (whether the Case went quiet and came back). A watchlist could have shown everything the product showed.

We make Convergence a first-class read model. Each Case's confirmed, dated Coverage is split into **Waves** (no gap longer than 90 days, the same window Heat uses); a Wave spanning two or more Sources is a Convergence, with a **Lead Source**, followers with a **Lag**, and — if an earlier Wave exists — a **Revival**. Two surfaces read it: a **Convergence briefing** at `/briefing` (recent Convergences as relays, plus a "who gets there first" ledger per Source), and a **case dossier** at `/cases/$caseId`, which gives every Case an address for the first time and draws its whole coverage history as one lane per Source.

## Considered options

- **An interactive case graph** — Cases, Sources and people as a force-directed web. The most literal reading of the name, but the data does not support it yet: there are five curated Sources, so the graph is five hubs with ~220 spokes; `case_people` rows belong to one Case each, so people never link Cases; and only ~1 Case in 20 converges. It would mostly draw the absence of structure, at the highest cost (layout, a client charting dependency, mobile).
- **An under-covered cases lens** — Cases with one Source and an old incident date. Cheap, but `occurred_year` is present on only ~14% of source metadata, so the lens would mostly reflect missing extraction, and "rarely covered" is the default state of 95% of Cases rather than a finding.
- **A weekly digest pushed by email.** Same model as the briefing, but needs an email provider, a new secret and per-user preferences before it shows anything, and the allowlist is seven people who already open the app. The briefing is the digest's content; delivery can be added on top later.

## Consequences

- **No schema change and no migration.** Waves are derived at read time from `coverage`, `media_items.released_at` and `sources`, for the same reason Heat's decay is: a stored Wave would go stale as Coverage is confirmed, rejected or merged. The pure model lives in `src/lib/convergence.ts`; the row selection in `src/server/coverage-points.ts` is integration-tested against real D1.
- **Only confirmed Coverage counts**, matching Heat. A proposed link is drawn (hollow) on the dossier but cannot create a Convergence. Undated items and within-source duplicates are excluded.
- **Waves chain.** Each item need only be within 90 days of the previous one, so a Case under continuous coverage stays one Wave even if it lasts longer than 90 days. The joining Source is always within the window of _some_ earlier coverage, which keeps this consistent with the glossary's definition; but its Lag, measured from the Wave's start, can exceed 90 days.
- **A same-day airing is a tie, not a lead.** Both Sources are credited with leading. Binge-dropped series share one `released_at`, which would otherwise hand every lead to whichever sorted first.
- **The whole Coverage history is loaded per briefing request**, because whether a Wave is a Revival depends on what preceded the period. That is ~300 rows today; revisit around 10k, most likely by bounding the load to the period plus one chained window.
- Merged-away Case ids now **redirect** to their survivor rather than 404, so a Merge does not break dossier links already shared.
