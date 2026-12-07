# Take: Story Arcs — "Cold Open"

> Every case is a story that is still being told — across years, across programmes, out of order. Cold Open puts the chapters back in sequence, tells you what you missed, and never tells you how it ends before you get there.

Mock-ups: `mockups/story-arcs/index.html` (static HTML, no build, open in a browser). Renders: `~/hopper/research/crimeweb-takes/story-arcs/`.

## Premise

True crime coverage is a serial with no showrunner. A case happens, goes cold, breaks open, goes to trial, ends, and then gets revisited — and each programme covers whichever stretch it likes, whenever it likes. CrimeWeb already knows the thing that makes this fixable: **the unit is the Case, not the release.** Cold Open goes one step further and treats each Case as a **Story** with **Chapters**, and each episode as a **Telling** of some of those chapters.

## Audience

People who want the whole story rather than more episodes: they watch an episode, get hooked, and want to know what else to watch and in what order, without the ending being spoiled by a thumbnail, a title or a synopsis.

## Core loop

1. **Find a story**: on the shelf, in _Broke Wide_, or from an episode you just watched.
2. **Follow it.** You get a watch order sequenced by **what each episode covers, not when it aired**. Nicholas Rossi's 2026 20/20 episode goes _before_ Dateline's 2024 one.
3. **Watch, then mark it seen.** Progress is measured in chapters. The **spoiler shield** seals anything past your place in the story: chapter names, outcomes, and synopsis lines.
4. **Come back.** A **Previously on…** recap is written only from what you've already watched, followed by the next chapter.
5. **Get pulled back in.** You get a notice when a new chapter airs, including one that belongs at the _start_ of the story, or when the story **breaks wide** (Convergence).

## What's new compared with CrimeWeb today

| CrimeWeb                  | Cold Open                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Coverage timeline (home)  | **Now Following** shelf: continue, new chapter, broke wide, premieres, stories still waiting for an ending          |
| Case dossier              | **Story** page: cold open, chapters, untold chapters, a watch-it-in-order rail, story order shown against air order |
| Convergence briefing      | **Broke Wide**: the night a second programme picked it up, "pick your telling", and a who-opens/who-follows ledger  |
| Wave / Revival            | "The story went quiet for four months, then came back" — narrated inline                                            |
| Watchlist (unused table)  | Following, with chapter progress and per-story alerts                                                               |
| —                         | Spoiler shield · Previously on · alternate tellings of the same chapter                                             |
| Timeline / Review / Merge | Kept, renamed **The Reel** and **The Cutting Room** (editing the story is editing)                                  |

## Naming and voice

Product: **Cold Open**. Glossary: Story (Case), Chapter (story phase: crime → trail → accused → trial → verdict → after), Telling (Media Item), Watch order, Broke wide (Convergence), Revival, Untold chapter, Spoiler shield.
Voice: a narrator. The copy is present tense, italic serif and short: _"He arrived as Mr. Right."_ It never editorialises past what the synopses support. The look is prestige noir: Didot title cards, letterboxed 2.39:1 heroes, film grain, sodium-amber for progress, crimson for "broke wide" and anything new.

All cases, programmes, dates, synopses and convergence numbers in the mock-ups come from the local seed (`import-v1-catalogue.sql` + `seed-local-cases.sql`). The chapter titles and narration are hand-written from those synopses, which is the fixture an AI pass would replace.

## How it would be built (not built yet — mock-ups only)

- **Chapters**: a heuristic phase classifier over title + overview (keywords such as _charged_, _trial_, _verdict_, _plea_), producing each telling's `opens`/`reaches` phase. Watch order sorts by reach, then opens, then air date. Workers AI drafts chapter titles, loglines and recaps **once per (case, last media item)**. The result is cached in an additive `story_narration` table and editable in the Cutting Room. Readers never trigger AI, and the heuristic is the offline fallback.
- **Shield**: redaction is keyed to the reach of each telling compared with the reader's furthest watched reach. It covers outcome terms and the names of `perpetrator`/`suspect` people who don't appear in the case title.
- **Tracking**: reuse `watchlist` and `user_media_state`, and add `last_seen_at` and `spoiler_shield` columns in an additive migration.

## Data needed next

- **Episode transcripts / closed captions**: real chapter boundaries and spoiler detection, rather than inferring them from a two-line synopsis.
- **Podcasts and long-form docuseries** (Apple/Spotify feeds, Netflix/Hulu limited series): most "chapters" live there. With five TV sources, stories are 1–3 tellings long.
- **Court records / docket feeds** (PACER, state portals): these would tell the _untold_ chapters (trials, sentencing, appeals) and fire "a chapter happened" before TV catches up.
- **Streaming availability** (JustWatch-style): "where to watch" for each step of the watch order. Without it, "Watch next" can't deep-link anywhere.
- **Runtimes and air times**, for "90 seconds to catch up, 84 minutes to finish".
- **Better incident dates**: `occurred_year` is present on ~14% of cases, and cold opens need it.
