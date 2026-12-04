import { BrandThemeScope } from "@/components/brand/BrandThemeScope";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { isRasterData, type ResolvedBrand } from "@/lib/branding";

export function BrandPreview({
  organizationId,
  name,
  config,
  mobile,
}: {
  organizationId: string;
  name: string;
  config: ResolvedBrand;
  mobile: boolean;
}) {
  return (
    <div className={mobile ? "mx-auto w-full max-w-[375px]" : "w-full"}>
      <p className="mb-3 text-xs text-muted-foreground">
        Prévia da marca · conteúdo ilustrativo, sem criar reservas
      </p>
      <BrandThemeScope
        organizationId={organizationId}
        theme={{
          organizationId,
          primaryColor: config.primary_color,
          typography: config.typography,
        }}
        identity={{ ...config, company_name: name }}
        compact
      >
        <section className="overflow-hidden rounded-[16px] border bg-card">
          {isRasterData(config.cover_data) && (
            <img
              src={config.cover_data}
              alt="Capa na prévia"
              className="h-36 w-full object-cover"
            />
          )}
          <div className="space-y-5 p-6">
            <Logo />
            <h2 className="font-display text-3xl">{config.display_name || name}</h2>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {config.description || "A apresentação do estabelecimento aparecerá aqui."}
            </p>
            <div className="rounded-[16px] border bg-background p-4 text-sm">
              Serviços e profissionais do estabelecimento
            </div>
            <Button type="button" className="w-full" disabled>
              Botão de exemplo
            </Button>
            {!config.hide_platform && (
              <p className="text-xs text-muted-foreground">Gestor de Salão</p>
            )}
          </div>
        </section>
      </BrandThemeScope>
    </div>
  );
}
