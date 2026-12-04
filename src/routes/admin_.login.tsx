import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/admin_/login")({
  head: () =>
    pageHead("Admin da plataforma", "Acesso exclusivo à administração do Gestor de Salão."),
  component: AdminLogin,
});

function AdminLogin() {
  return <LoginScreen admin />;
}
