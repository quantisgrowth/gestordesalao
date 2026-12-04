import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
export const Route = createFileRoute("/app")({
  validateSearch: (search: Record<string, unknown>): { empresa?: string } =>
    typeof search["empresa"] === "string" ? { empresa: search["empresa"] } : {},
  component: AppRoute,
});
function AppRoute() {
  const { empresa } = Route.useSearch();
  return <AppShell requestedOrganizationId={empresa ?? ""} />;
}
