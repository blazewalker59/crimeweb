/**
 * The on-air dot: this episode aired today (US Eastern, like every air date
 * here; see airToday in src/lib/dates.ts). Renders nothing otherwise.
 */
export function OnAir({ releasedAt, today }: { releasedAt: string; today: string }) {
  if (releasedAt !== today) return null;
  return (
    <span className="onair" title="Aired today">
      <span className="sr-only">Aired today</span>
    </span>
  );
}
