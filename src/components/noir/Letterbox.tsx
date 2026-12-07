/**
 * The 2.39:1 letterbox hero: a graded frame between black crop bars that
 * carry slate text. The crop text is decoration, so it is hidden from
 * assistive tech; anything a reader needs goes inside the frame.
 */
import type { CSSProperties, ReactNode } from "react";

interface Props {
  grade: string;
  ghost?: string;
  ghostSize?: number;
  leak?: string;
  cropTop?: [ReactNode, ReactNode];
  cropBottom?: [ReactNode, ReactNode];
  children: ReactNode;
}

export function Letterbox({ grade, ghost, ghostSize, leak, cropTop, cropBottom, children }: Props) {
  return (
    <section className="letterbox">
      <div className="letterbox-frame" style={{ "--grade": grade } as CSSProperties}>
        {leak !== "none" && (
          <div
            className="light-leak"
            aria-hidden
            style={leak ? ({ "--leak": leak } as CSSProperties) : undefined}
          />
        )}
        {ghost && (
          <div
            className="ghost"
            aria-hidden
            style={ghostSize ? { fontSize: `${ghostSize}px` } : undefined}
          >
            {ghost}
          </div>
        )}
        <div className="relative z-[2]">{children}</div>
      </div>
      {cropTop && (
        <div className="letterbox-crop top-0" aria-hidden>
          <span>{cropTop[0]}</span>
          <span className="hidden sm:inline">{cropTop[1]}</span>
        </div>
      )}
      <div className="letterbox-crop bottom-0" aria-hidden>
        <span>{cropBottom?.[0] ?? "CrimeWeb"}</span>
        <span className="hidden sm:inline">{cropBottom?.[1] ?? "2.39 : 1"}</span>
      </div>
    </section>
  );
}
