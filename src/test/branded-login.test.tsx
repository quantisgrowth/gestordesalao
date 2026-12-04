import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { prepareBrandImage } from "@/lib/branding";
const state = vi.hoisted(() => ({ member: true }));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({
    ready: true,
    session: { user: { id: "user-a" } },
    accessLoading: false,
    accessError: false,
    isAdmin: false,
  }),
  SignOutButton: () => <button>Sair da conta</button>,
}));
vi.mock("@/lib/supabase", () => ({
  supabaseConfigured: true,
  getSupabase: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        then: (resolve: (result: unknown) => void) =>
          resolve({ data: state.member ? [{ organization_id: "org-a" }] : [], error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  Navigate: ({ to, search }: { to: string; search?: { empresa: string } }) => (
    <p role="status">
      Destino: {to} · {search?.empresa}
    </p>
  ),
}));
afterEach(() => {
  cleanup();
  state.member = true;
});
function mount() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <LoginScreen organizationId="org-a" />
    </QueryClientProvider>,
  );
}
describe("Entrada por estabelecimento", () => {
  it("encaminha ao estabelecimento do link quando o vínculo está ativo", async () => {
    mount();
    expect(await screen.findByText("Destino: /app · org-a")).toBeInTheDocument();
  });
  it("não encaminha uma conta sem vínculo para a empresa da marca", async () => {
    state.member = false;
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("não possui vínculo ativo");
    expect(screen.queryByText("Destino: /app · org-a")).not.toBeInTheDocument();
  });
  it("rejeita SVG antes de decodificar ou enviar imagens", async () => {
    await expect(
      prepareBrandImage(new File(["<svg></svg>"], "logo.svg", { type: "image/svg+xml" }), "logo"),
    ).rejects.toThrow("PNG, JPEG ou WebP");
  });
  it("rejeita arquivos grandes antes de processar a imagem", async () => {
    await expect(
      prepareBrandImage(
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "logo.png", { type: "image/png" }),
        "logo",
      ),
    ).rejects.toThrow("até 5 MB");
  });
});
