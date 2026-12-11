import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ColourBars, Monitor, Tape } from "@/components/broadcast";

/**
 * Not found, or something broke: colour bars on a monitor, a headline, a way
 * back. `action` replaces the default "Back to Latest" link.
 */
export function NoSignal({
  kicker,
  title,
  children,
  channel,
  action,
}: {
  kicker: string;
  title: string;
  children: ReactNode;
  channel: string;
  action?: ReactNode;
}) {
  return (
    <div className="nosignal">
      <div className="wrap nosignal-grid">
        <div>
          <p className="kicker">{kicker}</p>
          <h1 className="page-title mt-3">{title}</h1>
          <div className="lede">{children}</div>
          <div className="mt-7 flex flex-wrap gap-3">
            {action ?? (
              <Link to="/" className="btn btn-primary btn-lg">
                Back to Latest
              </Link>
            )}
          </div>
        </div>
        <Monitor channel={channel}>
          <ColourBars />
        </Monitor>
      </div>
      <Tape className="nosignal-tape" text="Nothing at this address · No signal" />
    </div>
  );
}
