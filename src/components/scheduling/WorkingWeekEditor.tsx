import { useState } from "react";
import { Copy, Plus, Trash2, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconButton } from "@/components/common/IconButton";
import { weekdays, normalizeTime, type WorkingInterval } from "@/lib/professional-schedule";
export function WorkingWeekEditor({
  intervals,
  canEdit,
  pending,
  onDirty,
  onSave,
}: {
  intervals: WorkingInterval[];
  canEdit: boolean;
  pending: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (week: WorkingInterval[]) => Promise<boolean>;
}) {
  const makeRows = () =>
    intervals.map((item) => ({
      ...item,
      start_time: normalizeTime(item.start_time),
      end_time: normalizeTime(item.end_time),
      key: crypto.randomUUID(),
    }));
  const [rows, setRows] = useState(makeRows);
  const [notice, setNotice] = useState("");
  function update(next: typeof rows) {
    setRows(next);
    onDirty(true);
    setNotice("");
  }
  function discard() {
    setRows(makeRows());
    onDirty(false);
    setNotice("Alterações descartadas.");
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(
          rows.map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time })),
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        Os horários seguem o fuso do estabelecimento. Um dia sem intervalos é folga. Separe manhã e
        tarde para reservar o intervalo de almoço.
      </p>
      {weekdays.map((day) => (
        <fieldset
          key={day.value}
          disabled={pending || !canEdit}
          className="rounded-[16px] border bg-card p-4"
        >
          <legend className="px-2 text-sm font-semibold">{day.label}</legend>
          <div className="space-y-3">
            {!rows.some((r) => r.weekday === day.value) && (
              <p className="text-sm text-muted-foreground">Folga / sem expediente</p>
            )}
            {rows
              .filter((r) => r.weekday === day.value)
              .map((row, index) => (
                <div key={row.key} className="flex flex-wrap items-center gap-2">
                  <label className="min-w-0 flex-1 text-xs">
                    Início
                    <Input
                      aria-label={`${day.label}, início ${index + 1}`}
                      placeholder="09:00"
                      maxLength={8}
                      value={row.start_time}
                      onChange={(e) =>
                        update(
                          rows.map((r) =>
                            r.key === row.key ? { ...r, start_time: e.target.value } : r,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="min-w-0 flex-1 text-xs">
                    Fim
                    <Input
                      aria-label={`${day.label}, fim ${index + 1}`}
                      placeholder="18:00"
                      maxLength={8}
                      value={row.end_time}
                      onChange={(e) =>
                        update(
                          rows.map((r) =>
                            r.key === row.key ? { ...r, end_time: e.target.value } : r,
                          ),
                        )
                      }
                    />
                  </label>
                  <IconButton
                    type="button"
                    className="mt-4"
                    icon={Trash2}
                    label={`Remover intervalo ${index + 1} de ${day.label.toLowerCase()}`}
                    onClick={() => update(rows.filter((r) => r.key !== row.key))}
                  />
                </div>
              ))}
          </div>
          {canEdit && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  update([
                    ...rows,
                    {
                      weekday: day.value,
                      start_time: "09:00",
                      end_time: "18:00",
                      key: crypto.randomUUID(),
                    },
                  ])
                }
              >
                <Plus aria-hidden="true" />
                Adicionar intervalo
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const source = rows.filter((r) => r.weekday === day.value);
                  const next = rows.filter(
                    (r) => r.weekday === day.value || r.weekday === 0 || r.weekday === 6,
                  );
                  for (const target of [1, 2, 3, 4, 5])
                    if (target !== day.value)
                      next.push(
                        ...source.map((r) => ({ ...r, weekday: target, key: crypto.randomUUID() })),
                      );
                  update(next);
                  setNotice(
                    "Os intervalos deste dia foram copiados para segunda a sexta. Revise e salve para aplicar.",
                  );
                }}
              >
                <Copy aria-hidden="true" />
                Repetir nos dias úteis
              </Button>
            </div>
          )}
        </fieldset>
      ))}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            <Save aria-hidden="true" />
            {pending ? "Salvando…" : "Salvar expediente semanal"}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={discard}>
            <Undo2 aria-hidden="true" />
            Descartar alterações
          </Button>
        </div>
      )}
    </form>
  );
}
