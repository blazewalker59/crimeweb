# Take: The Case Board

**You're not browsing a catalogue. You're working cases.**

Mock-ups: `mockups/case-board/index.html` (open it in a browser; no build step).

## Premise

CrimeWeb's core insight stays the same: track true crime by **case**, not by release, and surface the
rare moment when a second outlet independently picks a case up. The Case Board puts the user in the
investigator's chair. Every Case is a **case file** on a desk. Every new episode is **evidence**
landing in that file. Red string runs between files that share a person or a place. The app is
your case room: a cork wall in a dark office under one lamp.

## Who it's for

The invite-list viewer who already follows specific cases and wants to know when one of _theirs_
moves. Today they search Dateline listings and Reddit threads for that. They don't want a feed;
they want a caseload. They'll happily spend thirty seconds verifying a link or stamping a status
if it makes their files more accurate.

## The core loop

1. **Take** a case, off the wire or out of the cabinet. It's now on your desk.
2. **New evidence** lands in your tray when coverage of a taken case airs or is filed.
3. **Read and file** each exhibit. Verify the ones the pipeline wasn't sure about. Your verdict
   is the review queue, folded into the place you already are.
4. **Watch the fuse.** Each single-outlet wave opens a 90-day window. If a second outlet airs
   inside it, the file is **corroborated**. That's Convergence (ADR-0004) with a countdown.
5. **Stamp** the status, **pin** a theory, **follow the string** to the next file.

## Screens (mocked)

| Screen               | What it shows                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The Board** (home) | Typed shift report, desk tallies, your caseload as polaroids strung together, "On the wire" teletype, unassigned files                               |
| **Case file**        | Docket tab, status stamp + history, people pinned, case clock (incident → first air → corroboration), witness lanes, exhibits by wave, private notes |
| **New Evidence**     | The tray: each exhibit with a "what it means" line, verify-in-place, and the corroboration watch                                                     |
| **The Wall**         | All 28 files clustered by region with strings. Click a file to pull its strings; filter to your desk or to corroborated files                        |
| **Mobile**           | Board as a two-column polaroid grid, with a bottom tab bar (Board · Evidence · Wall · Cabinet · Search)                                              |

## What's new compared with current CrimeWeb

- **Tracking is the product.** Take/drop a case (the existing `watchlist` table, finally used),
  plus a per-file "last read" that powers the New Evidence tray and the nav badge.
- **Status lifecycle:** Open · Cold · Arrest · Trial · Verdict · Reopened. It's _inferred_
  conservatively and shown with a dashed stamp: a named perpetrator means Arrest, a crime 10+ years
  old with nobody named means Cold, anything else is Open. A member's stamp replaces the inference.
  Stamps are global graph state, attributed and undoable, per ADR-0002.
- **Corroboration watch:** open waves shown as fuses counting down the 90-day window.
- **Red string:** cross-case links from shared names and regions, parsed from `location`.
- **Private notes:** theory, question, lead, or plain note, pinned per user per case.
- **Review folded in:** low-confidence links show up as "needs your eyes" inside the files you
  follow, so review is no longer a chore on a separate page.
- **Navigation renamed:** Timeline → _On the wire_, Cases → _Cabinet_, Briefing → _Wire Room_,
  Review → _Intake_, Merge → "same incident?" inside Intake, Search → _Run a name_.

## Naming and voice

Procedural, terse, typed. Short declaratives in the style of a shift report: "Four files moved
while you were off. One came back from the dead." The jargon is consistent: _file_, _exhibit_,
_take it_, _file it_, _corroborated_, _back on air_, _the window_. The voice is never glib about
victims: the noir lives in the furniture, not the people. Victims' names are always written in
full, and the joking stops at the case title.

**Visual language.** Dark cork lit by a warm lamp pool. Paper stock carries dark ink at ≥7:1
contrast. Labels are set in a typewriter face, body copy in a condensed sans for legibility, and
handwriting appears only for captions and notes. Every stamp, string and flag also carries text,
so colour and decoration never carry meaning alone.

## Data needed for full functionality

- **Schema (additive):** `cases.case_status` plus who set it and when, `watchlist.last_seen_at`,
  and a `case_notes` table. Status changes go through `graph_audit`.
- **More sources:** podcasts (episode feeds and transcripts), local and national news, and
  YouTube channels. Corroboration means more with five kinds of outlet than with five TV shows.
- **Court dockets** (CourtListener/PACER, state portals). These would turn the inferred
  Arrest/Trial/Verdict into dated, sourced status changes, and a filing would count as evidence too.
- **Richer people:** detectives, prosecutors, defence attorneys and witnesses from transcripts and
  dockets. Today's data only names victims and the accused, so the seed has **zero** shared-name
  strings. Name strings are the ones that crack cases.
- **Normalised places:** geocoded locations (city/county/state), so strings and the wall can
  group by more than parsed state names. Nine seed cases have no location at all.
- **Crime dates:** `occurred_year` is missing on most cases. The case clock and Cold inference
  depend on it, so the dossier should prompt for it.
- **Notifications:** an optional email or push digest of the tray, built on the existing cron.

## Honest caveats in the mock-ups

All case, show, title, overview and air-date content is real seed data
(`scripts/seed-local-cases.sql`, `scripts/import-v1-catalogue.sql`). Stills are TMDb. "Today" is
pinned to 26 Jan 2026, just after the newest seeded coverage. The caseload, read state, the
stamped statuses (Verdict, Trial, Reopened), the notes and the teammate "M." are illustrative.
Docket numbers are invented.
