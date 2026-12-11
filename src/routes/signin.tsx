import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Monitor } from "@/components/broadcast";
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
      <div className="signin">
        <div className="wrap">
          <div className="column">
            <p className="kicker">Account</p>
            <h1 className="page-title mt-3">Signed in</h1>
            <Monitor channel="CAM 1 · ACCOUNT" className="mt-8 max-w-xl">
              <p className="label mt-0">Signed in as</p>
              <p className="display m-0 mt-1 text-[30px] leading-tight break-words">{user.name}</p>
              <p className="mt-1 mb-0 break-words text-ink-2">{user.email}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void signOutOfThisDevice();
                }}
                className="btn mt-6"
              >
                {busy ? "Signing out…" : "Sign out"}
              </button>
              <p className="fine">Signs out of this device and clears what it kept.</p>
            </Monitor>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="signin">
      <div className="wrap signin-grid">
        <div>
          <p className="kicker">Invite-only</p>
          <h1 className="page-title mt-3">Sign in</h1>
          <p className="lede">
            What the true crime programs just aired, and whether each case has been covered before.
          </p>
        </div>
        <Monitor channel="CAM 1 · SIGN IN">
          <p className="display m-0 text-[28px] leading-tight">CrimeWeb is a private screen.</p>
          <p className="mt-2 mb-0 text-ink-2">Sign in with the Google account that was invited.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void authClient.signIn.social({ provider: "google", callbackURL: "/" });
            }}
            className="btn btn-primary btn-lg mt-6"
          >
            {busy ? "Redirecting…" : "Continue with Google"}
          </button>
          <p className="fine">
            The invite list is checked after Google signs you in; an account that isn't on it is
            turned away and no record is kept.
          </p>
        </Monitor>
      </div>
    </div>
  );
}
