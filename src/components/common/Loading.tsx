export function Loading({ message = "Loading…" }: { message?: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <p className="text-sm text-ink-3">{message}</p>
    </div>
  );
}
