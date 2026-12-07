import { HeadContent, Link, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { useEffect } from "react";

import appCss from "../styles.css?url";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { TabBar } from "@/components/layout/TabBar";
import { getViewer } from "@/server/stories";

// Register service worker for PWA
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
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-start justify-center px-[18px] sm:px-10">
      <div className="label label-crimson">404 · Missing reel</div>
      <h1 className="display mt-3 text-5xl sm:text-7xl">Nothing on this reel.</h1>
      <p className="narrator mt-4 text-lg">
        The page isn't here. Maybe it never was; maybe it was cut.
      </p>
      <Link to="/" className="btn btn-sodium mt-8">
        Back to Now Following
      </Link>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        title: "CrimeWeb — every case is a story",
      },
      {
        name: "description",
        content:
          "True crime, followed as a story: every telling of a case in story order, with a spoiler shield for the parts you haven't seen.",
      },
      // PWA meta tags
      {
        name: "theme-color",
        content: "#0b0a09",
      },
      {
        name: "apple-mobile-web-app-capable",
        content: "yes",
      },
      {
        name: "apple-mobile-web-app-status-bar-style",
        content: "black-translucent",
      },
      {
        name: "apple-mobile-web-app-title",
        content: "CrimeWeb",
      },
      {
        name: "mobile-web-app-capable",
        content: "yes",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/favicon.svg",
      },
      {
        rel: "manifest",
        href: "/manifest.json",
      },
      {
        rel: "apple-touch-icon",
        // iOS ignores SVG touch icons.
        href: "/apple-touch-icon.png",
      },
    ],
  }),

  // Who is reading and their shield setting, for the header. Cached briefly:
  // anything that changes it calls router.invalidate().
  loader: async () => ({ viewer: await getViewer() }),
  staleTime: 60_000,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  // Register service worker for PWA support
  useServiceWorker();
  const { viewer } = Route.useLoaderData();

  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:bg-sodium focus:px-3 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        <Header viewer={viewer} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        {viewer && <TabBar />}

        {/* Dev tools only in development */}
        {import.meta.env.DEV && (
          <TanStackDevtools
            config={{
              position: "bottom-right",
            }}
            plugins={[
              {
                name: "Tanstack Router",
                render: <TanStackRouterDevtoolsPanel />,
              },
            ]}
          />
        )}
        <Scripts />
      </body>
    </html>
  );
}
