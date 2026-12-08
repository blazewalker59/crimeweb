# Back to basics: what just aired, and has it been covered before?

_Supersedes ADR-0006, ADR-0007 and ADR-0008, and the briefing and Heat parts of ADR-0004._

CrimeWeb set out to answer one question: what have the major true crime programs just aired, and has that case been covered before, by the same program or another one? The "Cold Open" work (ADR-0006–0008) turned it into a story reader with Stories, Chapters, Tellings, Following, a spoiler shield, Broke Wide, AI narration and alerts. The owner found it far more complex than intended, and the original question got lost under all of it. We are going back to that one question and cutting everything else.

## Decision

Three reader surfaces and one correction surface:

- **Latest** (`/`): every new episode from the major programs, newest first, grouped by day, filterable by program. Each row shows the program, title and the case (name and place), plus a **coverage badge**: _First time covered_, or _Covered before_ followed by the programs that covered it (e.g. "↻ Dateline 2019 · 48 Hours 2021"). The same program is marked ↻ and listed first. Opening the badge lists every earlier telling with its date and how long before it aired ("6 years earlier"), plus anything that aired since.
- **Case** (`/case/$caseId`): every telling of the case, newest first. Each is marked _First coverage_, _New program, covered before_, or _Same program, Nth time_. A docuseries is folded into one entry.
- **Search** (`/search`): cases and episodes, each with its badge.
- **Fix** (`/fix`): uncertain links (confirm or reject), likely duplicates (merge), and undo for both.

### Coverage rules (`src/lib/coverage.ts`)

- Only **confirmed** links count as coverage. Proposed links are shown and labelled, but never turn "first" into "before".
- **Before** means an earlier air date. A same-day airing is not before. Undated tellings are never counted as before.
- **Same program** means the same Source, with two exceptions. The episodes of one docuseries (or one season of a season-scope show) are parts of a single telling, so they are never prior coverage of each other. And each documentary film is its own program, even though films share one Source.
- A docuseries counts as one telling, dated by its first episode.
- A within-source duplicate (a rerun TMDb lists twice) has no links of its own. Latest shows it with its original's case and a "Repeat of …" tag, so the original counts as the same program covering it before.

### Which programs Latest lists

Latest lists the **curated, episode-scope** Sources: Dateline, 20/20, 48 Hours, Snapped, The First 48 and the other episodic staples and spin-offs in the catalogue. That excludes docuseries and season-scope shows, which drop a whole series about one case at once. It also excludes documentary films and shows that discovery found on its own, which are long-tail and unvetted. **All of these still count as prior coverage.** A case Netflix covered in 2018 is "Covered before" when Dateline gets to it. This rule lives in one place (`FEED_SOURCE` / `isFeedSource` in `src/server/coverage-data.ts`).

### Look

One look, **Broadcast**, chosen from three candidates after a first plain pass read as too stripped back. It is dark first with light following the system, gives each program its own colour chip, and keeps colour in the badges for the one question. The tokens, chips, how to add a program colour, and the on-air dot are in [docs/design.md](../design.md).

## What was removed

Story/Chapter/Telling language and UI; the chapter classifier; Following and watch progress; the spoiler shield; Broke Wide, the Convergence briefing, Heat and the shelf; "Previously on…"; AI narration and its cron; alerts (Web Push and Hark); the noir theme (fonts, grain, letterbox; replaced by Broadcast). Old URLs redirect: `/stories/:id` and `/cases/:id` go to `/case/:id`; `/review`, `/merge`, `/cutting-room` and `/narration` go to `/fix`; everything else goes to `/` (`src/lib/legacy-redirects.ts`).

Workers AI is now used only for extraction, under the same daily budget (7,000 neurons, below the free 10,000).

## Data

**No migration at first; cleanup in 0008.** Back-to-basics shipped without a schema change. Once it was live, migration `0008_drop_unused` dropped the tables nothing read any more: `watchlist`, `user_settings`, `user_story_settings`, `user_media_state`, `story_narration`, `push_subscriptions`, `story_alert_state`, `story_events`, `alert_deliveries` and `hark_sends`. It also dropped the Heat index `cases_heat_idx`. No kept table references any of them. `ai_usage` stays, for extraction; its old `narrate` rows are harmless.

The Heat columns `cases.last_coverage_at` and `cases.source_count_90d` are unread and unwritten since 0008's Worker, but they stay one more migration. The Worker that is live while a migration runs still selects every `cases` column, so dropping them in the same deploy would break it for that window. The follow-up migration is:

```sql
ALTER TABLE `cases` DROP COLUMN `last_coverage_at`;
ALTER TABLE `cases` DROP COLUMN `source_count_90d`;
```

To generate it, remove the two columns from `src/db/schema.ts` and run `bun run db:generate`, once the 0008 Worker is deployed.

These secrets are no longer read and can be deleted (nothing in `src`, `scripts` or the workflow reads them): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `HARK_WEBHOOK_URL` (and `TMDB_API_READ_ACCESS_TOKEN`, which has been unread since v2). The optional vars `PUBLIC_BASE_URL` and `ALERT_OWNER_EMAIL` are no longer read either.

## Considered options

- **Keep Cold Open and add a "Latest" tab.** Rejected. The owner's complaint was the complexity itself. Keeping six other surfaces, a shield that redacts titles on the feed, and a narration cron does not get back to basics.
- **List every Source in Latest.** Rejected. One docuseries drop would bury a week of Dateline, and discovered shows are unvetted. They are still counted as coverage, which is what matters.
- **Drop the unused tables now.** Deferred. The data is intact and costs nothing, and dropping it can't be undone. That call is the owner's.
