/**
 * Header — the brand, the five sections, search, and the reader's spoiler
 * shield. On phones the sections move to a bottom tab bar (TabBar.tsx).
 *
 * Every section is auth-gated, so the links render regardless of session and
 * a signed-out visitor simply lands on /signin.
 */
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { Search } from "lucide-react";
import { setShieldDefaultFn } from "@/server/stories";

export interface Viewer {
  name: string;
  email: string;
  shieldDefault: boolean;
}

export const SECTIONS = [
  { to: "/", label: "Now Following", short: "Following", match: (p: string) => p === "/" },
  {
    to: "/stories",
    label: "Stories",
    short: "Stories",
    match: (p: string) => p.startsWith("/stories"),
  },
  {
    to: "/broke-wide",
    label: "Broke Wide",
    short: "Broke Wide",
    match: (p: string) => p.startsWith("/broke-wide"),
  },
  { to: "/reel", label: "The Reel", short: "Reel", match: (p: string) => p.startsWith("/reel") },
  {
    to: "/review",
    label: "Cutting Room",
    short: "Cutting",
    match: (p: string) =>
      p.startsWith("/review") || p.startsWith("/merge") || p.startsWith("/narration"),
  },
] as const;

/** The reader's default shield, toggled from anywhere. */
export function ShieldPill({ viewer, compact = false }: { viewer: Viewer; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const on = viewer.shieldDefault;
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={on}
      title={
        on
          ? "Spoiler shield is on: anything past your place in a story is sealed. Click to turn it off everywhere."
          : "Spoiler shield is off everywhere. Click to turn it on."
      }
      onClick={async () => {
        setBusy(true);
        try {
          await setShieldDefaultFn({ data: !on });
          await router.invalidate();
        } finally {
          setBusy(false);
        }
      }}
      className={`pill ${on ? "pill-sodium" : "pill-crimson"} cursor-pointer disabled:opacity-60`}
    >
      <span aria-hidden>{on ? "◐" : "○"}</span>
      <span className={compact ? "sr-only" : ""}>Spoiler shield {on ? "on" : "off"}</span>
    </button>
  );
}

export function Header({ viewer }: { viewer: Viewer | null }) {
  const path = useRouterState({ select: (s) => s.location.pathname });

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-[linear-gradient(180deg,rgb(11_10_9/0.97),rgb(11_10_9/0.86))] pt-safe backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-6 px-[18px] sm:h-16 sm:px-10 lg:gap-10">
        <Link to="/" className="flex shrink-0 items-baseline gap-2.5" aria-label="CrimeWeb home">
          <span className="font-display text-[22px] tracking-[0.02em] sm:text-[26px]">
            Crime<i className="not-italic text-sodium">Web</i>
          </span>
          <small className="label hidden !text-[9px] !tracking-[0.3em] xl:inline">
            Every case is a story
          </small>
        </Link>

        <nav aria-label="Sections" className="hidden flex-1 gap-6 md:flex lg:gap-7">
          {SECTIONS.map((s) => {
            const on = s.match(path);
            return (
              <Link
                key={s.to}
                to={s.to}
                aria-current={on ? "page" : undefined}
                className={`label border-b-2 py-[21px] !text-[12px] !tracking-[0.16em] transition-colors ${
                  on ? "border-sodium !text-bone" : "border-transparent hover:!text-bone"
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3 sm:gap-4">
          <Link
            to="/search"
            search={{ q: "" }}
            aria-label="Search"
            className="grid h-10 w-10 place-items-center text-bone-2 hover:text-bone"
          >
            <Search className="h-[18px] w-[18px]" aria-hidden />
          </Link>
          {viewer ? (
            <>
              <span className="hidden sm:inline">
                <ShieldPill viewer={viewer} />
              </span>
              <span className="sm:hidden">
                <ShieldPill viewer={viewer} compact />
              </span>
              <Link
                to="/settings"
                aria-label={`Settings and alerts: ${viewer.name}`}
                className="grid h-8 w-8 place-items-center rounded-full border border-line-2 bg-[linear-gradient(135deg,#3a3129,#1b1815)] font-display text-sm"
              >
                {viewer.name.trim().charAt(0).toUpperCase() || "·"}
              </Link>
            </>
          ) : (
            <Link to="/signin" className="btn btn-sm">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
