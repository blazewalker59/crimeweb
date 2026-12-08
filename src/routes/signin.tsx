import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { signOutOfThisDevice } from "@/lib/sign-out";
import { currentUser } from "@/server/auth";

export const Route = createFileRoute("/signin")({
  loader: async () => ({ user: await currentUser() }),
  head: () => ({ meta: [{ title: "Sign in — CrimeWeb" }] }),
  component: SignIn,
});

function SignIn() {
  const { user } = Route.useLoaderData();
  const [busy, setBusy] = useState(false);

  if (user) {
    return (
      <div className="mx-auto max-w-sm px-4 py-16 text-center">
        <p className="m-0 text-sm text-zinc-500">Signed in as</p>
        <h1 className="m-0 mt-1 text-2xl font-bold">{user.name}</h1>
        <p className="mt-1 text-zinc-600">{user.email}</p>
        <button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signOutOfThisDevice();
          }}
          className="btn mt-6"
        >
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-16 text-center">
      <h1 className="m-0 text-3xl font-bold tracking-tight">CrimeWeb</h1>
      <p className="mt-2 text-zinc-600">
        What the true crime programs just aired, and whether each case has been covered before.
      </p>
      <button
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void authClient.signIn.social({ provider: "google", callbackURL: "/" });
        }}
        className="btn btn-primary mt-6"
      >
        {busy ? "Redirecting…" : "Continue with Google"}
      </button>
      <p className="mt-8 text-xs text-zinc-500">
        Invite-only. The invite list is checked after Google signs you in; an account that isn't on
        it is turned away and no record is kept.
      </p>
    </div>
  );
}
