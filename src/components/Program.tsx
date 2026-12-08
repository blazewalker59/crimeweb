import type { CSSProperties } from "react";
import { programColour } from "@/lib/programs";

/**
 * A program's name as its colour chip (`.program` in styles.css; colours in
 * src/lib/programs.ts).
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
