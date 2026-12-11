import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";

/**
 * The origin this page was requested on, e.g. https://crimeweb.blaze.red.
 *
 * Link previews need absolute URLs (og:image, og:url), and CrimeWeb answers
 * on more than one host, so they are built from the request rather than a
 * hard-coded domain. On the server it is the incoming request's URL; in the
 * browser (client-side navigation) it is the page's own.
 */
export const requestOrigin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => window.location.origin);
