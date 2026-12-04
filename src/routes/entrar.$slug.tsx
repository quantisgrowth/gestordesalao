import { createFileRoute } from "@tanstack/react-router";
import { usePublishedBrand } from "@/hooks/use-published-brand";
import { BrandThemeScope } from "@/components/brand/BrandThemeScope";
import { brandTheme } from "@/lib/branding";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { AccessMessage } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/entrar/$slug")({
  head: () => pageHead("Entrar no estabelecimento", "Acesso da equipe do estabelecimento."),
  component: BrandedLogin,
});
function BrandedLogin() {
  const { slug } = Route.useParams();
  const brand = usePublishedBrand({ slug });
  if (brand.isPending) return <AccessMessage title="Carregando estabelecimento…" />;
  if (brand.isError)
    return (
      <AccessMessage title="Não foi possível carregar o acesso">
        <Button onClick={() => void brand.refetch()}>Tentar novamente</Button>
      </AccessMessage>
    );
  if (!brand.data)
    return (
      <AccessMessage title="Entrada indisponível">
        <a href="/login">Ir para o login do Gestor de Salão</a>
      </AccessMessage>
    );
  return (
    <BrandThemeScope
      key={brand.data.organization_id}
      organizationId={brand.data.organization_id}
      theme={brandTheme(brand.data)}
      identity={brand.data}
      applyDocumentIcon
    >
      <LoginScreen organizationId={brand.data.organization_id} />
    </BrandThemeScope>
  );
}
