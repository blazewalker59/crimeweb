/** The Convergence briefing is presented as Broke Wide (ADR-0005). */
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { Period } from "@/lib/convergence";
import { isPeriod } from "@/lib/convergence";

export const Route = createFileRoute("/briefing")({
  validateSearch: (s: Record<string, unknown>): { period?: Period } =>
    isPeriod(s.period) ? { period: s.period } : {},
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/broke-wide", search, replace: true });
  },
});
