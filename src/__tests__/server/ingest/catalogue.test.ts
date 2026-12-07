import { describe, expect, it } from "vitest";
import verified from "../../../../docs/research/curated-catalogue.verified.json";
import {
  CATALOGUE_VERSION,
  CURATED_FILMS,
  CURATED_SHOWS,
  FILMS_SOURCE,
} from "@/server/ingest/catalogue";
import { DISCOVERY_DENYLIST } from "@/server/ingest/classify";

/**
 * The curated catalogue is hand-maintained data, so it gets the checks a
 * reviewer would otherwise have to do by eye: no duplicate ids, and every
 * entry backed by a recorded verification of its TMDb id.
 */

const V1 = new Set([78, 2035, 3719, 10184, 5146]);

describe("curated catalogue", () => {
  it("has no duplicate TMDb ids", () => {
    const tv = CURATED_SHOWS.map((s) => s.tmdbId);
    const films = CURATED_FILMS.map((f) => f.tmdbId);
    expect(new Set(tv).size).toBe(tv.length);
    expect(new Set(films).size).toBe(films.length);
  });

  it("keeps the v1 floor intact", () => {
    for (const id of V1) {
      const s = CURATED_SHOWS.find((e) => e.tmdbId === id);
      expect(s?.caseScope).toBe("episode");
      expect(s?.since).toBe(1);
    }
  });

  // An unverified id is how a catalogue silently ingests the wrong show:
  // TMDb search ranks the 2022 Staircase drama above the 2004 documentary,
  // and Wikidata labels tv/99751 "Forensic Files" when it is Forensic Files II.
  it("every v2 show matches its recorded TMDb verification (id, title, year)", () => {
    for (const s of CURATED_SHOWS.filter((e) => !V1.has(e.tmdbId))) {
      const v = verified.tv.find((e) => e.tmdbId === s.tmdbId);
      expect(v, `tv/${s.tmdbId} ${s.name} has no verification record`).toBeDefined();
      expect(v?.title).toBe(s.name);
      expect(v?.firstAired).toBe(s.firstAired);
      expect(s.since).toBeLessThanOrEqual(CATALOGUE_VERSION);
    }
    expect(verified.tv).toHaveLength(CURATED_SHOWS.length - V1.size);
  });

  it("every film matches its recorded TMDb verification", () => {
    for (const f of CURATED_FILMS) {
      const v = verified.movies.find((e) => e.tmdbId === f.tmdbId);
      expect(v, `movie/${f.tmdbId} ${f.title} has no verification record`).toBeDefined();
      expect(v?.title).toBe(f.title);
      expect(v?.year).toBe(f.year);
    }
    expect(verified.movies).toHaveLength(CURATED_FILMS.length);
  });

  it("only curates documentaries (by TMDb genre), never a dramatisation", () => {
    for (const v of verified.movies) expect(v.genres).toContain("Documentary");
    for (const v of verified.tv) expect(v.genres).toContain("Documentary");
  });

  it("single-case scopes are only used for docuseries TMDb reports as short", () => {
    for (const s of CURATED_SHOWS.filter((e) => e.caseScope === "series")) {
      const v = verified.tv.find((e) => e.tmdbId === s.tmdbId)!;
      const episodes = v.seasons.reduce((n, x) => n + x.episodes, 0);
      // The longest single-case docuseries is Making a Murderer at 20.
      expect(episodes, s.name).toBeLessThanOrEqual(20);
      expect(s.backfill).toBe("all");
    }
  });

  it("nothing curated is also denylisted, and the films bucket id cannot collide", () => {
    for (const s of CURATED_SHOWS) expect(DISCOVERY_DENYLIST.has(`tv/${s.tmdbId}`)).toBe(false);
    for (const f of CURATED_FILMS) expect(DISCOVERY_DENYLIST.has(`movie/${f.tmdbId}`)).toBe(false);
    expect(FILMS_SOURCE.tmdbId).toBeLessThan(0);
  });
});
