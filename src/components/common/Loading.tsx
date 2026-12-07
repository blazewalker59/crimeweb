/**
 * Loading states. A thin sodium sweep rather than a spinner; with reduced
 * motion it simply holds still.
 */

interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeStyles = {
  sm: "h-4 w-4",
  md: "h-8 w-8",
  lg: "h-12 w-12",
};

export function LoadingSpinner({ size = "md", className = "" }: LoadingSpinnerProps) {
  return (
    <div
      className={`animate-spin rounded-full border-2 border-ink-3 border-t-sodium ${sizeStyles[size]} ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

/** Full page loading state */
export function LoadingPage() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  );
}

interface LoadingProps {
  message?: string;
}

/** Loading, with an optional line from the narrator. */
export function Loading({ message }: LoadingProps) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4">
      <LoadingSpinner size="md" />
      {message && <p className="narrator">{message}</p>}
    </div>
  );
}
