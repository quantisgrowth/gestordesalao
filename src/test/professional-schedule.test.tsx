import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkingWeekEditor } from "@/components/scheduling/WorkingWeekEditor";
import { TimeBlockEditor } from "@/components/scheduling/TimeBlockEditor";
import { ScheduleEditor } from "@/routes/app.horarios";
import {
  blockLocalRange,
  calendarDayOffset,
  localDateTimeInput,
  scheduleError,
  validateWorkingWeek,
  type ProfessionalSchedule,
} from "@/lib/professional-schedule";
const state = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: unknown) => config }));
vi.mock("@/lib/supabase", () => ({ getSupabase: () => ({ rpc: state.rpc }) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const intervals = [
  { weekday: 1, start_time: "09:00:00", end_time: "12:00:00" },
  { weekday: 1, start_time: "13:00:00", end_time: "18:00:00" },
];
const data: ProfessionalSchedule = {
  revision: 7,
  timezone: "America/Sao_Paulo",
  intervals,
  blocks: [],
  blocks_total: 0,
  events: [],
};
function editor(canEdit = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ScheduleEditor
        data={data}
        organizationId="org-a"
        professionalId="pro-a"
        canEdit={canEdit}
        onDirty={vi.fn()}
        onBusy={vi.fn()}
      />
    </QueryClientProvider>,
  );
}
describe("scheduling rules", () => {
  it("accepts lunch split and adjacent periods but rejects overlap and overnight", () => {
    expect(validateWorkingWeek(intervals)).toHaveLength(2);
    expect(() =>
      validateWorkingWeek([...intervals, { weekday: 1, start_time: "11:59", end_time: "13:01" }]),
    ).toThrow(/sobrepostos/);
    expect(
      validateWorkingWeek([{ weekday: 0, start_time: "23:00", end_time: "24:00" }]),
    ).toHaveLength(1);
    expect(() =>
      validateWorkingWeek([{ weekday: 0, start_time: "23:00", end_time: "01:00" }]),
    ).toThrow(/noturnos/);
    expect(() =>
      validateWorkingWeek([{ weekday: 7, start_time: "09:00", end_time: "10:00" }]),
    ).toThrow(/Dia/);
  });
  it("converts whole-day inclusive ranges using calendar days", () => {
    expect(blockLocalRange(true, "", "", "2027-12-31", "2027-12-31")).toEqual({
      start: "2027-12-31T00:00:00",
      end: "2028-01-01T00:00:00",
    });
    expect(calendarDayOffset("2028-02-28", 1)).toBe("2028-02-29");
    expect(() => calendarDayOffset("2027-02-29", 1)).toThrow();
    expect(() => blockLocalRange(true, "", "", "2027-02-02", "2027-02-01")).toThrow();
    expect(() => blockLocalRange(false, "2027-01-01T10:00", "2027-01-01T09:00", "", "")).toThrow();
  });
  it("uses organization timezone rather than workstation timezone", () => {
    expect(localDateTimeInput("2027-01-02T02:30:00Z", "America/Sao_Paulo")).toBe(
      "2027-01-01T23:30:00",
    );
    expect(localDateTimeInput("2027-01-02T02:30:00Z", "Asia/Tokyo")).toBe("2027-01-02T11:30:00");
  });
  it("explains activation and stale revision errors", () => {
    expect(scheduleError({ code: "PGRST202" })).toMatch(/ativado/);
    expect(scheduleError({ code: "40001" })).toMatch(/outra sessão/);
  });
});
describe("schedule forms", () => {
  it("copies the selected day without saving automatically, then discards", () => {
    const save = vi.fn().mockResolvedValue(true),
      dirty = vi.fn();
    render(
      <WorkingWeekEditor
        intervals={intervals}
        canEdit
        pending={false}
        onDirty={dirty}
        onSave={save}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Repetir nos dias úteis/ })[0]!);
    expect(screen.getByLabelText("Sexta-feira, início 1")).toHaveValue("09:00");
    expect(screen.getByLabelText("Sexta-feira, início 2")).toHaveValue("13:00");
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Descartar/ }));
    expect(screen.queryByLabelText("Sexta-feira, início 1")).not.toBeInTheDocument();
    expect(dirty).toHaveBeenLastCalledWith(false);
  });
  it("saves only selected company/professional with the version originally read", async () => {
    state.rpc.mockResolvedValue({ data: 8, error: null });
    editor();
    fireEvent.change(screen.getByLabelText("Segunda-feira, início 1"), {
      target: { value: "08:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar expediente/ }));
    await waitFor(() =>
      expect(state.rpc).toHaveBeenCalledWith("gs_save_working_week", {
        p_organization_id: "org-a",
        p_professional_id: "pro-a",
        p_expected_revision: 7,
        p_intervals: [
          { weekday: 1, start_time: "08:00", end_time: "12:00" },
          { weekday: 1, start_time: "13:00", end_time: "18:00" },
        ],
      }),
    );
    expect(await screen.findByText("Expediente salvo.")).toBeInTheDocument();
  });
  it("preserves the draft on a server conflict", async () => {
    state.rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "Há uma reserva ativa neste período." },
    });
    editor();
    fireEvent.change(screen.getByLabelText("Segunda-feira, início 1"), {
      target: { value: "10:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar expediente/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("reserva ativa");
    expect(screen.getByLabelText("Segunda-feira, início 1")).toHaveValue("10:00");
    expect(screen.queryByText("Expediente salvo.")).not.toBeInTheDocument();
  });
  it("rejects overlapping input before sending and offers read-only access", async () => {
    editor();
    fireEvent.change(screen.getByLabelText("Segunda-feira, fim 1"), { target: { value: "14:00" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar expediente/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("sobrepostos");
    expect(state.rpc).not.toHaveBeenCalled();
    cleanup();
    editor(false);
    expect(screen.getByLabelText("Segunda-feira, início 1")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Salvar expediente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Adicionar bloqueio" })).not.toBeInTheDocument();
  });
  it("prevents double submission while the server is pending", async () => {
    let resolve!: (value: unknown) => void;
    state.rpc.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    editor();
    const button = screen.getByRole("button", { name: /Salvar expediente/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    resolve({ data: 8, error: null });
    await screen.findByText("Expediente salvo.");
  });
  it("edits a block in the business timezone and retains its ID", async () => {
    const save = vi.fn().mockResolvedValue(false);
    render(
      <TimeBlockEditor
        initial={{
          id: "block-1",
          professional_id: "pro-a",
          start_at: "2027-01-05T12:00:00Z",
          end_at: "2027-01-05T13:00:00Z",
          reason: "Consulta",
        }}
        timezone="America/Sao_Paulo"
        pending={false}
        error=""
        onClose={vi.fn()}
        onSave={save}
      />,
    );
    expect(screen.getByLabelText("Início do bloqueio")).toHaveValue("2027-01-05T09:00");
    fireEvent.click(screen.getByRole("button", { name: /Salvar bloqueio/ }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        id: "block-1",
        start: "2027-01-05T09:00:00",
        end: "2027-01-05T10:00:00",
        reason: "Consulta",
      }),
    );
  });
  it("does not allow blocking changes while the weekly draft is dirty", () => {
    editor();
    fireEvent.change(screen.getByLabelText("Segunda-feira, início 1"), {
      target: { value: "08:00" },
    });
    expect(screen.getByRole("button", { name: "Adicionar bloqueio" })).toBeDisabled();
  });
});
