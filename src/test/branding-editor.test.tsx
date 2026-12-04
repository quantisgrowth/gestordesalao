import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrandEditorScreen } from "@/components/branding/BrandEditor";
import { BrandThemeScope } from "@/components/brand/BrandThemeScope";
import { Logo } from "@/components/brand/Logo";
import { defaultBrand, serializeBrand, validateBrand, type BrandingState } from "@/lib/branding";
const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: "user-a" } } }),
}));
vi.mock("@/lib/supabase", () => ({
  supabaseConfigured: true,
  getSupabase: () => ({ rpc: api.rpc }),
}));
function initial(): BrandingState {
  return {
    revision: 0,
    can_edit: true,
    manager_can_edit: true,
    features: {
      identity: true,
      theme: true,
      page: true,
      hide_platform: false,
      custom_domain: false,
    },
    draft: { ...defaultBrand },
    published: { ...defaultBrand, organization_id: "org-a", company_name: "Alpha", slug: "alpha" },
    published_version_id: null,
    versions: [],
    events: [],
  };
}
function mount(state = initial(), admin = false, initialError: unknown = null) {
  api.rpc.mockImplementation(async (name: string) => ({
    data: name === "gs_get_branding" ? state : null,
    error: initialError,
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BrandEditorScreen organizationId="org-a" name="Alpha" admin={admin} />
    </QueryClientProvider>,
  );
  return client;
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("Editor de marca", () => {
  it("salva rascunho com empresa e versão sem publicar", async () => {
    const state = initial();
    mount(state);
    const name = await screen.findByLabelText("Nome de exibição");
    fireEvent.change(name, { target: { value: "Nova marca" } });
    expect(screen.getByRole("button", { name: "Publicar marca" })).toBeDisabled();
    api.rpc.mockImplementation(async (name, args) => ({
      data:
        name === "gs_branding_action"
          ? {
              ...state,
              revision: 1,
              draft: { ...defaultBrand, display_name: args.p_payload.display_name },
            }
          : state,
      error: null,
    }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(
      await screen.findByText("Rascunho salvo. A marca publicada permanece igual."),
    ).toBeInTheDocument();
    expect(api.rpc).toHaveBeenCalledWith(
      "gs_branding_action",
      expect.objectContaining({
        p_organization_id: "org-a",
        p_action: "save_draft",
        p_expected_revision: 0,
        p_payload: expect.objectContaining({ display_name: "Nova marca" }),
      }),
    );
    expect(api.rpc.mock.calls.some((call) => call[1]?.p_action === "publish")).toBe(false);
  });
  it("não exibe sucesso quando a gravação conflita", async () => {
    mount();
    fireEvent.change(await screen.findByLabelText("Nome de exibição"), {
      target: { value: "Nome" },
    });
    api.rpc.mockResolvedValue({ data: null, error: { code: "40001" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("outra sessão");
    expect(screen.getByLabelText("Nome de exibição")).toHaveValue("Nome");
    expect(
      screen.queryByText("Rascunho salvo. A marca publicada permanece igual."),
    ).not.toBeInTheDocument();
  });
  it("bloqueia campos e publicação quando o ADMIN não liberou o gestor", async () => {
    mount({ ...initial(), can_edit: false, manager_can_edit: false });
    expect(await screen.findByLabelText("Nome de exibição")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicar marca" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Liberar edição/ })).not.toBeInTheDocument();
  });
  it("aplica os recursos do plano na edição do gestor", async () => {
    const state = initial();
    state.features.theme = false;
    mount(state);
    expect(await screen.findByLabelText("Nome de exibição")).not.toBeDisabled();
    expect(screen.getByLabelText("Cor principal (hexadecimal)")).toBeDisabled();
    expect(screen.getByLabelText(/Remover a assinatura/)).toBeDisabled();
  });
  it("explica a ativação pendente sem simular um formulário funcional", async () => {
    mount(initial(), false, { code: "PGRST202" });
    expect(await screen.findByRole("alert")).toHaveTextContent("ativada pelo administrador");
    expect(screen.queryByRole("button", { name: "Salvar rascunho" })).not.toBeInTheDocument();
  });
  it("publica somente o rascunho salvo e envia a versão esperada", async () => {
    const state = initial();
    state.revision = 7;
    mount(state);
    await screen.findByLabelText("Nome de exibição");
    api.rpc.mockResolvedValue({
      data: { ...state, revision: 8, published_version_id: "version-1" },
      error: null,
    });
    fireEvent.click(screen.getByRole("button", { name: "Publicar marca" }));
    await waitFor(() =>
      expect(api.rpc).toHaveBeenCalledWith(
        "gs_branding_action",
        expect.objectContaining({
          p_action: "publish",
          p_expected_revision: 7,
          p_payload: null,
          p_organization_id: "org-a",
        }),
      ),
    );
    expect(await screen.findByText(/Marca publicada. Os acessos/)).toBeInTheDocument();
  });
});
describe("Identidade e validação", () => {
  it("não envia imagens resolvidas ou campos extras como configuração", () => {
    const cfg = serializeBrand({ ...defaultBrand, logo_data: "data:image/png;base64,AAAA" });
    expect(cfg).not.toHaveProperty("logo_data");
    expect(cfg).toEqual(defaultBrand);
    expect(() => validateBrand({ ...defaultBrand, website: "javascript:alert(1)" })).toThrow();
    expect(() =>
      validateBrand({ ...defaultBrand, website: "https://user:pass@example.com" }),
    ).toThrow();
    expect(() => validateBrand({ ...defaultBrand, primary_color: "#eeeeee" })).toThrow();
  });
  it("limpa nome e logo ao mudar para outra empresa ou para a plataforma", () => {
    const identity = { ...defaultBrand, display_name: "Marca Alpha", organization_id: "org-a" };
    const view = render(
      <BrandThemeScope organizationId="org-a" identity={identity}>
        <Logo />
      </BrandThemeScope>,
    );
    expect(screen.getByText("Marca Alpha")).toBeInTheDocument();
    view.rerender(
      <BrandThemeScope organizationId="org-b" identity={identity}>
        <Logo />
      </BrandThemeScope>,
    );
    expect(screen.queryByText("Marca Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Salão")).toBeInTheDocument();
  });
  it("restaura o favicon da plataforma ao desmontar a marca", () => {
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = "/favicon.svg";
    icon.type = "image/svg+xml";
    document.head.append(icon);
    const data = "data:image/png;base64,AAAA";
    const view = render(
      <BrandThemeScope
        organizationId="org-a"
        identity={{ ...defaultBrand, icon_data: data }}
        applyDocumentIcon
      >
        <p>Empresa</p>
      </BrandThemeScope>,
    );
    expect(icon.getAttribute("href")).toBe(data);
    view.unmount();
    expect(icon.getAttribute("href")).toBe("/favicon.svg");
    icon.remove();
  });
});
