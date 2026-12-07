/**
 * An empty state, told by the narrator.
 */
import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="px-4 py-14 text-center">
      {icon && <div className="mb-4 flex justify-center text-bone-3">{icon}</div>}
      <h2 className="display mb-3 text-[28px] sm:text-[34px]">{title}</h2>
      {description && <p className="narrator mx-auto mb-5 max-w-lg text-lg">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
}
