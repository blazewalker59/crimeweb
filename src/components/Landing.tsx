/**
 * The public landing page: what a signed-out visitor sees at "/".
 *
 * Everything on it is static. The sample feed is made up and labelled as
 * such: no case, episode or reader data is read for a signed-out request
 * (every graph read requires a session; see AGENTS.md). Styles are the
 * `.lp-*` block in styles.css: deep black and broadcast red, whatever the
 * system colour scheme.
 */
import { useEffect, useRef, useState } from "react";
import { Program } from "./Program";
import { authClient } from "@/lib/auth-client";

const TITLE = "CrimeWeb: has this case been covered before?";
const DESCRIPTION =
  "What the major true crime programs just aired, and whether each case has been covered before, by the same program or another one.";

/** Head tags for link previews. `origin` makes every URL absolute, per host. */
export function landingHead(origin: string) {
  const image = `${origin}/og.png`;
  return {
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "theme-color", content: "#0a0a0a" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "CrimeWeb" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${origin}/` },
      { property: "og:image", content: image },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "CrimeWeb. A red Covered before stamp over a late-night broadcast screen.",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: `${origin}/` }],
  };
}

/** Programs named in the ticker. Names only: nothing here is read from data. */
const PROGRAMS = [
  "Dateline",
  "48 Hours",
  "20/20",
  "Snapped",
  "The First 48",
  "Forensic Files",
  "Cold Case Files",
  "American Justice",
  "Unsolved Mysteries",
  "Homicide Hunter",
  "Evil Lives Here",
  "The FBI Files",
];

interface SampleRow {
  program: string;
  tonight?: boolean;
  episode: string;
  caseTitle: string;
  where: string;
  /** Earlier tellings, same program first. Empty means first time covered. */
  prior: Array<{ program: string; year: number; same?: boolean }>;
}

/** Illustrative only: invented episodes and cases. */
const SAMPLE: Array<SampleRow> = [
  {
    program: "Dateline",
    tonight: true,
    episode: "The Last Ferry Out",
    caseTitle: "The Harbor Point disappearance",
    where: "Port Alder, 2009",
    prior: [
      { program: "Dateline", year: 2016, same: true },
      { program: "48 Hours", year: 2012 },
      { program: "Forensic Files", year: 2011 },
    ],
  },
  {
    program: "48 Hours",
    tonight: true,
    episode: "Footprints in the Frost",
    caseTitle: "The Wren Hollow murder",
    where: "Halden County, 2021",
    prior: [],
  },
  {
    program: "20/20",
    episode: "Behind the Orchard Gate",
    caseTitle: "The Calloway orchard killing",
    where: "Marlow Valley, 1998",
    prior: [{ program: "Snapped", year: 2019 }],
  },
];

function SignInButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void authClient.signIn.social({ provider: "google", callbackURL: "/" });
      }}
      className={`lp-btn ${className}`}
    >
      {busy ? "Redirecting…" : "Sign in with Google"}
    </button>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A running broadcast timecode, HH:MM:SS;FF at 30 fps, from the local clock.
 * Decorative. Written straight to the DOM so it never re-renders React, and
 * ticks once a second (no frames) when reduced motion is asked for.
 */
function Timecode() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = "";
    const draw = () => {
      const d = new Date();
      const ff = reduce ? "00" : pad(Math.floor((d.getMilliseconds() / 1000) * 30));
      const text = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())};${ff}`;
      if (text !== last && ref.current) ref.current.textContent = last = text;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span ref={ref} className="lp-tc" aria-hidden>
      00:00:00;00
    </span>
  );
}

function Stamp({ count }: { count: number }) {
  return (
    <span className="lp-stamp">
      Covered before
      {count > 1 && <span className="lp-stamp-n">· {count}×</span>}
    </span>
  );
}

function SampleLine({ row }: { row: SampleRow }) {
  return (
    <li className="lp-row">
      <div className="lp-row-meta">
        <Program name={row.program} />
        {row.tonight && (
          <span className="lp-tonight">
            <span className="lp-dot" aria-hidden />
            Aired tonight
          </span>
        )}
      </div>
      <p className="lp-ep">{row.episode}</p>
      <p className="lp-case">
        <span className="lp-case-title">{row.caseTitle}</span>
        <span className="lp-case-where"> · {row.where}</span>
      </p>
      <div className="lp-cov">
        {row.prior.length === 0 ? (
          <span className="lp-first">First time covered</span>
        ) : (
          <>
            <Stamp count={row.prior.length} />
            {row.prior.map((p) => (
              <span key={p.program} className={`lp-chip ${p.same ? "lp-chip-same" : ""}`}>
                {p.same && (
                  <>
                    <span aria-hidden>↻</span>
                    <span className="sr-only">Same program: </span>
                  </>
                )}
                {p.program} · {p.year}
              </span>
            ))}
          </>
        )}
      </div>
    </li>
  );
}

/** The product, as a broadcast monitor showing a made-up night of Latest. */
function Monitor() {
  return (
    <figure className="lp-monitor" aria-labelledby="lp-sample-cap">
      <div className="lp-monitor-bar" aria-hidden>
        <span>
          <span className="lp-rec-dot" /> CAM 2 · LATEST
        </span>
        <Timecode />
      </div>
      <div className="lp-screen">
        <p className="lp-day">
          Tonight <span>· Sample</span>
        </p>
        <ul className="lp-rows">
          {SAMPLE.map((r) => (
            <SampleLine key={r.episode} row={r} />
          ))}
        </ul>
      </div>
      <figcaption id="lp-sample-cap" className="lp-caption">
        <span className="lp-caption-tag">Sample</span> An illustrative night of Latest. The episodes
        and cases are made up.
      </figcaption>
    </figure>
  );
}

/** The lower third: a station bug, then the programs CrimeWeb watches. */
function Chyron() {
  const items = PROGRAMS.map((p) => (
    <span key={p} className="lp-ticker-item">
      {p}
    </span>
  ));
  return (
    <div className="lp-chyron">
      <span className="lp-chyron-bug">Watching</span>
      <div className="lp-ticker">
        <p className="sr-only">Programs CrimeWeb watches: {PROGRAMS.join(", ")}, and more.</p>
        <div className="lp-ticker-track" aria-hidden>
          <span className="lp-ticker-run">{items}</span>
          <span className="lp-ticker-run">{items}</span>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  {
    exhibit: "A",
    title: "Track the airings",
    body: "Every day CrimeWeb logs the new episodes of the major true crime programs as they air: Dateline, 48 Hours, 20/20, Snapped and the rest.",
  },
  {
    exhibit: "B",
    title: "Match the case",
    body: "Each episode is matched to the case it tells: one criminal incident, however many programs have told it. A shaky match is labelled until a person confirms it.",
  },
  {
    exhibit: "C",
    title: "Flag what's been told",
    body: "If the case aired before, on any program, it is stamped Covered before, with who told it and when. A program revisiting its own case is marked ↻.",
  },
];

export function Landing() {
  return (
    <div className="landing">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar-in">
          <span className="lp-brand">
            <span className="lp-brand-mark" aria-hidden />
            CrimeWeb
          </span>
          <span className="lp-onair" aria-hidden>
            <span className="lp-rec-dot" /> On air
          </span>
          <SignInButton className="lp-btn-sm" />
        </div>
      </header>

      <main id="main">
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-copy">
              <p className="lp-kicker">True crime, cross-checked</p>
              <h1 id="lp-title" className="lp-headline">
                Has this case been <em>covered before?</em>
              </h1>
              <p className="lp-lede">
                CrimeWeb follows what the major true crime programs just aired, works out which case
                each episode tells, and shows whether that case has been covered before, by the same
                program or another one.
              </p>
              <div className="lp-ctas">
                <SignInButton />
                <span className="lp-invite">Invite-only</span>
              </div>
            </div>
            <Monitor />
          </div>
          <div className="lp-wrap">
            <Chyron />
          </div>
        </section>

        <div className="lp-tape" aria-hidden>
          <span>{"Case by case · Night by night · Program by program · ".repeat(4)}</span>
        </div>

        <section className="lp-how" aria-labelledby="lp-how-title">
          <div className="lp-wrap">
            <h2 id="lp-how-title" className="lp-h2">
              How it works
            </h2>
            <ol className="lp-steps">
              {STEPS.map((s) => (
                <li key={s.exhibit} className="lp-tag">
                  <span className="lp-tag-hole" aria-hidden />
                  <p className="lp-tag-label">
                    Exhibit <span>{s.exhibit}</span>
                  </p>
                  <h3 className="lp-tag-title">{s.title}</h3>
                  <p className="lp-tag-body">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-end" aria-labelledby="lp-end-title">
          <div className="lp-wrap lp-end-in">
            <h2 id="lp-end-title" className="lp-h2">
              Invite-only
            </h2>
            <p className="lp-lede">
              CrimeWeb is a small, private screen. If you have been invited, sign in with the Google
              account on the list.
            </p>
            <SignInButton />
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <p>
            <span className="lp-brand lp-brand-sm">CrimeWeb</span>
          </p>
          <p>
            Episode data from{" "}
            <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">
              TMDb
            </a>
            . This product uses the TMDB API but is not endorsed or certified by TMDB. Program names
            belong to their owners; the sample on this page is illustrative.
          </p>
        </div>
      </footer>
    </div>
  );
}
