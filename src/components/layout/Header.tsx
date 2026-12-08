/**
 * Header: the name, three places to go, and who is signed in.
 *
 * Every page is auth-gated, so the links render regardless of session and a
 * signed-out visitor simply lands on /signin.
 */
import { Link, useRouterState } from "@tanstack/react-router";

export interface Viewer {
  name: string;
}

const SECTIONS = [
  { to: "/", label: "Latest", match: (p: string) => p === "/" || p.startsWith("/case/") },
  { to: "/search", label: "Search", match: (p: string) => p.startsWith("/search") },
  { to: "/fix", label: "Fix", match: (p: string) => p.startsWith("/fix") },
] as const;

export function Header({ viewer }: { viewer: Viewer | null }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <header className="pt-safe sticky top-0 z-50 border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-12 max-w-3xl items-center gap-4 px-4">
        <Link to="/" className="shrink-0 text-[17px] font-bold tracking-tight">
          CrimeWeb
        </Link>
        {viewer && (
          <nav aria-label="Sections" className="flex gap-1">
            {SECTIONS.map((s) => {
              const on = s.match(path);
              return (
                <Link
                  key={s.to}
                  to={s.to}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-md px-2.5 py-1.5 text-sm font-medium ${
                    on ? "bg-zinc-100 text-zinc-900" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {s.label}
                </Link>
              );
            })}
          </nav>
        )}
        <div className="ml-auto">
          {viewer ? (
            <Link
              to="/signin"
              aria-label={`Signed in as ${viewer.name}. Account and sign out`}
              className="grid h-8 w-8 place-items-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-700"
            >
              {viewer.name.trim().charAt(0).toUpperCase() || "·"}
            </Link>
          ) : (
            <Link to="/signin" className="btn">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
