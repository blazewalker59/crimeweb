/**
 * Header: the landing page's bar, signed in. The wordmark, three places to
 * go, the ON AIR light, and who is signed in.
 *
 * Every page is auth-gated, so the links render regardless of session and a
 * signed-out visitor simply lands on /signin.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { Brand, RecDot, useOnAir } from "@/components/broadcast";

export interface Viewer {
  name: string;
}

const SECTIONS = [
  { to: "/", label: "Latest", match: (p: string) => p === "/" || p.startsWith("/case/") },
  { to: "/search", label: "Search", match: (p: string) => p.startsWith("/search") },
  { to: "/fix", label: "Fix", match: (p: string) => p.startsWith("/fix") },
] as const;

/**
 * The studio light. Lit when Latest has seen an episode that aired today
 * (US Eastern); see useOnAir. A link to Latest, so it is never a dead end.
 */
function OnAirLight({ count }: { count: number | null }) {
  const live = count !== null && count > 0;
  const label = live
    ? `On air: ${count} ${count === 1 ? "episode" : "episodes"} aired tonight. Go to Latest`
    : count === 0
      ? "Nothing has aired tonight yet. Go to Latest"
      : "Latest";
  return (
    <Link
      to="/"
      className={`onair-light ${live ? "is-live" : ""}`}
      aria-label={label}
      title={
        live ? `${count} aired tonight` : count === 0 ? "Nothing aired tonight yet" : undefined
      }
    >
      <RecDot /> On air
    </Link>
  );
}

export function Header({ viewer }: { viewer: Viewer | null }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onAir = useOnAir();
  const live = onAir !== null && onAir > 0;
  return (
    <header className="bar">
      <div className="wrap bar-in">
        <Link to="/" aria-label="CrimeWeb, Latest">
          <Brand />
        </Link>
        {viewer && (
          <nav aria-label="Sections" className="nav">
            {SECTIONS.map((s) => (
              <Link key={s.to} to={s.to} aria-current={s.match(path) ? "page" : undefined}>
                {s.label}
                {/* Small screens have no room for the light: the dot rides on Latest. */}
                {s.to === "/" && live && (
                  <span className="sm:hidden">
                    <RecDot />
                    <span className="sr-only"> (aired tonight)</span>
                  </span>
                )}
              </Link>
            ))}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-3">
          {viewer && <OnAirLight count={onAir} />}
          {viewer ? (
            <Link
              to="/signin"
              aria-label={`Signed in as ${viewer.name}. Account and sign out`}
              className="avatar"
            >
              {viewer.name.trim().charAt(0).toUpperCase() || "·"}
            </Link>
          ) : (
            path !== "/signin" && (
              <Link to="/signin" className="btn btn-primary btn-sm">
                Sign in
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  );
}
