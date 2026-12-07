# The curated catalogue (v2): how each TMDb id was verified

Companion to `src/server/ingest/catalogue.ts` and ADR-0005. Records how the v2
additions were chosen and how each TMDb id was checked, so the next person
adding a Source can repeat it.

- **Date:** 2026-12-06
- **Evidence:** `docs/research/curated-catalogue.verified.json`, one record per
  title, covering title, first-air year, TMDb type and status, networks, genres,
  per-season episode counts and the opening of the overview. The unit suite
  (`catalogue.test.ts`) fails if a catalogue entry has no matching record.

## Method

No TMDb API key was available where this was done, so the API could not be
called. TMDb's website sits behind a bot challenge that blocks plain HTTP
fetches. Verification therefore went in two steps:

1. **Candidate ids** from Wikidata (TMDb TV id P4983, TMDb movie id P4947,
   via the public SPARQL endpoint) and from TMDb's own search pages.
2. **Confirmation on TMDb itself.** Each candidate's
   `themoviedb.org/{tv|movie}/{id}` page and its `/seasons` page were loaded in
   a real browser, and the fields above were read off the page. An id was
   accepted only when the TMDb page matched the intended title and year and
   the genre list included Documentary.

Step 2 is not optional, as the Wikidata results showed:

- Wikidata labels `tv/99751` "Forensic Files". TMDb says it is **Forensic
  Files II** (2020). The original is `tv/11105`, which Wikidata labels
  "Medical Detectives", the show's original title. Both are in the catalogue,
  each under its TMDb title.
- TMDb search for _The Staircase_ ranks the 2022 HBO **drama** (`tv/122196`)
  above the 2004 documentary (`tv/21421`), as the discovery research already
  found. The drama is now a guardrail fixture.

With a key, the same check is one request per id:
`curl "https://api.themoviedb.org/3/tv/<id>?api_key=$TMDB_API_KEY"`. Running
`bun run ingest:dry-run --live` does this for the whole catalogue and reports
drift against the recorded counts.

## What went in, and why

**Franchise spin-offs** (_Dateline: Secrets Uncovered_, _Dateline:
Unforgettable_, _Snapped: Killer Couples_, _48 Hours: NCIS_). These re-report
cases the flagships cover, so they are the densest source of second Tellings
for existing Stories.

**Episodic staples** (_Forensic Files_ and _II_, _American Justice_, _Cold Case
Files_, _City Confidential_, _The FBI Files_, _American Greed_, _Cold
Justice_, _Homicide Hunter_, _Murder Comes To Town_, _Disappeared_, _People
Magazine Investigates_, _Very Scary People_, _Accused_, _Evil Lives Here_,
_American Monster_, _Killer Women_). One case per episode. Ended or mid-sized
shows take their whole back catalogue. The long-running Investigation
Discovery shows (_Evil Lives Here_, _American Monster_, _Dateline: Secrets
Uncovered_, _Snapped: Killer Couples_) keep the v1 730-day window, which
bounds the first drain.

**Streaming anthologies** (_Unsolved Mysteries_ 2020, _The Confession Tapes_,
_Worst Roommate Ever_, _Death in the Dorms_) are `episode` scope. _Wild
Crime_ is `season` scope, because each season follows one case.

**Single-case docuseries** (38, `series` scope) were chosen for prominence and
for overlap with Cases the network shows already cover: _Low Country_ and
_Murdaugh Murders_ (the Murdaugh Case), _Cold Case: Who Killed JonBenét
Ramsey_, _American Murder: Gabby Petito_, _Sins of Our Mother_ (Vallow
Daybell) and _A Body in the Snow_ (Karen Read). Each of those Cases is
already in the local seed graph.

**Documentary films** (17), including three Menendez documentaries for the
seed graph's flagship cross-source Case.

## Left out on purpose

| Title                                                 | Why                                                                                                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| _Unsolved Mysteries_ (1988, `tv/126`)                 | ~800 episodes of 4–5 segments each, mixing paranormal cases; no Documentary genre. Many Cases per episode defeats `episode` scope. |
| _Deadly Women_, _The New Detectives_                  | Two or three unrelated cases per episode; extraction would keep one.                                                               |
| _On the Case with Paula Zahn_, _I (Almost) Got Away…_ | Large (300 / 93 episodes), last aired 2020 / 2016. Deferred to bound the first drain; candidates for v3.                           |
| _Monsters_, _DAHMER_, _The Staircase_ (2022)          | Scripted dramatisations. Guardrail fixtures instead.                                                                               |
| _Canton Confidential_ (`tv/293779`)                   | No network on TMDb, typed Scripted. Too thin to trust.                                                                             |
| _The Gabby Petito Story_, _Menendez: Blood Brothers_  | Lifetime TV-movie dramatisations. Guardrail fixtures.                                                                              |

## Observations worth keeping

- **TMDb `type` is unreliable for scope.** _Death in the Dorms_ is typed
  Miniseries but is an anthology. _Making a Murderer_, _The Jinx_ and _The
  Vow_ are typed Documentary but each follows one case. _American Justice_,
  _The FBI Files_, _Killer Women_ and _Unsolved Mysteries_ (2020) are typed
  Scripted. ADR-0005 explains how scope is decided instead.
- **Genre is the most reliable true-crime signal**, but it is not sufficient.
  _Mayday_ (air-crash reconstructions) carries Documentary + Drama + Crime
  and is denylisted. _Unknown Number_ is a crime documentary whose overview
  uses no crime words, so discovery's text screen would miss it, and it is
  curated instead.
- **Season 0 ("Specials") is real data on TMDb.** _The Staircase_ has 10 and
  _Forensic Files_ 7, mostly recaps and follow-ups. Refresh skips season 0.
