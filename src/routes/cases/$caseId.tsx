/**
 * The case dossier became the Story page (ADR-0006). Case links were made
 * shareable in ADR-0004, so the old address forwards rather than 404s.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/cases/$caseId")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/stories/$caseId", params: { caseId: params.caseId }, replace: true });
  },
});
