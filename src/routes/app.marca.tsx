import { createFileRoute } from "@tanstack/react-router";
import { useOrganization } from "@/components/layout/OrganizationProvider";
import { BrandEditorScreen } from "@/components/branding/BrandEditor";
import { PageHeader } from "@/components/common/PageHeader";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/app/marca")({
  head: () =>
    pageHead("Marca do estabelecimento", "Personalize a experiência do seu estabelecimento."),
  component: SalonBrand,
});
function SalonBrand() {
  const { organization, canManageCatalog } = useOrganization();
  return (
    <>
      <PageHeader
        title="Marca e experiência"
        description="Revise a identidade do estabelecimento antes de publicar."
      />
      {canManageCatalog ? (
        <BrandEditorScreen
          key={organization.id}
          organizationId={organization.id}
          name={organization.name}
        />
      ) : (
        <p>A personalização é restrita ao proprietário e gestor.</p>
      )}
    </>
  );
}
