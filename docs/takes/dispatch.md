# Take: CrimeWeb Dispatch — true crime on the wire

**Premise:** the true-crime media cycle is a news cycle, so CrimeWeb should run like a wire service. Every episode that airs is a _dispatch_ filed to a story (a Case). When a second outlet picks up the same case, the story is _breaking_. When a case comes back after months off the air, it is _back on the wire_. You cover beats, and every morning a Docket tells you what aired, what broke and what's on tonight.

Mock-ups: `mockups/dispatch/index.html` (static HTML, real seed data). Screenshots: `~/hopper/research/crimeweb-takes/dispatch/`.

## Audience

Heavy true-crime viewers who already juggle Dateline, 20/20, 48 Hours, Oxygen and the streamers. They want to know "is anyone else on this case?" and "what's on tonight that I care about?" without checking six apps. They're the kind of people who already say "the Karen Read case is everywhere this week," and this product says exactly that, with evidence.

## Core loop

1. **Morning: read the Docket.** It covers everything since your last read: tonight's airings on your beats, revivals, convergences, items on hold, and a status line for each beat. You mark it read.
2. **Anytime: scan the Wire.** It's a dense feed, newest first, with a priority flag, a wire slug (`ROSSI-2020`), the source and one line of copy on each row. Rows on your beats get a ★.
3. **When something breaks, open the story.** You get the relay (who led, who followed, how far behind), coverage lanes per outlet, a **flash-watch** countdown to the end of the 90-day window, and the wire log.
4. **Add beats from where you are.** One tap puts a person, place or story on your beat, and the Docket and Wire start reflecting it straight away.

## What's new (vs. today's CrimeWeb)

| Today                            | Dispatch                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| Timeline with an "Also on X" dot | **Wire** with derived priorities: FLASH / BULLETIN / URGENT / ROUTINE / HOLD / RAW                  |
| Convergence briefing (a report)  | **Breaking desk**: convergence is an _event_ with a live flash-watch window                         |
| Case dossier                     | **Story file**: relay, lanes, wire log and beat buttons                                             |
| Watchlist table (unused in UI)   | **Beats**: story, person, place, show or keyword, each with an alert level and a match preview      |
| None                             | **Docket**: a daily edition built from your beats, with private read state                          |
| Review inbox                     | **Copy desk**: a held link is framed as "one confirm from breaking", so review has a visible payoff |
| None                             | **Replay**: rewind the wire to any moment and see a story as it broke                               |

The priorities don't need a new model. They're the ADR-0004 Wave model read as a dispatch: if a dispatch makes a second source join a wave, it's a BULLETIN; a third source makes it a FLASH; the first item of a Revival is URGENT. As with Heat, only confirmed coverage can raise a priority.

## Naming and voice

- **Wire-service and newsroom vocabulary throughout.** _Dispatch, slug, beat, docket, copy desk, morgue_ (search/archive), _spike_ (reject), _file it_ (link raw copy to a case), _on hold_, _flash watch_, _back on the wire_.
- **Headlines are generated wire copy, in present tense and upper case:** "DATELINE JOINS 20/20 ON DEATH OF JOHN O'KEEFE — 1 DAY BEHIND." They're factual and come from data. There's no gore and no adjectives about victims.
- **Visual language:** teletype paper with tractor-feed edges, IBM Plex Mono for data and condensed Archivo for headlines, ink plus a single red. Priority is shown with inverted blocks and rubber-stamp marks. Number keys 1–7 switch desks, and on mobile there's a bottom key bar. Contrast is AA or better, the ticker and blinkers respect `prefers-reduced-motion`, and priority is always spelled out in text, never shown by color alone.

## Building it (when we move past mock-ups)

- **Read model:** `buildWire()` derives dispatches and priorities from the existing coverage, waves and sources. It's pure and unit-testable, with no stored priority (so it can't go stale, the same reasoning as Heat).
- **Schema (additive):** `user_beats` (user, kind, value, label, alert level) and `user_desk_state` (wire seen-at, docket read-at). Beats are private user state, per ADR-0002.
- **Routes:** `/` Wire, `/docket?asof=`, `/stories/$id` (redirecting from `/cases/$id`), `/beats`, `/morgue` (search), `/desk` (review and merge). Replay is a single `asof` parameter threaded through the read model.

## Data it needs next to fully shine

- **Listings/schedule feed** (Gracenote/TV Media or network press sites): real air times and upcoming episodes, which drive "tonight" and "on the schedule". TMDb air dates are partial and have no time slots, so the time slots in the mock-ups are illustrative.
- **Podcasts** (Apple/Spotify/Podcast Index RSS): most first coverage now happens in podcasts. Adding them would make FLASH common and the "who leads" ledger meaningful.
- **News APIs** (GDELT, NewsAPI, AP): the real-world trigger, such as an arrest, verdict or appeal, as a separate _event_ lane. That lets the app say "the verdict hit on X, and 20/20 was on air 2 days later."
- **Court dockets** (CourtListener/PACER, state portals): hearing dates as scheduled "events to watch", so the Docket can warn that a case is likely to come back on the wire.
- **Reddit / YouTube** (r/TrueCrimeDiscussion, creator channels): community heat as a leading indicator, shown as a "chatter" signal that's kept separate from Convergence.
- **Delivery:** email or push for the Docket and BULLETIN+ alerts (needs a provider and a secret, which ADR-0004 deferred).

## Risks

- Convergence is rare (6 of 28 seeded cases, and no FLASH yet), so the wire is mostly ROUTINE and RAW until podcasts and streamers are ingested. The design makes quiet visible ("NOTHING BREAKING · 99 DAYS") rather than inventing urgency.
- A news-desk tone applied to real victims needs restraint. The copy is generated from structured facts only.
