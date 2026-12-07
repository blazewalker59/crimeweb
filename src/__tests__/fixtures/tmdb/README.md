# TMDb fixtures

TMDb-shaped responses for the ingest tests. No test touches the live API.

**Provenance.** Show- and film-level fields (ids, titles, dates, genres, type,
status, networks, season and episode counts, overview text) were read off
each title's TMDb page on 2026-12-06, the same verification behind
`docs/research/curated-catalogue.verified.json`. No TMDb API key was available
when they were made, so they are hand-assembled in the API's response shape,
not raw recorded payloads. Episode-level payloads are trimmed to a few
episodes, and anything marked `"_synthetic": true` (episode ids, some episode
titles, the unreleased and overview-less discover results) is invented to
exercise one branch. If a key is available, re-record with
`curl "https://api.themoviedb.org/3/tv/<id>?api_key=$TMDB_API_KEY"`.

Genre ids: 99 Documentary, 80 Crime, 18 Drama, 9648 Mystery, 10770 TV Movie.
