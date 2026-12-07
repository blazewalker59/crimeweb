/**
 * TanStack's getRequestHeaders() may hand back a Headers instance or a plain
 * record (with possibly-array values) depending on runtime. Normalise through
 * here so the coercion quirks live in one place.
 */
export function normalizeHeaders(
  raw: Headers | Record<string, unknown> | null | undefined,
): Headers {
  const headers = new Headers();
  const entries = raw instanceof Headers ? [...raw.entries()] : Object.entries(raw ?? {});
  for (const [key, value] of entries) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const v of value) if (v != null) headers.append(key, String(v));
    } else {
      headers.set(key, String(value));
    }
  }
  return headers;
}

/**
 * Pages and server-function responses are per reader, so no cache may keep
 * them: not a shared one, and not the browser's after sign-out. Static build
 * output keeps whatever caching it was served with.
 */
export function privateNoStore(request: Request, response: Response): Response {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/assets/") || /\.[a-z0-9]+$/i.test(pathname)) return response;
  if (response.headers.has("Cache-Control")) return response;
  const out = new Response(response.body, response);
  out.headers.set("Cache-Control", "private, no-store");
  return out;
}
