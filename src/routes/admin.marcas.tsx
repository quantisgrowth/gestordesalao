import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { usePlatform } from "@/components/admin/PlatformProvider";
import { BrandEditorScreen } from "@/components/branding/BrandEditor";
import { PageHeader } from "@/components/common/PageHeader";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/admin/marcas")({
  validateSearch: (search: Record<string, unknown>): { empresa?: string } =>
    typeof search["empresa"] === "string" ? { empresa: search["empresa"] } : {},
  head: () =>
    pageHead("Marca e experiência", "Identidade visual por empresa e recursos dos planos."),
  component: AdminBrands,
});
function AdminBrands() {
  const { companies } = usePlatform();
  const search = Route.useSearch();
  const [selected, setSelected] = useState(search.empresa ?? "");
  const company = companies.find((c) => c.id === selected) ?? companies[0];
  return (
    <>
      <PageHeader
        title="Marca e experiência"
        description="Personalização por empresa, com rascunho, publicação e histórico."
      />
      <label className="mb-6 block max-w-md space-y-2 text-sm">
        <span>Empresa</span>
        <select
          aria-label="Empresa para personalizar"
          value={company?.id ?? ""}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full rounded-[14px] border bg-card px-3"
        >
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {company ? (
        <BrandEditorScreen
          key={company.id}
          organizationId={company.id}
          name={company.name}
          plan={company.plan}
          admin
        />
      ) : (
        <p>Cadastre uma empresa para personalizar sua marca.</p>
      )}
    </>
  );
}
