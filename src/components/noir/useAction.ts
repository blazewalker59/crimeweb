import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

/**
 * Run a mutation, then reload the route's data. `busy` holds the key of the
 * action in flight so only the control that was pressed disables; `error`
 * holds the last failure so it can be shown instead of swallowed.
 */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  return { busy, error, run };
}
