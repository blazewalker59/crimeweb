export function Loading({ message = "Loading…" }: { message?: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <p className="text-sm text-zinc-500">{message}</p>
    </div>
  );
}
