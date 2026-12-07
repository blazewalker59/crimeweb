/** The Cutting Room is Review and Merge; it opens on Review. */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/cutting-room")({
  beforeLoad: () => {
    throw redirect({ to: "/review", replace: true });
  },
});
