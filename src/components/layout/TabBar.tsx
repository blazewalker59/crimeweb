/**
 * The phone's section bar. The header's section links are hidden below the
 * md breakpoint; this takes their place at the bottom of the screen, within
 * thumb reach, and clears the home indicator.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { Activity, Clapperboard, Film, LibraryBig, Scissors } from "lucide-react";
import { SECTIONS } from "./Header";

const ICONS = [Clapperboard, LibraryBig, Activity, Film, Scissors] as const;

export function TabBar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-[60] flex justify-around border-t border-line bg-ink/95 px-1.5 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-md md:hidden"
    >
      {SECTIONS.map((s, i) => {
        const Icon = ICONS[i];
        const on = s.match(path);
        return (
          <Link
            key={s.to}
            to={s.to}
            aria-current={on ? "page" : undefined}
            className={`flex min-w-14 flex-col items-center gap-1 font-label text-[9.5px] uppercase tracking-[0.12em] ${
              on ? "text-sodium" : "text-bone-3"
            }`}
          >
            <Icon className="h-[21px] w-[21px]" strokeWidth={1.6} aria-hidden />
            {s.short}
          </Link>
        );
      })}
    </nav>
  );
}
