import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginScreen } from "@/components/auth/LoginScreen";
const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  isAdmin: false,
  accessError: false,
  accessLoading: false,
}));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ ...state, ready: true, error: "", retryAccess: vi.fn() }),
  SignOutButton: () => <button>Sair da conta</button>,
}));
vi.mock("@/lib/supabase", () => ({ supabaseConfigured: true, getSupabase: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  Navigate: ({ to }: { to: string }) => <p role="status">Destino: {to}</p>,
}));
afterEach(() => {
  cleanup();
  state.session = null;
  state.isAdmin = false;
  state.accessError = false;
  state.accessLoading = false;
});
describe("Entradas separadas", () => {
  it("apresenta o formulário administrativo ao visitante", () => {
    render(<LoginScreen admin />);
    expect(screen.getByRole("heading", { name: "Admin da plataforma" })).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Esqueci minha senha" })).toBeInTheDocument();
  });
  it("envia o administrador para o admin pela entrada administrativa", () => {
    state.session = { user: { id: "admin" } };
    state.isAdmin = true;
    render(<LoginScreen admin />);
    expect(screen.getByRole("status")).toHaveTextContent("Destino: /admin");
  });
  it("mantém a entrada do salão no painel operacional mesmo para administrador", () => {
    state.session = { user: { id: "admin" } };
    state.isAdmin = true;
    render(<LoginScreen />);
    expect(screen.getByRole("status")).toHaveTextContent("Destino: /app");
  });
  it("bloqueia conta sem permissão e permite sair ou acessar o salão", () => {
    state.session = { user: { id: "gestor" } };
    render(<LoginScreen admin />);
    expect(screen.getByRole("alert")).toHaveTextContent("não tem permissão");
    expect(screen.getByRole("link", { name: "Ir para meu estabelecimento" })).toHaveAttribute(
      "href",
      "/app",
    );
    expect(screen.getByRole("button", { name: "Sair da conta" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
  it("não redireciona quando falha a verificação de permissões", () => {
    state.session = { user: { id: "admin" } };
    state.accessError = true;
    render(<LoginScreen admin />);
    expect(screen.getByRole("alert")).toHaveTextContent("verificar suas permissões");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
