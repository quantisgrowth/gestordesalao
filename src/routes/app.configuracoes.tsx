import { Pencil, Save, X, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { Panel } from "@/components/common/Panel";
import { SaveFeedback } from "@/components/common/SaveFeedback";
import { useOrganization } from "@/components/layout/OrganizationProvider";
import { useRecordSave } from "@/hooks/use-record-save";
import { getSupabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
export const Route = createFileRoute("/app/configuracoes")({
  head: () => pageHead("Configurações", "Dados e preferências do estabelecimento."),
  component: Configuracoes,
});
const modes = [
  ["specific_queue_enabled", "Fila por profissional"],
  ["any_available_queue_enabled", "Fila para qualquer disponível"],
  ["online_booking_enabled", "Agendamento online"],
  ["public_page_enabled", "Página pública"],
  ["public_queue_enabled", "Consulta pública da fila"],
] as const;
const policies = [
  { key: "call_response_minutes", label: "Tempo para responder à chamada (min)", min: 1, max: 60 },
  { key: "buffer_minutes", label: "Intervalo entre atendimentos (min)", min: 0, max: 120 },
  { key: "lateness_minutes", label: "Tolerância de atraso (min)", min: 0, max: 120 },
  {
    key: "cancellation_hours",
    label: "Antecedência para cancelar ou remarcar (h)",
    min: 0,
    max: 720,
  },
  {
    key: "minimum_booking_lead_minutes",
    label: "Antecedência mínima para agendar (min)",
    min: 0,
    max: 43200,
  },
  {
    key: "maximum_booking_horizon_days",
    label: "Limite de agendamento futuro (dias)",
    min: 1,
    max: 365,
  },
] as const;
export function Configuracoes() {
  const { organization, settings, canManageCatalog } = useOrganization();
  const [editor, setEditor] = useState<"business" | "modes" | "policies" | null>(null);
  const [message, setMessage] = useState("");
  const details = [
    ["Nome", organization.name],
    ["Identificador", organization.slug],
    ["Endereço", organization.address || "Não informado"],
    ["Telefone", organization.contact_phone || "Não informado"],
    ["Fuso horário", organization.timezone],
  ];
  return (
    <>
      <PageHeader title="Configurações" description="Dados e regras do seu estabelecimento." />
      <SaveFeedback message={message} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Estabelecimento"
          action={
            canManageCatalog && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Editar dados do estabelecimento"
                title="Editar dados do estabelecimento"
                onClick={() => {
                  setMessage("");
                  setEditor("business");
                }}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )
          }
        >
          <dl className="space-y-4">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel
          title="Modalidades"
          action={
            canManageCatalog && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Editar modalidades"
                title="Editar modalidades"
                onClick={() => {
                  setMessage("");
                  setEditor("modes");
                }}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )
          }
        >
          <dl className="space-y-4">
            {modes.map(([key, label]) => (
              <div key={key} className="flex justify-between gap-4 text-sm">
                <dt>{label}</dt>
                <dd>{settings[key] ? "Ativada" : "Desativada"}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel
          title="Políticas comerciais e operacionais"
          action={
            canManageCatalog && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Editar políticas comerciais e operacionais"
                title="Editar políticas comerciais e operacionais"
                onClick={() => {
                  setMessage("");
                  setEditor("policies");
                }}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )
          }
        >
          <dl className="space-y-4">
            {policies.map(({ key, label }) => (
              <div key={key}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1">{settings[key]}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      {!canManageCatalog && (
        <p className="mt-6 text-sm text-muted-foreground">
          A edição é restrita ao proprietário e gestor da empresa.
        </p>
      )}
      {editor && (
        <SettingsEditor
          kind={editor}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setMessage(
              editor === "business"
                ? "Dados do estabelecimento salvos."
                : editor === "modes"
                  ? "Modalidades salvas."
                  : "Políticas salvas.",
            );
            setEditor(null);
          }}
        />
      )}
    </>
  );
}

export function SettingsEditor({
  kind,
  onClose,
  onSaved,
}: {
  kind: "business" | "modes" | "policies";
  onClose: () => void;
  onSaved: () => void;
}) {
  const { organization, settings, canManageCatalog } = useOrganization();
  const action = useRecordSave();
  const [confirmSlugChange, setConfirmSlugChange] = useState(false);
  const [version] = useState(kind === "business" ? organization.updated_at : settings.updated_at);
  const [business, setBusiness] = useState({
    name: organization.name,
    slug: organization.slug,
    address: organization.address ?? "",
    contact_phone: organization.contact_phone ?? "",
    timezone: organization.timezone,
  });
  const [draftModes, setDraftModes] = useState(
    () =>
      Object.fromEntries(modes.map(([key]) => [key, settings[key]])) as Record<
        (typeof modes)[number][0],
        boolean
      >,
  );
  const [numbers, setNumbers] = useState(
    () =>
      Object.fromEntries(policies.map(({ key }) => [key, String(settings[key])])) as Record<
        (typeof policies)[number]["key"],
        string
      >,
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canManageCatalog) return;
    void action.save(async () => {
      if (kind === "business") {
        if (!business.name.trim()) throw new Error("Informe o nome do estabelecimento.");
        if (
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(business.slug.trim()) ||
          business.slug.trim().length < 3 ||
          business.slug.trim().length > 80
        )
          throw new Error(
            "Use um identificador de 3 a 80 caracteres, com letras minúsculas, números e hífens.",
          );
        if (business.slug.trim() !== organization.slug && !confirmSlugChange)
          throw new Error("Confirme a alteração do link público antes de salvar.");
        try {
          new Intl.DateTimeFormat("pt-BR", { timeZone: business.timezone.trim() }).format();
        } catch {
          throw new Error("Informe um fuso válido, como America/Sao_Paulo.");
        }
        const { data, error } = await getSupabase()
          .from("organizations")
          .update({
            name: business.name.trim(),
            ...(business.slug.trim() !== organization.slug ? { slug: business.slug.trim() } : {}),
            address: business.address.trim() || null,
            contact_phone: business.contact_phone.trim() || null,
            timezone: business.timezone.trim(),
          })
          .eq("id", organization.id)
          .eq("updated_at", version)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw { code: "40001" };
      } else {
        if (kind === "policies")
          for (const { key, min, max, label } of policies) {
            if (
              !numbers[key].trim() ||
              !Number.isInteger(Number(numbers[key])) ||
              Number(numbers[key]) < min ||
              Number(numbers[key]) > max
            )
              throw new Error(`${label}: use um inteiro entre ${min} e ${max}.`);
          }
        // Each editor writes only its own fields. Company and role are never editable.
        const payload =
          kind === "modes"
            ? draftModes
            : Object.fromEntries(
                policies
                  .filter(
                    ({ key }) =>
                      key !== "call_response_minutes" ||
                      Number(numbers[key]) !== settings.call_response_minutes,
                  )
                  .map(({ key }) => [key, Number(numbers[key])]),
              );
        const { data, error } = await getSupabase()
          .from("settings")
          .update(payload)
          .eq("organization_id", organization.id)
          .eq("updated_at", version)
          .select("organization_id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw { code: "40001" };
      }
    }, onSaved);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.pending) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {kind === "business"
              ? "Editar estabelecimento"
              : kind === "modes"
                ? "Editar modalidades"
                : "Editar políticas comerciais e operacionais"}
          </DialogTitle>
          <DialogDescription>
            {kind === "business"
              ? "Atualize os dados do estabelecimento. Alterar o identificador muda o endereço da página pública e invalida links e QR Codes antigos."
              : "Atualize as modalidades de atendimento ou as regras de agendamento e fila."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {kind === "business" ? (
            <>
              {(
                [
                  ["name", "Nome", 120],
                  ["slug", "Identificador do link público", 80],
                  ["address", "Endereço", 500],
                  ["contact_phone", "Telefone", 30],
                  ["timezone", "Fuso horário", 100],
                ] as const
              ).map(([key, label, max]) => (
                <div className="space-y-2" key={key}>
                  <Label htmlFor={`business-${key}`}>{label}</Label>
                  <Input
                    id={`business-${key}`}
                    required={key === "name" || key === "slug" || key === "timezone"}
                    maxLength={max}
                    value={business[key]}
                    disabled={action.pending}
                    onChange={(e) =>
                      setBusiness((current) => ({ ...current, [key]: e.target.value }))
                    }
                  />
                </div>
              ))}
              {business.slug.trim() !== organization.slug && (
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmSlugChange}
                    disabled={action.pending}
                    onChange={(e) => setConfirmSlugChange(e.target.checked)}
                  />
                  Entendo que o link público mudará e precisarei atualizar os links e QR Codes
                  divulgados.
                </label>
              )}
            </>
          ) : kind === "modes" ? (
            <fieldset disabled={action.pending} className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Modalidades</legend>
              {modes.map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={draftModes[key]}
                    onChange={(e) =>
                      setDraftModes((current) => ({ ...current, [key]: e.target.checked }))
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          ) : (
            <>
              {policies.map(({ key, label, min, max }) => (
                <div className="space-y-2" key={key}>
                  <Label htmlFor={`policy-${key}`}>{label}</Label>
                  <Input
                    id={`policy-${key}`}
                    type="number"
                    min={min}
                    max={max}
                    step={1}
                    required
                    value={numbers[key]}
                    disabled={action.pending}
                    onChange={(e) =>
                      setNumbers((current) => ({ ...current, [key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </>
          )}
          <SaveFeedback error={action.error} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Cancelar edição"
              title="Cancelar edição"
              disabled={action.pending}
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </Button>
            <Button
              type="submit"
              size="icon"
              aria-label={action.pending ? "Salvando alterações" : "Salvar alterações"}
              title={action.pending ? "Salvando alterações" : "Salvar alterações"}
              disabled={action.pending || !canManageCatalog}
            >
              {action.pending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Save aria-hidden="true" />
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
