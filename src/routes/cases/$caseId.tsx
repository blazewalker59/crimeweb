/**
 * The case dossier (ADR-0004).
 *
 * Until this page a Case had no address: the timeline, Cases list and search
 * all named Cases but none linked anywhere. The dossier is the Case's own
 * history — when the crime happened, every Source that covered it, and how
 * that coverage clustered into Waves, converged, went quiet and came back.
 */
import { Link, createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ArrowLeft, Film, RotateCcw, Tv } from "lucide-react";
import type { Wave } from "@/lib/convergence";
import type { DossierCoverage } from "@/server/coverage-points";
import { Loading } from "@/components/common";
import { CoverageStrip } from "@/components/convergence/CoverageStrip";
import { Relay, fmtDay } from "@/components/convergence/Relay";
import { humanDays } from "@/lib/convergence";
import { stillUrl } from "@/lib/tmdb";
import { currentUser } from "@/server/auth";
import { getCaseDossier } from "@/server/cases";

export const Route = createFileRoute("/cases/$caseId")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async ({ params }) => {
    const result = await getCaseDossier({ data: params.caseId });
    // A merged-away Case forwards to its survivor, so old links keep working.
    if (result.kind === "moved") {
      throw redirect({ to: "/cases/$caseId", params: { caseId: result.caseId }, replace: true });
    }
    if (result.kind === "missing") throw notFound();
    return result;
  },
  pendingComponent: () => <Loading message="Opening the dossier..." />,
  component: Dossier,
});

function CoverageRow({ c }: { c: DossierCoverage }) {
  const url = stillUrl(c.stillPath, "w185");
  const Icon = c.kind === "film" ? Film : Tv;
  return (
    <li className="flex gap-3 py-3">
      {url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="h-14 w-24 shrink-0 rounded-md object-cover ring-1 ring-white/5"
        />
      ) : (
        <div
          className="flex h-14 w-24 shrink-0 items-center justify-center rounded-md bg-crime-elevated ring-1 ring-white/5"
          aria-hidden
        >
          <span className="px-1 text-center text-[9px] font-semibold uppercase leading-tight tracking-wide text-chalk-dim">
            {c.sourceName}
          </span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2 text-xs">
          <span className="tabular-nums text-chalk-dim">
            {c.releasedAt ? fmtDay(c.releasedAt) : "undated"}
          </span>
          <span className="flex items-center gap-1 font-semibold text-chalk">
            <Icon className="h-3 w-3" aria-hidden />
            {c.sourceName}
          </span>
          {c.status === "proposed" && (
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-chalk-dim">
              Unconfirmed
              {c.confidence !== null && ` · ${Math.round(c.confidence * 100)}%`}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-chalk">{c.title}</p>
        {c.overview && <p className="mt-0.5 line-clamp-2 text-sm text-chalk-muted">{c.overview}</p>}
      </div>
    </li>
  );
}

function WaveHeading({ wave, index }: { wave: Wave; index: number }) {
  const converged = wave.convergedAt !== null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wide">
      <span className="text-chalk-muted">Wave {index + 1}</span>
      <span className="tabular-nums text-chalk-dim">
        {wave.start === wave.end
          ? fmtDay(wave.start)
          : `${fmtDay(wave.start)} – ${fmtDay(wave.end)}`}
      </span>
      {converged ? (
        <span className="rounded bg-blood/15 px-1.5 py-0.5 text-blood-glow">
          Converged {fmtDay(wave.convergedAt ?? wave.start)}
        </span>
      ) : (
        <span className="rounded bg-white/5 px-1.5 py-0.5 text-chalk-dim">Single source</span>
      )}
      {wave.revivalAfterDays !== null && (
        <span className="flex items-center gap-1 rounded bg-tape/15 px-1.5 py-0.5 text-tape">
          <RotateCcw className="h-3 w-3" aria-hidden />
          Revival · quiet {humanDays(wave.revivalAfterDays)}
        </span>
      )}
    </div>
  );
}

function Dossier() {
  const { dossier, waves } = Route.useLoaderData();
  const { case: c, people, coverage } = dossier;

  const byMedia = new Map(coverage.map((cv) => [cv.mediaId, cv]));
  const inWaves = new Set(waves.flatMap((w) => w.points.map((p) => p.mediaId)));
  const outside = coverage.filter((cv) => !inWaves.has(cv.mediaId));
  const sourceCount = new Set(coverage.map((cv) => cv.sourceId)).size;
  const convergedWaves = waves.filter((w) => w.convergedAt !== null).length;

  const firstCovered = waves[0]?.start ?? null;
  const yearsToCoverage =
    c.occurredYear && firstCovered ? Number(firstCovered.slice(0, 4)) - c.occurredYear : null;

  const stripPoints = coverage.flatMap((cv) =>
    cv.releasedAt
      ? [
          {
            id: cv.mediaId,
            sourceName: cv.sourceName,
            title: cv.title,
            releasedAt: cv.releasedAt,
            unconfirmed: cv.status === "proposed",
          },
        ]
      : [],
  );

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <Link
        to="/cases"
        className="inline-flex items-center gap-1 text-xs text-chalk-dim hover:text-chalk transition-colors"
      >
        <ArrowLeft className="h-3 w-3" /> Cases
      </Link>

      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-bold text-chalk">{c.displayTitle}</h1>
          {c.isProvisional && (
            <span className="rounded bg-tape/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-tape">
              Provisional
            </span>
          )}
        </div>
        {(c.location || c.occurredYear) && (
          <p className="mt-1 text-sm text-chalk-muted">
            {[c.location, c.occurredYear].filter(Boolean).join(" · ")}
          </p>
        )}
        {c.summary && <p className="mt-3 text-chalk-muted">{c.summary}</p>}

        {people.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="People">
            {people.map((p) => (
              <li
                key={`${p.role}_${p.name}`}
                className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-chalk"
              >
                {p.name}
                <span className="ml-1 text-chalk-dim">{p.role}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      <section className="mt-6 rounded-xl bg-crime-surface p-4 ring-1 ring-white/5">
        <p className="text-sm text-chalk">
          {coverage.length} {coverage.length === 1 ? "item" : "items"} from {sourceCount}{" "}
          {sourceCount === 1 ? "source" : "sources"}
          {waves.length > 0 && (
            <>
              {" "}
              in {waves.length} {waves.length === 1 ? "wave" : "waves"}
              {convergedWaves > 0 && (
                <span className="text-blood-glow">
                  {" "}
                  · converged {convergedWaves === 1 ? "once" : `${convergedWaves} times`}
                </span>
              )}
            </>
          )}
        </p>
        {yearsToCoverage !== null && yearsToCoverage > 0 && firstCovered && (
          <p className="mt-1 text-xs text-chalk-dim">
            The crime is from {c.occurredYear}; the first coverage here aired {fmtDay(firstCovered)}
            , {yearsToCoverage} {yearsToCoverage === 1 ? "year" : "years"} later.
          </p>
        )}

        {stripPoints.length > 0 ? (
          <div className="mt-4">
            <CoverageStrip
              label={`Coverage of ${c.displayTitle} by ${sourceCount} sources over time`}
              points={stripPoints}
              bands={waves.map((w) => ({
                start: w.start,
                end: w.end,
                converged: w.convergedAt !== null,
              }))}
            />
            <p className="mt-2 text-[10px] text-chalk-dim">
              Shaded bands are waves — coverage with no gap over 90 days. Red bands converged.
              Hollow marks are unconfirmed links, which do not count.
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-chalk-dim">No dated coverage to plot yet.</p>
        )}
      </section>

      {[...waves].reverse().map((wave) => {
        const index = waves.indexOf(wave);
        return (
          <section key={wave.start} className="mt-8">
            <WaveHeading wave={wave} index={index} />
            {wave.arrivals.length > 1 && (
              <div className="mt-2">
                <Relay arrivals={wave.arrivals} />
              </div>
            )}
            <ul className="mt-2 divide-y divide-white/5">
              {[...wave.points].reverse().flatMap((p) => {
                const cv = byMedia.get(p.mediaId);
                return cv ? [<CoverageRow key={cv.coverageId} c={cv} />] : [];
              })}
            </ul>
          </section>
        );
      })}

      {outside.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[10px] font-semibold uppercase tracking-wide text-chalk-muted">
            Unconfirmed or undated
          </h2>
          <p className="mt-1 text-xs text-chalk-dim">
            Not counted toward waves or Heat until confirmed in{" "}
            <Link to="/review" className="text-chalk-muted underline hover:text-chalk">
              Review
            </Link>
            .
          </p>
          <ul className="mt-2 divide-y divide-white/5">
            {outside.map((cv) => (
              <CoverageRow key={cv.coverageId} c={cv} />
            ))}
          </ul>
        </section>
      )}

      {coverage.length === 0 && (
        <p className="mt-8 text-chalk-muted">
          No coverage is linked to this case. It may have been emptied by a merge.
        </p>
      )}
    </div>
  );
}
