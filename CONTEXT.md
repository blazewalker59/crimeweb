# CrimeWeb

A true crime tracker built around **cases** rather than releases. It surfaces which criminal cases are being covered right now across television and streaming, and cross-references coverage of the same case between sources.

## Language

### The case graph

**Case**:
A single criminal incident — one criminal event, regardless of how many victims or perpetrators it involved. The Menendez killings are one Case; a serial killer's eight separate attacks are eight Cases.
_Avoid_: crime, story, incident, matter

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
_Avoid_: episode, release, title, content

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
The surface that reads each recent Convergence as a relay (Lead Source, then each follower and its Lag) and tallies which Sources tend to lead.
_Avoid_: digest, trending, alerts

**Case dossier**:
A Case's own page: its people, every non-rejected Coverage link, and its Waves drawn one lane per Source.
_Avoid_: case detail, case profile, file
