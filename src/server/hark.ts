import { redactUrl } from "@/lib/alerts";

/**
 * The owner's Hark channel (ADR-0008): one POST to a secret webhook URL.
 * https://hark.fyi/docs — body is required; title, summary, project, url and
 * imageUrl are optional; an Idempotency-Key makes a retry a no-op.
 *
 * The URL's path IS the credential, so it never appears in a log line, an
 * error or a thrown message: everything that leaves here goes through
 * `redactUrl`.
 */

export interface HarkMessage {
  body: string;
  title?: string;
  summary?: string;
  url?: string;
  imageUrl?: string | null;
  project?: string;
}

export type HarkResult =
  | { ok: true; status: number }
  /** `retry`: try again on a later run (rate limit, outage); else give up. */
  | { ok: false; retry: boolean; status: number; error: string };

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export const HARK_PROJECT = "CrimeWeb";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function isHarkUrl(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.pathname.length > 1;
  } catch {
    return false;
  }
}

export async function sendHark(
  webhookUrl: string,
  msg: HarkMessage,
  idempotencyKey: string,
  fetcher: Fetcher = fetch,
): Promise<HarkResult> {
  const payload: Record<string, string> = {
    body: clip(msg.body.trim(), 8000),
    project: msg.project ?? HARK_PROJECT,
  };
  if (msg.title) payload.title = clip(msg.title, 80);
  if (msg.summary) payload.summary = clip(msg.summary, 500);
  if (msg.url) payload.url = msg.url;
  // Hark only takes public HTTPS images.
  if (msg.imageUrl?.startsWith("https://")) payload.imageUrl = msg.imageUrl;

  let res: Response;
  try {
    res = await fetcher(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey.slice(0, 200),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return {
      ok: false,
      retry: true,
      status: 0,
      error: redactUrl(err instanceof Error ? err.message : String(err)),
    };
  }
  if (res.status === 200 || res.status === 202) return { ok: true, status: res.status };
  const text = redactUrl((await res.text().catch(() => "")).slice(0, 300));
  switch (res.status) {
    case 404:
      return { ok: false, retry: false, status: 404, error: "unknown webhook (token rotated?)" };
    case 429:
      return { ok: false, retry: true, status: 429, error: "rate limited" };
    case 400:
    case 409:
      return { ok: false, retry: false, status: res.status, error: text || "rejected" };
    default:
      return { ok: false, retry: true, status: res.status, error: text || "server error" };
  }
}
