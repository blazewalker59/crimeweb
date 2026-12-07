/**
 * Renders shielded text (ADR-0006).
 *
 * A sealed segment arrives from the server as a LENGTH, not words, so there
 * is nothing here to leak: the bar is sized in `ch` and announced to screen
 * readers as sealed. A revealed segment — the shield is down — is marked so
 * the reader can see what the shield would have held back.
 */
import type { Redacted as RedactedText } from "@/lib/spoiler-shield";

interface Props {
  value: RedactedText;
  /** A darker bar, for use on light-on-dark title cards. */
  dark?: boolean;
}

export function Redacted({ value, dark = false }: Props) {
  return (
    <>
      {value.map((seg, i) => {
        if ("text" in seg) return <span key={i}>{seg.text}</span>;
        if ("revealed" in seg)
          return (
            <mark key={i} className="rv" title="The spoiler shield would hide this">
              {seg.revealed}
            </mark>
          );
        return (
          <span
            key={i}
            role="img"
            aria-label="sealed by the spoiler shield"
            className={`rd ${dark ? "rd-dark" : ""}`}
            // Roughly the hidden text's width, capped so a long seal can't
            // push a layout around.
            style={{ width: `${Math.min(Math.max(seg.sealed, 3), 28) * 0.55}em` }}
          />
        );
      })}
    </>
  );
}

/** Whether any part of a redaction is sealed. */
export const hasSeal = (value: RedactedText) => value.some((s) => "sealed" in s);
