# Every case is a story: chapters, tellings and the spoiler shield

> **Status: superseded by [ADR-0009](0009-back-to-basics.md).** Stories, chapters, following and the spoiler shield were removed. Kept as history.

CrimeWeb answered "which cases is true crime TV covering, and where else?" well, and stopped there: a reader who got hooked on one episode still had to work out what else to watch, and in what order, and every synopsis on the way could give the ending away. True crime coverage is a serial with no showrunner. A case happens, goes cold, breaks open, goes to trial and ends, and each programme covers whichever stretch it likes, whenever it likes. The newest episode often tells the oldest part.

We present each Case as a **Story** made of **Chapters**, and each Media Item as a **Telling** that covers some of those chapters. A reader **follows** a Story, marks tellings watched, and gets a **watch order** sorted by what each telling covers rather than when it aired. A **spoiler shield** seals anything past the reader's place in the Story. The product keeps the name **CrimeWeb**. The direction (premise, noir look, narrator voice, section names) comes from the approved "Cold Open" mock-ups on `take/story-arcs`.

## Naming

| In the UI        | In the code and schema      | Notes                                                    |
| ---------------- | --------------------------- | -------------------------------------------------------- |
| Story            | Case (`cases`, `caseId`)    | Still one criminal incident (ADR-0001)                   |
| Telling          | Media Item (`media_items`)  |                                                          |
| Chapter          | phase (`Phase` in chapters) | crime → trail → accused → trial → verdict → after        |
| Broke wide       | Convergence                 | ADR-0004's model, unchanged                              |
| Now Following    | the shelf (`/`)             | Replaces the timeline as home                            |
| The Reel         | the timeline (`/reel`)      | The chronological feed                                   |
| The Cutting Room | Review + Merge              | `/review`, `/merge`; `/cutting-room` redirects to review |
| Following        | `watchlist`                 | The previously unused table                              |

**Code identifiers stay as they are.** Renaming `cases`/`caseId` across the schema, the ingest pipeline and the merge machinery would be a large, risky diff that buys nothing a reader sees. Another branch is changing ingest at the same time, too. The rename is a presentation layer. URLs move to `/stories/$caseId`, and `/cases`, `/cases/$caseId` and `/briefing` redirect so shared links keep working.

**A Story is a presentation of a Case, not a new identity.** ADR-0001 rejected "the story as media tells it" as the unit, because two programmes framing one crime differently would split it. That still holds. Two tellings of one incident are one Story, and a Story never exists without its Case.

## Decisions

- **Chapters come from a deterministic classifier, not AI.** Keyword evidence over title and synopsis gives each telling the phase it opens on and the phase it reaches (`src/lib/chapters.ts`). It claims less rather than more. A question is not a chapter ("will he finally face justice?" does not reach the verdict). Background clauses ("the murder case that captivated…") do not count as telling the crime. A telling covers every phase between its opens and its reaches. The heuristic is tested against the real seed synopses. Workers AI chapter titles and recaps remain a later phase. The seam for them is `ChapterView.title`/`narration`, which are already `Redacted` values the page renders without knowing their source.
- **Watch order sorts by reach, then opens, then air date.** A telling whose chapters the path already covers becomes an **alternate angle**: it is shown, but unnumbered, so nobody is told to watch the same chapter twice. Watched tellings always stay on the path. Broke Wide's "pick your telling" explains the same choice in a sentence.
- **The reader's place** is the furthest phase their watched tellings reach, and never earlier than Chapter I.
- **The shield redacts on the server.** With the shield up, a sealed segment reaches the client as a length, not words. Screen readers, view-source and copy-paste therefore cannot leak it, and the bar is announced as "sealed by the spoiler shield". It seals three things: chapter names past the reader's place; outcome terms ("guilty plea", "convicted", "acquitted"…) in tellings that reach past it; and the names of perpetrators and suspects that the Story title does not already contain. A sealed chapter ships no narration at all, because even a redacted sentence about a trial says there was one. Stills of sealed tellings are withheld. With the shield down, the same segments are marked, so the reader can see what it would have hidden.
- **Shield precedence:** a one-visit `?shield=` override, then the per-story setting saved on the follow, then the user's own setting, which defaults to on. A Story you don't follow has nowhere to keep a setting, so its toggle lasts for the visit. _Since migration 0005 the per-story setting lives in `user_story_settings`, followed or not, and outlives an unfollow._
- **What the shield covers:** Story pages, the shelf, Broke Wide and The Reel. Search and the Cutting Room are uncut on purpose. Search needs to match the words, and editors need the evidence verbatim.
- **Docuseries and films (ADR-0005).** Every episode of a `series`/`season`-scope Source is its own Telling, but the episodes stay in episode order: each is classified, then smoothed so a later episode never opens earlier or reaches less far than the one before it. A binge drop shares one air date, so season and episode numbers break the tie. Docuseries episodes are always on the path, never alternate angles, because a docuseries is watched through, not dipped into. A TV episode that covers only ground the docuseries covers becomes the alternate instead. A film is one Telling whose span comes from its synopsis. Readers see it as "Film", not as the `Documentary films` bucket. "Told once, so far" means one programme, however many episodes it has.
- **Accused names unseal once the reader reaches the accused.** After the reader has watched a telling that reaches Chapter III, the accused's identity is no longer a spoiler, and later tellings may name them. Outcomes stay sealed.
- **Broke Wide never opens empty.** With no period chosen, it shows the default 90 days. If nothing broke wide in that window, it shows the narrowest wider window that has something, and says which one (`effectivePeriod`). An explicitly chosen period is always honoured, even when it is empty.
- **"New chapter"** means a telling released after the follower last opened the Story (`watchlist.last_seen_at`). Opening the page clears it.
- **Recaps are deterministic for now.** "Previously on…" quotes the first sentences of the synopses the reader has watched, and nothing else. _Superseded in part by ADR-0007: an AI recap tier for the reader's place leads, and the synopsis lines remain beneath it._

## Considered options

- **Rename the product to "Cold Open".** Rejected by the user: the name stays CrimeWeb.
- **Rename identifiers (`cases` → `stories`).** Rejected for the reasons above. A later, purely mechanical rename is still possible.
- **Client-side redaction (CSS over the real text),** as the mock-ups do. Rejected because the words would still be in the DOM, readable by assistive technology, copy-paste and view-source.
- **AI-written chapters now.** Deferred: readers must never trigger AI, so this needs a cached, editable `story_narration` table written once per (case, latest telling). It is Phase 2.

## Consequences

- **Migration 0003 (`0003_following`) is additive and must be applied before deploy** (CI's `migrate` job does this): a `user_settings` table, plus nullable `last_seen_at` and `spoiler_shield` columns on `watchlist`.
- Every Story is classified at read time, the same way ADR-0004 derives Waves. The shelf classifies all of them per request. That is ~30 today; revisit together with the briefing's full-history load.
- The classifier is the weakest link. Two-line synopses only roughly mark where a telling stops, and a plea that skips trial still counts as covering the trial chapter. Transcripts or court records would fix this; see `docs/takes/story-arcs.md` on `take/story-arcs`.
- Out of scope here, with seams left clean: notifications (the "tell me when" toggles are not built), streaming availability ("where to watch" says it needs data), AI narration, and AI-assisted episode boundaries for docuseries.
