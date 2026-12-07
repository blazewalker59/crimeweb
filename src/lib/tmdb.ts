/**
 * TMDb image URLs. All other TMDb access is server-side ingest
 * (src/server/ingest/tmdb.ts); the client only ever needs a still.
 */
const IMAGE_BASE = "https://image.tmdb.org/t/p";

export type StillSize = "w92" | "w185" | "w300" | "original";

export function stillUrl(path: string | null, size: StillSize = "w300"): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}
