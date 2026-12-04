import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Save,
  Upload,
  RotateCcw,
  History,
  Smartphone,
  Monitor,
  Trash2,
  Settings2,
  LoaderCircle,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/common/Panel";
import { SaveFeedback } from "@/components/common/SaveFeedback";
import { BrandPreview } from "./BrandPreview";
import { BrandPlanEditor } from "./BrandPlanEditor";
import {
  brandingRpc,
  brandingError,
  serializeBrand,
  validateBrand,
  prepareBrandImage,
  isRasterData,
  featureLabels,
  type BrandingState,
  type ResolvedBrand,
  type BrandFeatures,
} from "@/lib/branding";

export function BrandEditorScreen({
  organizationId,
  name,
  plan,
  admin = false,
}: {
  organizationId: string;
  name: string;
  plan?: string | null;
  admin?: boolean;
}) {
  const { session } = useAuth();
  const cache = useQueryClient();
  const [message, setMessage] = useState("");
  const queryKey = ["brand-editor", session?.user.id, organizationId];
  const query = useQuery({
    queryKey,
    queryFn: () =>
      brandingRpc<BrandingState>("gs_get_branding", { p_organization_id: organizationId }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.isPending)
    return (
      <p role="status" className="rounded-2xl border bg-card p-6">
        Carregando marca e permissões…
      </p>
    );
  if (query.isError)
    return (
      <Panel title="Personalização indisponível">
        <SaveFeedback error={brandingError(query.error)} />
        <Button className="mt-4" onClick={() => void query.refetch()}>
          Tentar novamente
        </Button>
      </Panel>
    );
  return (
    <>
      <SaveFeedback message={message} />
      <BrandEditor
        key={`${organizationId}:${query.data.revision}`}
        organizationId={organizationId}
        name={name}
        plan={plan ?? null}
        admin={admin}
        state={query.data}
        onSaved={(next, text) => {
          cache.setQueryData(queryKey, next);
          setMessage(text);
          void cache.invalidateQueries({ queryKey: ["published-brand"] });
        }}
      />
    </>
  );
}

function BrandEditor({
  organizationId,
  name,
  plan,
  admin,
  state,
  onSaved,
}: {
  organizationId: string;
  name: string;
  plan: string | null;
  admin: boolean;
  state: BrandingState;
  onSaved: (next: BrandingState, text: string) => void;
}) {
  const [draft, setDraft] = useState<ResolvedBrand>({ ...state.draft });
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(true);
  const [plansOpen, setPlansOpen] = useState(false);
  const canEdit = state.can_edit;
  const dirty =
    JSON.stringify(serializeBrand(draft)) !== JSON.stringify(serializeBrand(state.draft));
  const can = (feature: keyof BrandFeatures) => canEdit && (admin || state.features[feature]);
  function change<K extends keyof ResolvedBrand>(key: K, value: ResolvedBrand[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  async function command(action: string, versionId?: string) {
    if (busy.current || !canEdit) return;
    if (action === "publish" && dirty) {
      setError("Salve o rascunho antes de publicar.");
      return;
    }
    if (
      action === "restore_default" &&
      !window.confirm(
        "Publicar a identidade padrão e substituir o rascunho atual? A versão anterior ficará no histórico.",
      )
    )
      return;
    if (
      action === "restore_version" &&
      dirty &&
      !window.confirm("Substituir as alterações não salvas por esta versão?")
    )
      return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      if (action === "save_draft") validateBrand(serializeBrand(draft));
      const next = await brandingRpc<BrandingState>("gs_branding_action", {
        p_organization_id: organizationId,
        p_action: action,
        p_payload: action === "save_draft" ? serializeBrand(draft) : null,
        p_expected_revision: state.revision,
        p_version_id: versionId ?? null,
      });
      onSaved(
        next,
        action === "publish"
          ? "Marca publicada. Os acessos passam a usar a nova versão após a atualização dos dados."
          : action === "save_draft"
            ? "Rascunho salvo. A marca publicada permanece igual."
            : action === "restore_version"
              ? "Versão carregada como rascunho. Revise e publique quando desejar."
              : "Identidade padrão publicada. A versão anterior foi preservada.",
      );
    } catch (e) {
      setError(brandingError(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function upload(file: File, slot: "logo" | "logo_dark" | "icon" | "cover") {
    if (busy.current || !can(slot === "cover" ? "page" : "identity")) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const image = await prepareBrandImage(file, slot);
      const result = await brandingRpc<{ asset_id: string; data_url: string }>(
        "gs_upload_brand_asset",
        { p_organization_id: organizationId, p_mime: image.mime, p_base64: image.base64 },
      );
      setDraft((current) => ({
        ...current,
        [`${slot}_id`]: result.asset_id,
        [`${slot}_data`]: result.data_url,
      }));
    } catch (e) {
      setError(brandingError(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function setAccess() {
    if (busy.current || dirty) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const next = await brandingRpc<BrandingState>("gs_set_brand_access", {
        p_organization_id: organizationId,
        p_allowed: !state.manager_can_edit,
        p_expected_revision: state.revision,
      });
      onSaved(next, "Permissão de personalização atualizada.");
    } catch (e) {
      setError(brandingError(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <div className="space-y-6">
      <Panel title="Liberações e publicação">
        <p className="text-sm text-muted-foreground">
          {state.published_version_id
            ? "Há uma versão publicada. Alterações só entram no ar quando você publicar."
            : "Nenhuma versão própria publicada. O estabelecimento usa a identidade padrão."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {Object.entries(featureLabels).map(([key, label]) => (
            <span
              key={key}
              className={`rounded-full border px-3 py-1 text-xs ${state.features[key as keyof BrandFeatures] ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
            >
              {label}: {state.features[key as keyof BrandFeatures] ? "liberado" : "não liberado"}
            </span>
          ))}
        </div>
        {admin ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => void setAccess()} disabled={pending || dirty}>
              {state.manager_can_edit
                ? "Bloquear edição pelo gestor"
                : "Liberar edição para proprietário e gestor"}
            </Button>
            {plan && (
              <Button
                variant="outline"
                onClick={() => setPlansOpen(true)}
                disabled={pending || dirty}
              >
                <Settings2 aria-hidden="true" /> Recursos do plano {plan}
              </Button>
            )}
            <p className="w-full text-xs text-muted-foreground">
              A liberação ao gestor não altera os recursos do plano. O ADMIN pode preparar
              rascunhos; a aplicação pública respeita os recursos contratados.
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm">
            {canEdit
              ? "Você pode editar os recursos liberados no plano."
              : "A edição ainda não foi liberada para os gestores desta empresa."}
          </p>
        )}
        <a
          href={`/entrar/${encodeURIComponent(state.published?.slug ?? "")}`}
          className="mt-4 inline-block text-sm text-primary underline"
        >
          Entrada personalizada do estabelecimento
        </a>
      </Panel>
      <SaveFeedback error={error} />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Panel title="Identidade">
            <fieldset disabled={pending || !can("identity")} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="brand-name">Nome de exibição</Label>
                <Input
                  id="brand-name"
                  maxLength={120}
                  value={draft.display_name}
                  placeholder={name}
                  onChange={(e) => change("display_name", e.target.value)}
                />
              </div>
              {(
                [
                  ["logo", "Logo principal"],
                  ["logo_dark", "Logo para fundo escuro"],
                  ["icon", "Ícone do aplicativo"],
                ] as const
              ).map(([slot, label]) => (
                <ImageField
                  key={slot}
                  slot={slot}
                  label={label}
                  value={draft[`${slot}_data`] ?? null}
                  disabled={pending || !can("identity")}
                  onUpload={(file) => void upload(file, slot)}
                  onRemove={() =>
                    setDraft((current) => ({
                      ...current,
                      [`${slot}_id`]: null,
                      [`${slot}_data`]: null,
                    }))
                  }
                />
              ))}
            </fieldset>
          </Panel>
          <Panel title="Cores e tipografia">
            <fieldset disabled={pending || !can("theme")} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="brand-color">Cor principal (hexadecimal)</Label>
                <Input
                  id="brand-color"
                  value={draft.primary_color}
                  maxLength={7}
                  onChange={(e) => change("primary_color", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Use uma cor escura para manter textos e botões legíveis sobre o fundo claro.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="brand-font">Tipografia</Label>
                <select
                  id="brand-font"
                  value={draft.typography}
                  className="w-full rounded-[14px] border bg-card px-3"
                  onChange={(e) => change("typography", e.target.value as "editorial" | "system")}
                >
                  <option value="editorial">Editorial — Source Serif 4 + Archivo</option>
                  <option value="system">Fonte de sistema</option>
                </select>
              </div>
            </fieldset>
          </Panel>
          <Panel title="Página pública e contatos">
            <fieldset disabled={pending || !can("page")} className="space-y-4">
              <ImageField
                slot="cover"
                label="Capa do estabelecimento"
                value={draft.cover_data ?? null}
                disabled={pending || !can("page")}
                onUpload={(file) => void upload(file, "cover")}
                onRemove={() =>
                  setDraft((current) => ({ ...current, cover_id: null, cover_data: null }))
                }
              />
              <div className="space-y-2">
                <Label htmlFor="brand-description">Apresentação</Label>
                <Textarea
                  id="brand-description"
                  value={draft.description}
                  maxLength={1000}
                  onChange={(e) => change("description", e.target.value)}
                />
              </div>
              {(
                [
                  ["contact_phone", "Telefone", 30],
                  ["website", "Site (HTTPS)", 500],
                  ["instagram", "Instagram (link HTTPS)", 500],
                ] as const
              ).map(([key, label, max]) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={`brand-${key}`}>{label}</Label>
                  <Input
                    id={`brand-${key}`}
                    value={draft[key]}
                    maxLength={max}
                    onChange={(e) => change(key, e.target.value)}
                  />
                </div>
              ))}
            </fieldset>
          </Panel>
          <Panel title="Assinatura da plataforma">
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={draft.hide_platform}
                disabled={pending || !can("hide_platform")}
                onChange={(e) => change("hide_platform", e.target.checked)}
              />
              Remover a assinatura “Gestor de Salão” da experiência da empresa
            </label>
          </Panel>
        </div>
        <div className="space-y-5 xl:sticky xl:top-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Prévia do rascunho</h2>
            <div className="flex gap-2">
              <Button
                variant={mobile ? "default" : "outline"}
                size="icon"
                aria-label="Prévia no celular"
                title="Prévia no celular"
                onClick={() => setMobile(true)}
              >
                <Smartphone aria-hidden="true" />
              </Button>
              <Button
                variant={mobile ? "outline" : "default"}
                size="icon"
                aria-label="Prévia no computador"
                title="Prévia no computador"
                onClick={() => setMobile(false)}
              >
                <Monitor aria-hidden="true" />
              </Button>
            </div>
          </div>
          <BrandPreview
            organizationId={organizationId}
            name={name}
            config={draft}
            mobile={mobile}
          />
          <p className="text-xs text-muted-foreground">
            A prévia mostra o rascunho. Recursos não liberados no plano não serão aplicados à
            experiência publicada.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => void command("save_draft")}
              disabled={pending || !canEdit || !dirty}
            >
              <Save aria-hidden="true" /> Salvar rascunho
            </Button>
            <Button
              variant="outline"
              onClick={() => void command("publish")}
              disabled={pending || !canEdit || dirty}
            >
              <Upload aria-hidden="true" /> Publicar marca
            </Button>
            <Button
              variant="outline"
              onClick={() => void command("restore_default")}
              disabled={pending || !canEdit}
            >
              <RotateCcw aria-hidden="true" /> Publicar padrão
            </Button>
          </div>
          {pending && (
            <p role="status" className="flex items-center gap-2 text-sm">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Confirmando operação…
            </p>
          )}
          {dirty && (
            <p className="text-sm text-warning">
              Há alterações não salvas. Salve o rascunho antes de publicar ou mudar permissões.
            </p>
          )}
        </div>
      </div>
      <Panel title="Versões publicadas">
        {!state.versions.length && (
          <p className="text-sm text-muted-foreground">Nenhuma versão publicada.</p>
        )}
        <ul className="divide-y">
          {state.versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <span>
                Versão {version.version_number}
                {state.published_version_id === version.id ? " · atual" : ""}
                <span className="block text-xs text-muted-foreground">
                  {new Date(version.created_at).toLocaleString("pt-BR")} · {version.author}
                </span>
              </span>
              <Button
                variant="outline"
                onClick={() => void command("restore_version", version.id)}
                disabled={pending || !canEdit}
              >
                <History aria-hidden="true" /> Carregar como rascunho
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Histórico de alterações">
        <ul className="space-y-2 text-sm">
          {state.events.map((event, index) => (
            <li key={`${event.created_at}:${index}`}>
              <span className="font-medium">{eventLabels[event.action] ?? event.action}</span> ·{" "}
              {event.author}
              <span className="block text-xs text-muted-foreground">
                {new Date(event.created_at).toLocaleString("pt-BR")}
              </span>
            </li>
          ))}
        </ul>
        {!state.events.length && (
          <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p>
        )}
      </Panel>
      {plansOpen && plan && (
        <BrandPlanEditor
          planCode={plan}
          onClose={() => setPlansOpen(false)}
          onSaved={(next) => {
            setPlansOpen(false);
            onSaved(
              next,
              "Recursos do plano atualizados. A alteração vale para todas as empresas deste plano.",
            );
          }}
          organizationId={organizationId}
        />
      )}
    </div>
  );
}
const eventLabels: Record<string, string> = {
  save_draft: "Rascunho salvo",
  publish: "Marca publicada",
  restore_default: "Padrão publicado",
  restore_version: "Versão restaurada para rascunho",
  set_access: "Permissão alterada",
  upload_asset: "Imagem enviada",
};
function ImageField({
  slot,
  label,
  value,
  disabled,
  onUpload,
  onRemove,
}: {
  slot: string;
  label: string;
  value?: string | null;
  disabled: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={`brand-image-${slot}`}>{label}</Label>
      {isRasterData(value) && (
        <div className="flex items-center gap-3 rounded-xl border p-3">
          <img
            src={value}
            alt={label}
            className={`max-h-24 max-w-[200px] object-contain ${slot === "logo_dark" ? "rounded-lg bg-sidebar p-2" : ""}`}
          />
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Remover ${label.toLowerCase()}`}
            title={`Remover ${label.toLowerCase()}`}
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      )}
      <Input
        id={`brand-image-${slot}`}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="h-auto min-h-12 py-3"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = "";
        }}
      />
      <p className="text-xs text-muted-foreground">
        PNG, JPEG ou WebP até 5 MB. A imagem será otimizada; salve o rascunho após o envio.
      </p>
    </div>
  );
}
