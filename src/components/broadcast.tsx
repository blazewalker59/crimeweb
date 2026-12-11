/**
 * Broadcast: the shared pieces of the look (docs/design.md), used by the
 * public landing page and the signed-in app alike. Styles are the "Shared
 * broadcast components" block in styles.css. Everything here is decorative
 * or presentational: no data is read.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { airToday } from "@/lib/dates";

/**
 * The mark: two crossed strips of red tape. The same geometry as
 * public/favicon.svg (scripts/icons/make-icons.mjs), without the tile.
 */
export function BrandMark({ className = "brand-mark" }: { className?: string }) {
  const clip = useId();
  const stripes = (h: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const x = -26 + 3.5 + i * 9;
      return `M${x} ${-h / 2}h3.4l${-h} ${h}h-3.4z`;
    }).join("");
  const strip = (angle: number, fill: string) => (
    <g transform={`translate(16 16) rotate(${angle})`}>
      <rect x={-26} y={-6.5} width={52} height={13} fill="#0a0a0a" />
      <rect x={-26} y={-5} width={52} height={10} fill={fill} />
      <path d={stripes(6.4)} fill="#0a0a0a" />
    </g>
  );
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <clipPath id={clip}>
        <rect width="32" height="32" rx="3" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {strip(45, "#c40500")}
        {strip(-45, "#e10600")}
      </g>
    </svg>
  );
}

/** The wordmark. */
export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand ${small ? "brand-sm" : ""}`}>
      <BrandMark />
      CrimeWeb
    </span>
  );
}

/** The blinking red recording dot. Static under reduced motion. */
export function RecDot() {
  return <span className="rec-dot" aria-hidden />;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A running broadcast timecode, HH:MM:SS;FF at 30 fps, from the local clock.
 * Decorative. Written straight to the DOM so it never re-renders React, and
 * ticks once a second (no frames) when reduced motion is asked for.
 */
export function Timecode() {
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
    <span ref={ref} className="timecode" aria-hidden>
      00:00:00;00
    </span>
  );
}

/** The rubber stamp: Covered before, with how many times. */
export function Stamp({
  count,
  size = "md",
  children = "Covered before",
}: {
  count?: number;
  size?: "sm" | "md" | "lg";
  children?: ReactNode;
}) {
  return (
    <span className={`stamp ${size === "md" ? "" : `stamp-${size}`}`}>
      {children}
      {count !== undefined && count > 1 && <span className="stamp-n">· {count}×</span>}
    </span>
  );
}

/** First time covered: the stamp's shape, neutral. */
export function FirstStamp({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span className={`first-stamp ${size === "sm" ? "stamp-sm" : ""}`}>First time covered</span>
  );
}

/** Aired tonight: the live dot and its words. */
export function AiredTonight({ label = "Aired tonight" }: { label?: string }) {
  return (
    <span className="aired-tonight">
      <span className="live-dot" aria-hidden />
      {label}
    </span>
  );
}

/**
 * The lower third: a red bug, then a ticker. `label` is what a screen reader
 * hears instead of the scrolling copy; without one the chyron is decorative
 * (it repeats what the page already lists) and hidden from them.
 */
export function Chyron({
  bug,
  items,
  label,
  small = false,
  className = "",
}: {
  bug: string;
  items: Array<ReactNode>;
  label?: string;
  small?: boolean;
  className?: string;
}) {
  const run = items.map((item, i) => (
    <span key={i} className="ticker-item">
      {item}
    </span>
  ));
  // Roughly constant speed, however many items there are.
  const seconds = Math.max(24, items.length * 6);
  return (
    <div className={`chyron ${small ? "chyron-sm" : ""} ${className}`} aria-hidden={!label}>
      <span className="chyron-bug">{bug}</span>
      <div className="ticker">
        {label && <p className="sr-only">{label}</p>}
        <div
          className="ticker-track"
          aria-hidden
          style={{ "--ticker-time": `${seconds}s` } as CSSProperties}
        >
          <span className="ticker-run">{run}</span>
          <span className="ticker-run">{run}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * A framed broadcast monitor: a status bar with a timecode, then the screen.
 * With a caption, `labelledBy` is its id and names the figure.
 */
export function Monitor({
  channel,
  children,
  caption,
  flicker = false,
  labelledBy,
  className = "",
}: {
  channel: string;
  children: ReactNode;
  caption?: ReactNode;
  flicker?: boolean;
  labelledBy?: string;
  className?: string;
}) {
  return (
    <figure className={`monitor ${className}`} aria-labelledby={labelledBy}>
      <div className="monitor-bar" aria-hidden>
        <span>
          <RecDot /> {channel}
        </span>
        <Timecode />
      </div>
      <div className={`monitor-screen ${flicker ? "monitor-flicker" : ""}`}>{children}</div>
      {caption && (
        <figcaption id={labelledBy} className="monitor-caption">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

/** An evidence tag. `quiet` drops the red top edge, for working cards. */
export function Exhibit({
  label,
  mark,
  title,
  titleAs: Title = "h3",
  quiet = false,
  className = "",
  children,
}: {
  label: string;
  mark?: string;
  title?: ReactNode;
  titleAs?: "h2" | "h3" | "p";
  quiet?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`exhibit ${quiet ? "exhibit-quiet" : ""} ${className}`}>
      <span className="exhibit-hole" aria-hidden />
      <p className="exhibit-label">
        {label} {mark && <span>{mark}</span>}
      </p>
      {title && <Title className="exhibit-title">{title}</Title>}
      {children}
    </div>
  );
}

/** One band of tape. Decorative; use once per page at most. */
export function Tape({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`tape ${className}`} aria-hidden>
      <span>{`${text} · `.repeat(6)}</span>
    </div>
  );
}

/** SMPTE-style colour bars, for "no signal". Decorative. */
export function ColourBars() {
  return (
    <div aria-hidden>
      <div className="bars">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <div className="bars-foot">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </div>
  );
}

/*
 * ON AIR. Latest knows how many episodes aired today; the header, on every
 * page, does not (it reads no data). Latest records the count for today in
 * sessionStorage and the header's studio light reads it: lit when something
 * aired tonight, dark when nothing has, unlit until Latest has been seen.
 * It holds a number and a date, nothing about the reader.
 */
const ON_AIR_KEY = "crimeweb:on-air";
const ON_AIR_EVENT = "crimeweb:on-air";

export function recordOnAir(day: string, count: number) {
  try {
    sessionStorage.setItem(ON_AIR_KEY, JSON.stringify({ day, count }));
    window.dispatchEvent(new Event(ON_AIR_EVENT));
  } catch {
    // Storage can be unavailable (private modes); the light just stays unlit.
  }
}

/** Today's aired count, or null when unknown. Null on the server render. */
export function useOnAir(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const raw = sessionStorage.getItem(ON_AIR_KEY);
        const v = raw ? (JSON.parse(raw) as { day?: string; count?: number }) : null;
        setCount(v && v.day === airToday() && typeof v.count === "number" ? v.count : null);
      } catch {
        setCount(null);
      }
    };
    read();
    window.addEventListener(ON_AIR_EVENT, read);
    return () => window.removeEventListener(ON_AIR_EVENT, read);
  }, []);
  return count;
}
