import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { useEffect } from "react";

import appCss from "../styles.css?url";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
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
    <div className="mx-auto max-w-3xl px-4 py-20">
      <h1 className="m-0 text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-ink-2">There's nothing at this address.</p>
      <Link to="/" className="btn mt-6">
        Back to Latest
      </Link>
    </div>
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
      // Dark by default, light when the system asks (styles.css).
      { name: "theme-color", content: "#0c1016" },
      { name: "theme-color", content: "#ffffff", media: "(prefers-color-scheme: light)" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "CrimeWeb" },
      { name: "mobile-web-app-capable", content: "yes" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "manifest", href: "/manifest.json" },
      // iOS ignores SVG touch icons.
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),

  loader: async () => ({ viewer: await currentUser() }),
  staleTime: 60_000,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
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
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:bg-paper focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        {landing ? (
          <Outlet />
        ) : (
          <>
            <Header viewer={viewer} />
            <main id="main" className="flex-1">
              <Outlet />
            </main>
            <Footer />
          </>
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
