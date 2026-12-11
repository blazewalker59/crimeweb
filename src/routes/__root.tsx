import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { useEffect } from "react";

import appCss from "../styles.css?url";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { NoSignal } from "@/components/common";
import { currentUser } from "@/server/auth";

// Register the service worker (static assets only; see public/sw.js).
function useServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("Service worker registration failed:", error);
      });
    }
  }, []);
}

function NotFoundComponent() {
  return (
    <NoSignal kicker="404 · Not found" title="No signal" channel="CAM 4 · 404">
      There's nothing at this address. The case may have been merged into another one, or the link
      is wrong.
    </NoSignal>
  );
}

/** A loader or render failed. The message is not shown: it may be internal. */
function ErrorComponent({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <NoSignal
      kicker="Technical difficulties"
      title="Signal lost"
      channel="CAM 4 · ERROR"
      action={
        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          Try again
        </button>
      }
    >
      Something went wrong loading this page. Try again; if it keeps happening, it is on our side.
    </NoSignal>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "CrimeWeb" },
      {
        name: "description",
        content:
          "What the true crime programs just aired, and whether each case has been covered before.",
      },
      // Broadcast is black in both colour schemes (styles.css).
      { name: "theme-color", content: "#0a0a0a" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
      { name: "apple-mobile-web-app-title", content: "CrimeWeb" },
      { name: "mobile-web-app-capable", content: "yes" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/icon-32.png" },
      { rel: "manifest", href: "/manifest.json" },
      // iOS ignores SVG touch icons.
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),

  loader: async () => ({ viewer: await currentUser() }),
  staleTime: 60_000,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  useServiceWorker();
  const { viewer } = Route.useLoaderData();
  // Signed out, "/" is the landing page, which brings its own header, main
  // and footer (components/Landing.tsx).
  const path = useRouterState({ select: (s) => s.location.pathname });
  const landing = !viewer && path === "/";

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:bg-paper focus:px-3 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        {landing ? (
          <Outlet />
        ) : (
          <div className="app crt">
            <Header viewer={viewer} />
            <main id="main">
              <Outlet />
            </main>
            <Footer />
          </div>
        )}

        {import.meta.env.DEV && (
          <TanStackDevtools
            config={{ position: "bottom-right" }}
            plugins={[{ name: "Tanstack Router", render: <TanStackRouterDevtoolsPanel /> }]}
          />
        )}
        <Scripts />
      </body>
    </html>
  );
}
