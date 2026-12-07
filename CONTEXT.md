# CrimeWeb

A true crime tracker built around **cases** rather than releases. It surfaces which criminal cases are being covered right now across television and streaming, and cross-references coverage of the same case between sources.

Readers meet each Case as a **Story** told in **Chapters** by **Tellings** (ADR-0006). The model below keeps the Case vocabulary. The UI uses the Story vocabulary, listed under _Stories_. Each Story term maps to exactly one model term, so the two never disagree about what a thing is.

## Language

### The case graph

**Case**:
A single criminal incident — one criminal event, regardless of how many victims or perpetrators it involved. The Menendez killings are one Case; a serial killer's eight separate attacks are eight Cases.
_Avoid_: crime, incident, matter. In the UI a Case is called a **Story**: the same thing, not a looser one. See ADR-0001 and ADR-0006.

**Case Series**:
A named grouping of Cases understood as one subject — the Gilgo Beach murders, the Zodiac killings. Exists so linked incidents can be surfaced as one thing without a known perpetrator to join them on.
_Avoid_: collection, cluster, group, saga

**Provisional Case**:
A Case minted from coverage that could not be resolved to any existing Case. It is a real incident with too little metadata to identify; it stops being provisional when confirmed or merged.
_Avoid_: unresolved, pending, orphan, draft

**Merge**:
Combining two Cases judged to be the same incident. The primary correction operation on the case graph, and the expected fate of duplicate Provisional Cases.
_Avoid_: dedupe, link, join

### Media and coverage

**Media Item**:
A single piece of true crime programming — one television episode, one documentary film, or one limited series. The thing a source publishes.
_Avoid_: episode, release, title, content. In the UI a Media Item is a **Telling**.

**Coverage**:
The relationship asserting that a Media Item is about a Case or a Case Series. Coverage is many-to-many: one Media Item can cover several Cases, and one Case attracts coverage from many sources over time.
_Avoid_: match, related episode, link, association

**Source**:
The programme or outlet a Media Item comes from — Dateline, Forensic Files, a docuseries such as Making a Murderer. Documentary films share one Source, Documentary films.
_Avoid_: show, network, provider, publisher

**Case Scope**:
How a Source's Media Items map onto Cases: per episode (Dateline, anthologies, films), per season, or per series (a single-case docuseries, whose every episode covers one Case). See ADR-0005.
_Avoid_: granularity, mode, format

**Docuseries**:
A Source that tells one Case across many episodes — Case Scope `series` (or `season`, when each season is its own Case). Resolved once for the whole series, not episode by episode.
_Avoid_: limited series, miniseries (TMDb's labels, which also cover anthologies)

**Curated Catalogue**:
The versioned, hand-verified list of Sources and documentary films that ingest always covers, whatever discovery finds. A floor, not a ceiling.
_Avoid_: seed list, whitelist, allowlist

### Surfacing

**Convergence**:
Two or more distinct Sources covering the same Case within the decay window — concretely, a Wave that spans two or more Sources. The signal the product exists to surface, and rare — roughly one case in twenty attracts it.
_Avoid_: overlap, cluster, cross-reference, pile-on

**Heat**:
A Case's current rank in the feed: recency of its coverage, multiplied by how many distinct Sources have converged on it. Depth within a single Source does not raise Heat.
_Avoid_: score, trending, popularity, buzz

**Wave**:
A run of one Case's confirmed Coverage with no gap longer than the decay window. A longer gap ends the Wave; the next Coverage starts a new one. See ADR-0004.
_Avoid_: burst, spike, cycle, season

**Lead Source**:
The Source that covered a Case first within a Wave. Sources airing on the same day all lead.
_Avoid_: first mover, originator, breaker

**Lag**:
How many days after a Wave's first Coverage another Source first covered the Case. Zero for the Lead Source.
_Avoid_: delay, gap, latency

**Revival**:
A Wave that follows an earlier Wave of the same Case — the Case went quiet for longer than the decay window and was covered again.
_Avoid_: resurgence, comeback, renewed interest

**Convergence briefing**:
The surface that reads each recent Convergence as a relay (Lead Source, then each follower and its Lag) and tallies which Sources tend to lead. Presented as **Broke Wide**.
_Avoid_: digest, trending, alerts

**Case dossier**:
Superseded by the **Story** page (ADR-0006). Its coverage lanes live on at the foot of that page as **the case file**.

### Stories (the reader's vocabulary, ADR-0006)

**Story**:
A Case as the reader meets it: told in Chapters, by Tellings, in a watch order. It has the same identity as its Case. Two tellings of one incident are one Story.
_Avoid_: case (in the UI), saga, arc, thread

**Telling**:
A Media Item, seen as one programme's telling of part of a Story. It opens on one Chapter and reaches another. Each episode of a Docuseries is a Telling; the Docuseries keeps them in episode order and is still one programme. A documentary film is a single Telling.
_Avoid_: episode, coverage, version

**Chapter**:
One phase of a Story, always in this order: the crime, the trail, the accused, the trial, the verdict, and after. A Telling covers every Chapter from the one it opens on to the one it reaches. Chapters are classified from title and synopsis (`src/lib/chapters.ts`).
_Avoid_: act, part, stage, episode

**Untold chapter**:
A Chapter no confirmed Telling covers. It is shown in place rather than skipped, because the gap is part of the Story. An untold verdict means no programme has told the ending.
_Avoid_: missing, gap, unknown

**Watch order**:
A Story's Tellings sorted by the Chapter each reaches, then the one it opens on, then air date. It is the reader's **path** through the Story, as opposed to air order.
_Avoid_: playlist, queue, sequence

**Alternate angle**:
A Telling that covers only Chapters the path already covers. It is shown in place but not numbered, so the reader is never told to watch a Chapter twice.
_Avoid_: duplicate, alternative, redundant

**Following**:
A reader's private subscription to a Story (the `watchlist` table). It records when they last looked, which is how a **new chapter** is detected, and can hold a per-story shield setting.
_Avoid_: watchlist (in the UI), subscribe, bookmark

**Place**:
The furthest Chapter reached by any Telling the reader has marked watched. It is never earlier than Chapter I.
_Avoid_: progress, position, bookmark

**Passed over**:
A Chapter inside a Telling's span that it does not tell — today only the trial, when a guilty plea means there was no trial. Shown as passed over, not untold, except while sealed.
_Avoid_: skipped (in the UI), missing

**Narration**:
A Story's chapter titles, loglines and recap tiers, drafted by AI once per telling set and checked by the classifier, with an editor's changes laid over them (ADR-0007).
_Avoid_: summary, description, blurb

**Recap tier**:
The "Previously on…" for a reader whose Place is a given Chapter. One per Chapter, so no recap is ever written for one reader.
_Avoid_: personal recap, catch-up

**Spoiler shield**:
Seals anything past the reader's Place: Chapter names, outcome terms, and the names of perpetrators and suspects the Story's title doesn't already contain. It is applied on the server, so sealed words never reach the page.
_Avoid_: spoiler filter, blur, hide

**Broke wide**:
The reader's word for Convergence: the night a second programme picked a Story up.
_Avoid_: viral, trending, blew up

**Now Following**:
The home shelf. It holds the Story you're in the middle of, new chapters, everything you follow, and discovery rows: broke wide, told once so far, and still waiting for an ending.

**The Reel**:
Every Telling as it aired, newest first. Formerly the coverage timeline.

**The Cutting Room**:
Review, Merge and Narration, where the case graph and its telling are corrected. Editing the case graph is editing the story.

**Alert**:
A notice that something happened to a Story — a new story, a new chapter aired, broke wide, an ending arrived — detected from an ingest diff and sent by Web Push to a reader's device or by Hark to the owner. It never says what happened in the Story (ADR-0008).
_Avoid_: notification (for the event), ping, update

**Digest**:
One Alert standing for several, sent instead of one per Story when they arrive together or during a backfill.
_Avoid_: batch, summary
