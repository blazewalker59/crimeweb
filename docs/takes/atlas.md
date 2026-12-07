# Take: The Atlas

> True crime as a map of places, and of how the media remembers them.

Mock-ups: `mockups/atlas/index.html` (static, open from disk). Screenshots: `~/hopper/research/crimeweb-takes/atlas/`.

## Premise

Every case happened somewhere, and coverage of those places is uneven. Some towns get covered again and again while others never appear. CrimeWeb already tracks coverage by case rather than by release. The Atlas puts each case at the place where it happened, so the product shows **where true crime television looks and where it doesn't**. Convergence (two or more shows covering the same case within 90 days) is the signal CrimeWeb already surfaces. Here it appears on the map as a flare at that place.

On the local seed, this framing turns up its first finding without any work. **Oklahoma carries 12× its population share of coverage, and every Oklahoma item is The First 48 in Tulsa.** Oklahoma City has none. South Carolina comes next at 5×, spread across ten cases. Fourteen states with 40 million people between them are dark: nothing in the survey covered them. That is a production footprint rather than a crime map, and the Atlas is designed to show the difference.

## Audience

The same small, invited group of true-crime followers. The Atlas adds a second motive alongside "what's on": **"what's happened near me, or in places I care about, and who covered it?"** It also serves researchers and journalists who want to see the coverage gap (which places and victims never get an hour of television).

## Core loop

1. **Survey.** Open the map. Pins are sized by how much coverage a place has had and glow by current Heat (the same formula as today: recency × distinct sources). A red ring marks a convergence.
2. **Replay.** Scrub or play the timeline. Pins light up the week a show first airs a case, cool to grey after the 90-day window, and flare when a second show arrives.
3. **Open a place.** The place file shows the place's case ledger, one cadence lane per show, its obsession index (its share of coverage ÷ its share of population), and nearby cases from other shows.
4. **Follow a trail.** Multi-place cases (scene → residence → arrest → trial) are drawn as legs with great-circle distances. Anyone on the allowlist can add a stop.
5. **Watch.** Follow a city, a state, a radius or a case. The **watch desk** lists new coverage there since your last visit (the "signals" feed).

## What's new versus CrimeWeb today

- **Place as a first-class key.** Locations are geocoded offline from `cases.location` against a bundled US city/state gazetteer. There are no paid geocoding calls, and the lookup is pure so it can be unit-tested. Pins geocoded only to a state or region are drawn dashed and never shown as more precise than they are.
- **Coverage climate.** A per-state obsession index and a list of dark states. This is a measure of the media, not of crime.
- **Time scrub.** Heat recomputed at any past date, with convergence ticks on the timeline.
- **Case trails.** `case_places` rows (place, role, note, order) entered by people, with an audit trail.
- **Watching.** Watched places and radius alerts, plus the existing (currently unused) `watchlist` for following cases, feeding the signals inbox.
- **Gazetteer list view.** The same data as an accessible table, and the fallback when the map isn't suitable: keyboard, screen reader or a slow connection.
- **Mobile "near me".** The radius is computed on the device, and the user's location is never sent.

Stack when built: an inline SVG map (us-atlas geometry in an Albers USA projection, about 250 KB baked) with no tiles or map service. It renders the same with SSR on Workers and offline. MapLibre would only be worth adding later, for street-level zoom, and street-level zoom is something the ethics below argue against.

## Naming and voice

_The Survey_ (home), _place file_, _case trail_, _flares_, _watch desk_, _signals_, _gazetteer_, _dark states_, _obsession index_. The visual style is forensic cartography: an ink-black survey table, faint contour lines, bone-coloured evidence tags, typewritten case numbers (`CW-OK-8985`), and grid references in place of street addresses. The copy is dry and observational, never lurid. It describes the coverage, not the gore.

## Data needed next

- **Precise geodata.** A licensed or public-domain US places gazetteer (Census Gazetteer Files, GeoNames). Add county as a precision level, since synopses often name counties ("Gwinnett County", "Horry County"). Extraction should output `place` and `precision`, and people review low-confidence pins in the existing review inbox. 8 of the 28 local seed cases have no location at all.
- **News coverage.** Local and national news (GDELT or RSS) as Sources, so the climate map compares television with the press and not only with population.
- **Court records.** Trial venues and dates from PACER/state dockets. These fill in trail stops and explain revivals (a verdict often brings coverage back).
- **Missing and unidentified persons (NamUs, Doe Network).** This would make the coverage gap concrete: cases in a place that no show has touched. It is the most valuable addition and the most sensitive (see below).
- **Population and crime baselines.** Census population (already used) and FBI UCR/NIBRS homicide counts per state. With those, "over-covered" can be measured against crime and not only against population.

## Ethics of mapping victims

A map makes a place feel like the whole story, and it makes harm easy to locate. Rules for the Atlas:

- **No victims' names on the map.** Labels show the place, the case number and the role of the stop. Names appear only in the case file.
- **No street addresses, homes or graves.** Precision stops at the city (county for rural cases). Trail notes reject street addresses. The street address in the mock-up's trail note is already public in widely reported coverage, but the rule stays as it is.
- **Coverage is not crime.** Every climate view says plainly that it measures television attention, not risk. That keeps a place from being labelled "dangerous" because a production crew is based there (Tulsa).
- **Missing-persons data is not entertainment.** If NamUs or Doe Network cases are added, they appear only as counts in the coverage gap, link out to the official record, and cannot be followed. Families did not ask to be put on a map.
- **"Near me" stays on the device.** No location history is stored. Users can watch a place by name instead of sharing their location.
- **Correction comes first.** A wrong pin can implicate a real neighbourhood, so pins can be reversed and audited like any other edit to the case graph (ADR-0002).
