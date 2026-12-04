import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("mantém o login administrativo fora do layout protegido", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const login = router.matchRoutes("/admin/login");
    expect(login.at(-1)?.routeId).toBe("/admin_/login");
    expect(login.some((match) => match.routeId === "/admin")).toBe(false);
    expect(router.matchRoutes("/admin/empresas").some((match) => match.routeId === "/admin")).toBe(
      true,
    );
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
