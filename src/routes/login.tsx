import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/login")({
  head: () => pageHead("Entrar no salão", "Acesso para gestores e equipes dos estabelecimentos."),
  component: LoginScreen,
});
