import type { CSSProperties } from "react";
import { programColour } from "@/lib/programs";

/**
 * A program's name as a label. How it looks is the theme's business
 * (`.program` in styles.css): small caps, a typed label, or a coloured chip.
 */
export function Program({ name, className = "" }: { name: string; className?: string }) {
  const c = programColour(name);
  return (
    <span
      className={`program ${className}`}
      style={{ "--prog-bg": c.bg, "--prog-fg": c.fg } as CSSProperties}
    >
      {name}
    </span>
  );
}
