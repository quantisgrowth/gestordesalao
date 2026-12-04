import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Plus, Pencil, Trash2, RefreshCw } from "lucide-react";
import { useOrganization } from "@/components/layout/OrganizationProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { PageHeader } from "@/components/common/PageHeader";
import { Panel } from "@/components/common/Panel";
import { EmptyState } from "@/components/common/EmptyState";
import { SaveFeedback } from "@/components/common/SaveFeedback";
import { IconButton } from "@/components/common/IconButton";
import { Input } from "@/components/ui/input";
import { WorkingWeekEditor } from "@/components/scheduling/WorkingWeekEditor";
import { TimeBlockEditor } from "@/components/scheduling/TimeBlockEditor";
import { localDay } from "@/data/organization";
import {
  calendarDayOffset,
  scheduleRpc,
  scheduleError,
  validateWorkingWeek,
  type ProfessionalSchedule,
  type TimeBlock,
  type WorkingInterval,
} from "@/lib/professional-schedule";
import { pageHead } from "@/lib/seo";
export const Route = createFileRoute("/app/horarios")({
  validateSearch: (search: Record<string, unknown>): { profissional?: string } =>
    typeof search["profissional"] === "string" ? { profissional: search["profissional"] } : {},
  head: () => pageHead("Horários e bloqueios", "Expediente e ausências da equipe."),
  component: Schedules,
});
function Schedules() {
  const { organization, allProfessionals, canManageCatalog } = useOrganization();
  const { session } = useAuth();
  const search = Route.useSearch();
  const [selected, setSelected] = useState(
    search["profissional"] ??
      allProfessionals.find((p) => p.active)?.id ??
      allProfessionals[0]?.id ??
      "",
  );
  const pro = allProfessionals.find((p) => p.id === selected);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(() => localDay(new Date(), organization.timezone));
  const [to, setTo] = useState(() => calendarDayOffset(from, 90));
  const valid = Boolean(
    from && to && to >= from && Date.parse(to) - Date.parse(from) <= 366 * 86400000,
  );
  const query = useQuery({
    queryKey: ["professional-schedule", session?.user.id, organization.id, selected, from, to],
    enabled: Boolean(pro) && valid,
    queryFn: () =>
      scheduleRpc<ProfessionalSchedule>("gs_get_professional_schedule", {
        p_organization_id: organization.id,
        p_professional_id: selected,
        p_from: from,
        p_to: to,
      }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <>
      <PageHeader
        title="Horários e bloqueios"
        description={`Expediente e ausências da equipe · ${organization.timezone}`}
      />
      {!allProfessionals.length ? (
        <EmptyState
          title="Cadastre um profissional primeiro."
          description="O expediente será definido individualmente para cada pessoa da equipe."
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end gap-3">
            <label className="space-y-2 text-sm">
              Profissional
              <select
                aria-label="Profissional"
                className="block min-h-11 rounded-md border bg-card px-3"
                value={selected}
                disabled={dirty || busy}
                onChange={(e) => setSelected(e.target.value)}
              >
                {allProfessionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.active ? "" : " (inativo)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-2 text-sm">
              Bloqueios de
              <Input
                aria-label="Bloqueios de"
                type="date"
                value={from}
                disabled={dirty || busy}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="space-y-2 text-sm">
              Até
              <Input
                aria-label="Bloqueios até"
                type="date"
                value={to}
                disabled={dirty || busy}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <IconButton
              icon={RefreshCw}
              label="Atualizar horários"
              variant="outline"
              disabled={dirty || busy || query.isFetching}
              onClick={() => void query.refetch()}
            />
          </div>
          {dirty && (
            <p className="mb-4 text-sm text-muted-foreground">
              Salve ou descarte o expediente antes de trocar o profissional, o período ou editar
              bloqueios.
            </p>
          )}
          {!valid ? (
            <SaveFeedback error="Selecione um período válido de até 366 dias." />
          ) : !pro ? (
            <SaveFeedback error="Profissional indisponível nesta empresa." />
          ) : query.data ? (
            <>
              {query.isError && (
                <SaveFeedback error="Não foi possível atualizar a consulta. Os dados abaixo são da última leitura; atualize antes de editar." />
              )}
              <ScheduleEditor
                key={`${organization.id}:${selected}:${from}:${to}`}
                data={query.data}
                organizationId={organization.id}
                professionalId={selected}
                canEdit={canManageCatalog && pro.active && !query.isError && !query.isFetching}
                onDirty={setDirty}
                onBusy={setBusy}
              />
            </>
          ) : query.isError ? (
            <SaveFeedback error={scheduleError(query.error)} />
          ) : (
            <p role="status">Carregando horários…</p>
          )}
        </>
      )}
    </>
  );
}
export function ScheduleEditor({
  data,
  organizationId,
  professionalId,
  canEdit,
  onDirty,
  onBusy,
}: {
  data: ProfessionalSchedule;
  organizationId: string;
  professionalId: string;
  canEdit: boolean;
  onDirty: (v: boolean) => void;
  onBusy: (v: boolean) => void;
}) {
  const cache = useQueryClient();
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editor, setEditor] = useState<{ block: TimeBlock | null } | null>(null);
  const args = {
    p_organization_id: organizationId,
    p_professional_id: professionalId,
    p_expected_revision: data.revision,
  };
  function markDirty(v: boolean) {
    setDirty(v);
    onDirty(v);
  }
  async function mutate(name: string, extra: Record<string, unknown>, success: string) {
    if (lock.current || !canEdit) return false;
    lock.current = true;
    setPending(true);
    onBusy(true);
    setError("");
    setMessage("");
    try {
      await scheduleRpc(name, { ...args, ...extra });
      markDirty(false);
      setEditor(null);
      setMessage(success);
      await cache.invalidateQueries({ queryKey: ["professional-schedule"] });
      return true;
    } catch (e) {
      setError(scheduleError(e));
      return false;
    } finally {
      lock.current = false;
      setPending(false);
      onBusy(false);
    }
  }
  async function saveWeek(week: WorkingInterval[]) {
    try {
      return await mutate(
        "gs_save_working_week",
        { p_intervals: validateWorkingWeek(week) },
        "Expediente salvo.",
      );
    } catch (e) {
      setError(scheduleError(e));
      return false;
    }
  }
  const date = (value: string) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: data.timezone,
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  const actionLabels: Record<string, string> = {
    working_hours_insert: "Intervalo adicionado",
    working_hours_update: "Expediente alterado",
    working_hours_delete: "Intervalo removido",
    time_blocks_insert: "Bloqueio criado",
    time_blocks_update: "Bloqueio alterado",
    time_blocks_delete: "Bloqueio removido",
  };
  return (
    <div className="space-y-5">
      <SaveFeedback error={editor ? "" : error} message={message} />
      {!canEdit && (
        <p className="text-sm text-muted-foreground">
          Consulta do expediente. A edição exige um profissional ativo e perfil de proprietário ou
          gestor.
        </p>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Expediente semanal">
          <WorkingWeekEditor
            key={data.revision}
            intervals={data.intervals}
            canEdit={canEdit}
            pending={pending}
            onDirty={markDirty}
            onSave={saveWeek}
          />
        </Panel>
        <div className="space-y-5">
          <Panel
            title="Bloqueios e ausências"
            action={
              canEdit && (
                <IconButton
                  icon={Plus}
                  label="Adicionar bloqueio"
                  variant="outline"
                  disabled={pending || dirty}
                  onClick={() => {
                    setError("");
                    setEditor({ block: null });
                  }}
                />
              )
            }
          >
            <p className="mb-4 text-sm text-muted-foreground">
              Bloqueios impedem novas reservas. Alterações que conflitem com reservas ativas são
              recusadas.
            </p>
            {!data.blocks.length ? (
              <p className="rounded-xl bg-muted p-4 text-sm">
                Nenhum bloqueio no período selecionado.
              </p>
            ) : (
              <ul className="space-y-3">
                {data.blocks.map((b) => (
                  <li key={b.id} className="rounded-xl border p-4">
                    <p className="font-medium">{b.reason || "Indisponibilidade"}</p>
                    <p className="mt-1 text-sm">
                      {date(b.start_at)} até {date(b.end_at)}
                    </p>
                    {b.professional_id === null ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Todo o estabelecimento · consulta
                      </p>
                    ) : (
                      canEdit && (
                        <div className="mt-3 flex gap-2">
                          <IconButton
                            icon={Pencil}
                            label={`Editar bloqueio ${b.reason ?? ""}`}
                            disabled={pending || dirty}
                            onClick={() => {
                              setError("");
                              setEditor({ block: b });
                            }}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Remover bloqueio ${b.reason ?? ""}`}
                            disabled={pending || dirty}
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Remover este bloqueio? A ação será registrada no histórico.",
                                )
                              )
                                void mutate(
                                  "gs_delete_time_block",
                                  { p_id: b.id },
                                  "Bloqueio removido.",
                                );
                            }}
                          />
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data.blocks_total > data.blocks.length && (
              <p className="mt-4 text-sm">
                Exibindo {data.blocks.length} de {data.blocks_total} bloqueios. Reduza o período da
                consulta.
              </p>
            )}
          </Panel>
          {!!data.events.length && (
            <Panel title="Alterações recentes">
              <ul className="space-y-3 text-sm">
                {data.events.map((e, i) => (
                  <li key={i}>
                    <p>{actionLabels[e.action] ?? "Horários atualizados"}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.author} · {date(e.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-sm text-muted-foreground">
            <Clock className="mr-1 inline h-4 w-4" aria-hidden="true" />O expediente se repete
            semanalmente. Para uma ausência em uma data específica, crie um bloqueio.
          </p>
        </div>
      </div>
      {editor && (
        <TimeBlockEditor
          initial={editor.block}
          timezone={data.timezone}
          pending={pending}
          error={error}
          onClose={() => {
            setEditor(null);
            setError("");
          }}
          onSave={(values) =>
            mutate(
              "gs_save_time_block",
              {
                p_id: values.id,
                p_start_local: values.start,
                p_end_local: values.end,
                p_reason: values.reason,
              },
              "Bloqueio salvo.",
            )
          }
        />
      )}
    </div>
  );
}
