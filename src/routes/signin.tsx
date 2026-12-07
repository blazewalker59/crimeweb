import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LogIn, ShieldAlert } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { signOutOfThisDevice } from "@/lib/sign-out";
import { currentUser } from "@/server/auth";

export const Route = createFileRoute("/signin")({
  loader: async () => ({ user: await currentUser() }),
  component: SignIn,
});

function SignIn() {
  const { user } = Route.useLoaderData();
  const [busy, setBusy] = useState(false);

  if (user) {
    return (
      <div className="mx-auto max-w-md px-[18px] py-20 text-center">
        <div className="label label-sodium">Signed in</div>
        <h1 className="display mt-3 text-[40px]">{user.name}</h1>
        <p className="mt-2 text-bone-2">{user.email}</p>
        <button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signOutOfThisDevice();
          }}
          className="btn mt-8"
        >
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-[18px] py-20 text-center">
      <div className="label label-sodium">Every case is a story</div>
      <h1 className="display mt-3 text-[44px] sm:text-[56px]">
        Crime<i className="not-italic text-sodium">Web</i>
      </h1>
      <p className="narrator mt-4 text-lg">
        It’s invite-only. Sign in with the Google account on the list.
      </p>
      <button
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void authClient.signIn.social({ provider: "google", callbackURL: "/signin" });
        }}
        className="btn btn-sodium mt-8"
      >
        <LogIn className="h-4 w-4" aria-hidden />
        {busy ? "Redirecting…" : "Continue with Google"}
      </button>
      <p className="mt-10 flex items-start gap-2 text-left text-xs text-bone-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          The invite list is checked after Google authenticates you. An account that is not on it is
          rejected at that point and no user record is created.
        </span>
      </p>
    </div>
  );
}
