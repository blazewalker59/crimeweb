import type { ReactNode } from "react";

/** Nothing to show: a dashed "off air" slate, not an error. */
export function EmptyState({
  title,
  slate = "Off air",
  children,
}: {
  title: string;
  slate?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="slate">{slate}</span>
      <h2 className="empty-title">{title}</h2>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}
