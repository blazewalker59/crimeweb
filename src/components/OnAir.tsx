/**
 * The live dot: this episode aired today (US Eastern, like every air date
 * here; see airToday in src/lib/dates.ts), said on air as "tonight". Renders
 * nothing otherwise.
 */
export function OnAir({ releasedAt, today }: { releasedAt: string; today: string }) {
  if (releasedAt !== today) return null;
  return (
    <span className="aired-tonight onair" title="Aired today, US Eastern">
      <span className="live-dot" aria-hidden />
      Aired tonight
    </span>
  );
}
