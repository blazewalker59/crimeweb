# CrimeWeb

A true crime tracker built around **cases** rather than releases. It answers one question: what have the major true crime programs just aired, and has that case been covered before — by the same program, or another one? (ADR-0009)

## Language

### The case graph

**Case**:
A single criminal incident — one criminal event, regardless of how many victims or perpetrators it involved. The Menendez killings are one Case; a serial killer's eight separate attacks are eight Cases.
_Avoid_: crime, incident, matter, story. See ADR-0001.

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
_Avoid_: release, title, content. In the UI it is an **episode** (or a film). On the case page each one is a "telling" of the case, in plain English.

**Coverage**:
The relationship asserting that a Media Item is about a Case or a Case Series. Coverage is many-to-many: one Media Item can cover several Cases, and one Case attracts coverage from many sources over time.
_Avoid_: match, related episode, link, association

**Source**:
The programme or outlet a Media Item comes from — Dateline, Forensic Files, a docuseries such as Making a Murderer. Documentary films share one Source, Documentary films.
_Avoid_: network, provider, publisher. In the UI a Source is a **program** — except that each documentary film is its own program, though films share one Source.

**Case Scope**:
How a Source's Media Items map onto Cases: per episode (Dateline, anthologies, films), per season, or per series (a single-case docuseries, whose every episode covers one Case). See ADR-0005.
_Avoid_: granularity, mode, format

**Docuseries**:
A Source that tells one Case across many episodes — Case Scope `series` (or `season`, when each season is its own Case). Resolved once for the whole series, not episode by episode.
_Avoid_: limited series, miniseries (TMDb's labels, which also cover anthologies)

**Curated Catalogue**:
The versioned, hand-verified list of Sources and documentary films that ingest always covers, whatever discovery finds. A floor, not a ceiling.
_Avoid_: seed list, whitelist, allowlist

### Coverage, as the reader sees it

**Latest**:
The home page: every new episode from the curated, episode-scope Sources, newest first, by day. Docuseries, films and discovered shows are left out of the list but still count as coverage (ADR-0009).
_Avoid_: feed, timeline, reel

**First time covered**:
No confirmed Coverage of the Case aired on an earlier date — on any program.
_Avoid_: new case, exclusive

**Covered before**:
At least one confirmed Coverage of the Case aired on an earlier date. Shown with the programs that covered it and when.
_Avoid_: duplicate, repeat (which is something else)

**Same program**:
Earlier Coverage of the Case from the same Source — Dateline revisiting a Dateline case. Shown first and marked ↻. A docuseries' own episodes are never "same program" coverage of each other: they are one telling.
_Avoid_: same show, self-coverage

**Other program**:
Earlier Coverage from any other Source, or any other film.

**Revisit**:
On the case page, a program's second or later telling of the same Case.
_Avoid_: rerun

**Repeat**:
A Media Item flagged as a within-source duplicate of an earlier one (`duplicate_of`): the same episode listed again. It shares its original's Case.
_Avoid_: revisit (a revisit is new reporting)

**Fix**:
Where the case graph is corrected: uncertain links, duplicate Cases, and undo.
_Avoid_: admin, moderation, cutting room
