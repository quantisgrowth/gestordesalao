import { getSupabase } from "@/lib/supabase";
export type WorkingInterval = { weekday: number; start_time: string; end_time: string };
export type TimeBlock = {
  id: string;
  professional_id: string | null;
  start_at: string;
  end_at: string;
  reason: string | null;
};
export type ProfessionalSchedule = {
  revision: number;
  timezone: string;
  intervals: WorkingInterval[];
  blocks: TimeBlock[];
  blocks_total: number;
  events: { action: string; created_at: string; author: string }[];
};
export const weekdays = [
  { value: 1, label: "Segunda-feira" },
  { value: 2, label: "Terça-feira" },
  { value: 3, label: "Quarta-feira" },
  { value: 4, label: "Quinta-feira" },
  { value: 5, label: "Sexta-feira" },
  { value: 6, label: "Sábado" },
  { value: 0, label: "Domingo" },
];
export function timeSeconds(raw: string, allowMidnight = false) {
  if (
    !/^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/.test(raw) &&
    !(allowMidnight && /^24:00(:00)?$/.test(raw))
  )
    throw new Error("Use horários no formato HH:MM. O fim pode ser 24:00.");
  const [h, m, s] = raw.split(":").map(Number);
  return h! * 3600 + m! * 60 + (s ?? 0);
}
export function normalizeTime(raw: string) {
  return raw.endsWith(":00") && raw.length === 8 ? raw.slice(0, 5) : raw;
}
export function validateWorkingWeek(intervals: WorkingInterval[]) {
  if (intervals.length > 56) throw new Error("Use até 56 intervalos semanais.");
  const sorted = intervals
    .map((item) => {
      if (!Number.isInteger(item.weekday) || item.weekday < 0 || item.weekday > 6)
        throw new Error("Dia da semana inválido.");
      const start = timeSeconds(item.start_time);
      const end = timeSeconds(item.end_time, true);
      if (end <= start)
        throw new Error(
          "O fim deve ser depois do início, no mesmo dia. Divida turnos noturnos entre dois dias.",
        );
      return { ...item, start, end };
    })
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!,
      b = sorted[i]!;
    if (a.weekday === b.weekday && a.end > b.start)
      throw new Error("Há intervalos sobrepostos no mesmo dia.");
  }
  return sorted.map(({ weekday, start_time, end_time }) => ({
    weekday,
    start_time: normalizeTime(start_time),
    end_time: normalizeTime(end_time),
  }));
}
export function calendarDayOffset(day: string, offset: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Informe uma data válida.");
  const date = new Date(day + "T12:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day)
    throw new Error("Informe uma data válida.");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function localDateTimeInput(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
}
export function blockLocalRange(
  allDay: boolean,
  start: string,
  end: string,
  firstDay: string,
  lastDay: string,
) {
  if (allDay) {
    calendarDayOffset(firstDay, 0);
    calendarDayOffset(lastDay, 0);
    if (lastDay < firstDay) throw new Error("A data final deve ser igual ou posterior à inicial.");
    return { start: firstDay + "T00:00:00", end: calendarDayOffset(lastDay, 1) + "T00:00:00" };
  }
  if (!start || !end || end <= start) throw new Error("Informe um término depois do início.");
  return { start, end };
}
export function scheduleError(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (["PGRST202", "42883", "42P01"].includes(e?.code ?? ""))
    return "O módulo de horários ainda precisa ser ativado pelo administrador neste ambiente.";
  if (e?.code === "40001")
    return "Os horários foram alterados em outra sessão. Atualize a página e confira os dados antes de reenviar.";
  if (e?.code === "42501")
    return "Seu perfil não permite esta operação para o profissional selecionado.";
  if (["22023", "P0001"].includes(e?.code ?? ""))
    return e.message || "Confira os horários e os agendamentos existentes.";
  if (["23514", "23P01", "23505"].includes(e?.code ?? ""))
    return "O período conflita com outro registro ou com uma regra do estabelecimento. Atualize e confira os horários.";
  if (error instanceof Error && !e.code) return error.message;
  return "Não foi possível confirmar a operação. Atualize os dados antes de tentar novamente.";
}
export async function scheduleRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  if (data === null) throw new Error("A operação não foi confirmada pelo servidor.");
  return data as T;
}
