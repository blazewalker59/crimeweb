/** Cases are Stories now (ADR-0005); the old address forwards. */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/cases/")({
  beforeLoad: () => {
    throw redirect({ to: "/stories", replace: true });
  },
});
