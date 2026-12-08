# AI narration is written once per telling set, cached, and checked by the heuristic

> **Status: superseded by [ADR-0009](0009-back-to-basics.md).** Narration and its cron were removed; the `story_narration` table is unused but kept. Kept as history.

ADR-0006 classified every Telling with a keyword heuristic and deferred AI chapter titles and recaps: "readers must never trigger AI, so this needs a cached, editable `story_narration` table written once per (case, latest telling)". The heuristic held up for safety but read poorly — every chapter was called "The Trial", the narration was whichever synopsis clause matched a keyword, and "Previously on…" quoted synopses verbatim. It also had known misses (a guilty plea counted as a trial; appeals for witnesses as appeals of a verdict).

We let Workers AI narrate each Story, under the heuristic's supervision.

## Decisions

- **What the model writes, per Story, in one call:** each Telling's span (the chapter it opens on, the furthest it reaches, and whether a plea meant there was no trial), a title and a one-line logline for every told chapter, and a **tiered recap** — one "Previously on…" per chapter, each written as if the viewer had seen the story only up to the end of that chapter.
- **Tiered, so it is never per reader.** A reader is shown the tier for their place (the furthest tier at or before it). Nothing is generated for a reader, and nothing a reader does triggers the model.
- **When:** in the ingest cron, after extraction, for each Story whose _input hash_ changed: the confirmed telling set (id, title, synopsis, air date, docuseries group), the people, the title, the model and the prompt version. Proposed links never change it. Order: stories an editor asked to regenerate, then followed stories (most followers first), then Heat. Four calls per run at most.
- **Cache:** `story_narration` (migration 0004) — the validated `draft`, field-level `rejected` reasons, the model, prompt version, input hash, neurons, attempt bookkeeping, and the editor's `edits` in their own column. Three failures for one telling set and it waits for the set to change or an editor to ask.
- **The heuristic validates.** The model's output is parsed against a strict JSON schema and then checked field by field; anything that fails is dropped and the heuristic shows through in its place:
  - a span may never reach _less_ far than the heuristic's, because reach decides what the shield seals; a docuseries' spans may not go backwards against episode order;
  - a chapter's copy, and the recap through it, may not evidence a later chapter from the accused on (the same classifier, run on the AI's words), use outcome words before the verdict, or name a protected person before the accused (the shield's own term list and names);
  - every year it writes must appear in the material for that chapter (titles, synopses and air dates of the tellings that open by then) — the model may not invent or move dates;
  - no copy for a chapter no telling tells, no recap tier past how far the story is told; no links, markup, braces, or text about instructions; length caps.
- **Prompt-injection safety.** Synopses are third-party, volunteer-edited text. They reach the model as JSON inside a `<data>` block, with control, zero-width and bidi characters, angle brackets, braces and backticks stripped and each synopsis capped at 480 characters; the system prompt says the block is untrusted data. The validator assumes the model obeyed none of that.
- **Humans win.** The Cutting Room's Narration bench shows the draft beside the heuristic. An editor can override any span, title, logline or recap tier; an emptied field hands it back to the heuristic. Edits are stored apart from the draft, so regenerating replaces only the draft. Saving reports the same leak checks as warnings, but the editor's word stands. Regenerate queues the Story first and, inside the day's budget, redrafts at once. Editors' copy is still redacted like early copy on the page (names before the accused).
- **Rendering.** A sealed chapter's title is sealed at the length of its _generic_ name, so the length of a written title gives nothing away; a sealed chapter still ships no narration at all.
- **The heuristic got better too:** a guilty plea with no word of a trial now reaches the verdict but **skips** the trial, which shows as "passed over" (and, while sealed, as an ordinary unseen chapter — the skip would give the plea away); pleading _not_ guilty is the accused; legal appeals, wrongful-conviction claims and exonerations reach the aftermath, police appeals and school reopenings do not; a reopened case is the trail.

## The budget (neurons, the free allocation is 10,000 a day, resetting 00:00 UTC)

Model: `@cf/meta/llama-4-scout-17b-16e-instruct` at 24,545 neurons per million input tokens and 77,273 per million output tokens.

| Call                                    | Input tokens | Output tokens | Neurons |
| --------------------------------------- | -----------: | ------------: | ------: |
| Extraction, one episode (estimate)      |         ~355 |          ~150 |     ~21 |
| Extraction, one docuseries (6k prompt)  |       ~1,780 |          ~150 |     ~56 |
| Narration, typical Story (2–3 tellings) |       ~1,150 |          ~600 |     ~75 |
| Narration ceiling (24 tellings, capped) |       ~4,000 |   1,200 (max) |    ~205 |

- One ledger, `ai_usage` (day × purpose), records every call: narration from the response's `usage`, extraction by estimate.
- **Ceiling 9,000/day** (10% headroom for estimation error). **Extraction may use 7,000** (it runs first each cron: ~330 episode calls/day, so the ~2,300-call catalogue backfill still clears in about a week); **narration 2,000** — ~25 typical Stories a day, at least 9 if every call hit its cap. Each purpose stops at its own share _and_ the shared ceiling, and narration gates each call on its worst-case ceiling before making it.
- Steady state is far below this: a few new tellings a day means a few extraction calls and a few re-narrations.

## Considered options

- **Generate at read time and cache.** Rejected: a reader would trigger AI (cost, latency, and a model call on a page view), and the first reader of a changed Story would wait for it.
- **A recap per reader.** Rejected for the same reason, and because tiers per chapter cover every place a reader can be.
- **Let the model's spans replace the heuristic outright.** Rejected: under-claiming reach is a spoiler leak. The model may claim more than the synopsis plainly says, never less.
- **Reject the whole response on any failure.** Rejected: one leaky logline would throw away five good chapters. Structural failures still reject the whole response.

## Consequences

- Migration 0004 is additive (`story_narration`, `ai_usage`).
- Narration lags a new telling by up to one cron run (four hours), and longer if the day's share is spent; until then the previous draft (if any) applies to the tellings it knew, and the heuristic to the rest.
- `bun scripts/narrate-local.ts <case>` narrates up to three local Stories through the cron's own code with the real model (remote AI binding, `wrangler login`). Tests never call the model.
