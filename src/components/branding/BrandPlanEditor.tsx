import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SaveFeedback } from "@/components/common/SaveFeedback";
import {
  brandingRpc,
  brandingError,
  featureLabels,
  type BrandingState,
  type BrandPlan,
} from "@/lib/branding";
export function BrandPlanEditor({
  planCode,
  organizationId,
  onClose,
  onSaved,
}: {
  planCode: string;
  organizationId: string;
  onClose: () => void;
  onSaved: (next: BrandingState) => void;
}) {
  const plans = useQuery({
    queryKey: ["brand-plans"],
    queryFn: () => brandingRpc<BrandPlan[]>("gs_get_brand_plans"),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const plan = plans.data?.find((p) => p.plan_code === planCode);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recursos white label — {planCode}</DialogTitle>
          <DialogDescription>
            Estas liberações valem para todas as empresas que usam este plano. Não alteram preço nem
            geram cobrança.
          </DialogDescription>
        </DialogHeader>
        {plans.isPending ? (
          <p role="status">Carregando recursos…</p>
        ) : plans.isError ? (
          <SaveFeedback error={brandingError(plans.error)} />
        ) : plan ? (
          <PlanForm
            key={`${plan.plan_code}:${plan.revision}`}
            plan={plan}
            organizationId={organizationId}
            onSaved={onSaved}
          />
        ) : (
          <p>Plano indisponível.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
function PlanForm({
  plan,
  organizationId,
  onSaved,
}: {
  plan: BrandPlan;
  organizationId: string;
  onSaved: (next: BrandingState) => void;
}) {
  const cache = useQueryClient();
  const [features, setFeatures] = useState({ ...plan.features });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  async function save() {
    if (pending || !confirmed) return;
    setPending(true);
    setError("");
    try {
      const nextPlans = await brandingRpc<BrandPlan[]>("gs_set_brand_plan", {
        p_code: plan.plan_code,
        p_features: features,
        p_expected_revision: plan.revision,
      });
      cache.setQueryData(["brand-plans"], nextPlans);
      const next = await brandingRpc<BrandingState>("gs_get_branding", {
        p_organization_id: organizationId,
      });
      onSaved(next);
    } catch (e) {
      setError(brandingError(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-4">
      {Object.entries(featureLabels).map(([key, label]) => (
        <label key={key} className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={features[key as keyof typeof features]}
            disabled={pending}
            onChange={(e) => setFeatures((current) => ({ ...current, [key]: e.target.checked }))}
          />
          {label}
        </label>
      ))}
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={pending}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        Confirmo que a mudança afeta todas as empresas deste plano.
      </label>
      <SaveFeedback error={error} />
      <Button onClick={() => void save()} disabled={pending || !confirmed}>
        {pending ? "Salvando…" : "Salvar recursos do plano"}
      </Button>
    </div>
  );
}
