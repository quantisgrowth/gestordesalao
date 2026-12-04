import { useState } from "react";
import { CalendarDays, Save, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SaveFeedback } from "@/components/common/SaveFeedback";
import { localDay } from "@/data/organization";
import {
  localDateTimeInput,
  calendarDayOffset,
  blockLocalRange,
  type TimeBlock,
} from "@/lib/professional-schedule";
export function TimeBlockEditor({
  initial,
  timezone,
  pending,
  error,
  onClose,
  onSave,
}: {
  initial: TimeBlock | null;
  timezone: string;
  pending: boolean;
  error: string;
  onClose: () => void;
  onSave: (args: { id: string; start: string; end: string; reason: string }) => Promise<boolean>;
}) {
  const [id] = useState(initial?.id ?? crypto.randomUUID());
  const tomorrow = calendarDayOffset(localDay(new Date(), timezone), 1);
  const [start, setStart] = useState(
    initial ? localDateTimeInput(initial.start_at, timezone) : tomorrow + "T09:00:00",
  );
  const [end, setEnd] = useState(
    initial ? localDateTimeInput(initial.end_at, timezone) : tomorrow + "T10:00:00",
  );
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [allDay, setAllDay] = useState(false);
  const [firstDay, setFirstDay] = useState(start.slice(0, 10));
  const [lastDay, setLastDay] = useState(
    initial && end.endsWith("T00:00:00")
      ? calendarDayOffset(end.slice(0, 10), -1)
      : end.slice(0, 10),
  );
  const [validation, setValidation] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Editar bloqueio" : "Novo bloqueio"}</DialogTitle>
          <DialogDescription>
            Use férias, folgas, pausas ou ausências. Fuso do estabelecimento: {timezone}. Reservas
            em conflito precisam ser tratadas antes de salvar.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            setValidation("");
            try {
              const range = blockLocalRange(allDay, start, end, firstDay, lastDay);
              if (!reason.trim()) throw new Error("Informe o motivo do bloqueio.");
              void onSave({ id, ...range, reason: reason.trim() });
            } catch (e) {
              setValidation((e as Error).message);
            }
          }}
        >
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={allDay}
              disabled={pending}
              onChange={(e) => setAllDay(e.target.checked)}
            />
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Dias inteiros
          </label>
          {allDay ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="block-first">Primeiro dia</Label>
                <Input
                  id="block-first"
                  type="date"
                  required
                  value={firstDay}
                  disabled={pending}
                  onChange={(e) => setFirstDay(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="block-last">Último dia (inclusive)</Label>
                <Input
                  id="block-last"
                  type="date"
                  required
                  value={lastDay}
                  disabled={pending}
                  onChange={(e) => setLastDay(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="block-start">Início do bloqueio</Label>
                <Input
                  id="block-start"
                  type="datetime-local"
                  step={1}
                  required
                  value={start}
                  disabled={pending}
                  onChange={(e) => setStart(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="block-end">Fim do bloqueio</Label>
                <Input
                  id="block-end"
                  type="datetime-local"
                  step={1}
                  required
                  value={end}
                  disabled={pending}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor="block-reason">Motivo</Label>
            <Input
              id="block-reason"
              value={reason}
              maxLength={300}
              required
              disabled={pending}
              placeholder="Ex.: férias, folga ou compromisso"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <SaveFeedback error={validation || error} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Cancelar bloqueio"
              title="Cancelar bloqueio"
              disabled={pending}
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </Button>
            <Button type="submit" disabled={pending}>
              <Save aria-hidden="true" />
              {pending ? "Salvando…" : "Salvar bloqueio"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
