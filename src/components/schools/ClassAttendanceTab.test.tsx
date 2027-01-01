import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { fakeRpcs, resetFakeSupabase, resetTable, respondToRpc, respondToTable } from "@/test/fake-supabase";
import { classRow, enrollmentRow, lessonRow } from "@/test/schools-fixture";
import { requestLeave } from "@/lib/navigation/leave-guard";
import { attendanceDraftKey } from "@/lib/schools/attendance-drafts";
import type { ClassDetailRow, EnrollmentRow, LessonAttendanceRow } from "@/lib/schools/fields";
import type { AttendanceView } from "@/lib/schools/filters";
import { ClassAttendanceTab } from "./ClassAttendanceTab";

// A Chamada (T9) com respostas simuladas.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: { permissions: [] }, user: { id: "u1" } }) }));
vi.mock("@/lib/auth/session-check", () => ({ requestSessionCheck: vi.fn(), requestGate: vi.fn() }));

const LESSONS = [
  lessonRow(1, { lesson_date: "2027-02-03", has_attendance: true, recorded_count: 1 }),
  lessonRow(2, { lesson_date: "2027-03-20", opens_on: "2027-03-20", attendance_open: false }),
];
const ALINE = enrollmentRow("e1", "Aline Moraes", { lesson_states: ["present", null] });
const LEO = enrollmentRow("e2", "Leo Nunes", { lesson_states: [null, null] });
const EU = enrollmentRow("e3", "Eu Mesmo", { is_self: true, lesson_states: ["absent_justified", null] });
const KEY = attendanceDraftKey("u1", "lesson-1");
const originalWidth = window.innerWidth;
const setWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });

interface Setup {
  schoolClass?: Partial<ClassDetailRow>;
  students?: EnrollmentRow[];
  rows?: LessonAttendanceRow[];
  view?: AttendanceView;
}

function renderTab({ schoolClass = {}, students = [ALINE, LEO, EU], rows = [{ enrollment_id: "e1", status: "present", justification: null }], view = "lesson" }: Setup = {}) {
  for (let times = 0; times < 4; times += 1) {
    respondToTable("school_enrollments_view", { data: students });
    respondToTable("school_attendance_view", { data: rows });
  }
  respondToRpc("server_weeks", { data: [{ today: "2027-02-10", week_start: "2027-02-07" }] });
  const Harness = () => {
    const [lesson, setLesson] = useState<number | null>(null);
    const [shown, setShown] = useState(view);
    return (
      <ClassAttendanceTab
        schoolClass={classRow(schoolClass)}
        lessons={LESSONS}
        lessonsFailed={false}
        onRetryLessons={() => {}}
        lesson={lesson}
        onLessonChange={(next) => {
          setLesson(next);
          setShown("lesson");
        }}
        view={shown}
        onViewChange={setShown}
        canEnroll
      />
    );
  };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness />
    </QueryClientProvider>,
  );
}

const group = (name: string) => screen.getByRole("group", { name: `Presença de ${name}` });
const option = (name: string, label: string) => within(group(name)).getByRole("button", { name: label });
const ready = () => screen.findByRole("group", { name: "Presença de Leo Nunes" });
const saves = () => fakeRpcs().filter((call) => call.fn === "save_attendance");
const saveButton = () => screen.getByRole("button", { name: "Salvar chamada da aula 1" });

beforeEach(() => {
  resetFakeSupabase();
  localStorage.clear();
  toast.mockClear();
  setWidth(390);
});
afterEach(() => setWidth(originalWidth));

describe("marcar e salvar", () => {
  it("envia só quem mudou, numa chamada, e continua na aula", async () => {
    renderTab();
    await ready();
    expect(screen.getByRole("status")).toHaveTextContent("Presentes 1 · Ausentes 0 · Reposição 0 · Não lançadas 2");
    fireEvent.click(option("Leo Nunes", "Ausente"));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar justificativa de Leo Nunes" }));
    const justification = screen.getByRole("textbox", { name: "Justificativa de Leo Nunes (opcional)" });
    await waitFor(() => expect(justification).toHaveFocus());
    fireEvent.change(justification, { target: { value: "Plantão" } });
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    respondToRpc("save_attendance", { data: 1 });
    fireEvent.click(saveButton());
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    expect(saves().map((call) => call.args)).toEqual([
      {
        _class_lesson_id: "lesson-1",
        _entries: [{ enrollment_id: "e2", status: "absent", justification: "Plantão", expected: { status: null, justification: null } }],
      },
    ]);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(screen.getByText("Aula 1 de 2")).toBeInTheDocument();
  });

  it("a própria linha só mostra a presença, e 'Marcar todos' não a toca (UX-EE-31)", async () => {
    renderTab();
    await ready();
    expect(screen.queryByRole("group", { name: "Presença de Eu Mesmo" })).not.toBeInTheDocument();
    expect(screen.getByText("Outro gestor ou o professor lança a sua presença.")).toBeInTheDocument();
    expect(screen.getByText("Ausente (justificada)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos como presentes" }));
    expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
  });

  it("a queda de conexão mantém as marcações, e a nova tentativa confere antes o que já foi gravado", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", { error: { code: "", message: "Failed to fetch" } });
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar a chamada. Nada foi gravado.");
    expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem(KEY)).not.toBeNull();
    respondToRpc("save_attendance", { data: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    expect(saves()).toHaveLength(2);
  });

  it("se o envio sem resposta foi gravado, a recarga encerra o aviso e nada é reenviado", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", { error: { code: "", message: "Failed to fetch" } });
    resetTable("school_attendance_view", { data: [{ enrollment_id: "e1", status: "present", justification: null }] }, {
      data: [
        { enrollment_id: "e1", status: "present", justification: null },
        { enrollment_id: "e2", status: "present", justification: null },
      ],
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    expect(saves()).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  const row = (id: string, status: "present" | "absent" | "makeup") => ({ enrollment_id: id, status, justification: null });
  const E1 = row("e1", "present");
  const DROPPED = { error: { code: "", message: "Failed to fetch" } };
  const sent = (index: number) => saves()[index]?.args;

  it("se a recarga também falhou, a nova tentativa relê e não reenvia o que já está gravado", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", DROPPED);
    resetTable("school_attendance_view", { data: [E1] }, DROPPED, { data: [E1, row("e2", "present")] });
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    expect(saves()).toHaveLength(1);
  });

  it("a presença que outra pessoa mudou não é apagada: nada vai, e a tela mostra quem conferir", async () => {
    renderTab();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos como presentes" }));
    fireEvent.click(option("Aline Moraes", "Ausente"));
    const server = { data: [row("e1", "makeup"), row("e2", "absent")] };
    resetTable("school_attendance_view", server, server, server);
    fireEvent.click(saveButton());
    expect(await screen.findByText(/^Outra pessoa mudou a presença de 2 alunos/)).toBeInTheDocument();
    expect(saves()).toHaveLength(0);
    // "Marcar todos" cede à falta gravada; a marcação feita à mão continua por salvar.
    expect(option("Leo Nunes", "Ausente")).toHaveAttribute("aria-pressed", "true");
    expect(option("Aline Moraes", "Ausente")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aline Moraes: gravada como Reposição" }));
    expect(option("Aline Moraes", "Presente")).toHaveFocus();
    respondToRpc("save_attendance", { data: 1 });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(sent(0)).toMatchObject({ _entries: [row("e1", "absent")] });
  });

  describe("a presença que outra pessoa muda entre a leitura e o envio", () => {
    const MESSAGE = "A presença de alguns alunos mudou depois que você abriu a chamada. Nada foi salvo. Confira e salve de novo.";
    const CHANGED = {
      error: {
        code: "22023",
        message: MESSAGE,
        hint: "app_error",
        details: JSON.stringify({ code: "attendance_changed", field: "entries", items: [{ id: "e1", name: "Aline Moraes" }] }),
      },
    };
    const expectedOf = (index: number) => (sent(index) as { _entries: { expected: unknown }[] })._entries.map((entry) => entry.expected);

    it("o servidor recusa: a aula é relida, as marcações ficam e a tela mostra quem conferir", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Aline Moraes", "Ausente"));
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", CHANGED, { data: 2 });
      const server = { data: [row("e1", "makeup")] };
      resetTable("school_attendance_view", { data: [E1] }, server, server, server);
      fireEvent.click(saveButton());
      expect(await screen.findByText(/^Outra pessoa mudou a presença de 1 aluno .* Confira e salve de novo\.$/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Aline Moraes: gravada como Reposição" })).toBeInTheDocument();
      expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
      expect(saves()).toHaveLength(1);
      expect(option("Aline Moraes", "Ausente")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("2 alterações não salvas")).toBeInTheDocument();
      expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? "{}").marks)).toEqual(["e1", "e2"]);
      expect(toast).not.toHaveBeenCalled();
      // Conferido, o novo envio espera o que a tela passou a mostrar.
      fireEvent.click(saveButton());
      await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
      expect(expectedOf(1)).toEqual([{ status: "makeup", justification: null }, { status: null, justification: null }]);
    });

    it("se a mudança foi desfeita antes da releitura, o mesmo toque salva", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", CHANGED, { data: 1 });
      fireEvent.click(saveButton());
      await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
      expect(saves()).toHaveLength(2);
    });

    it("se o envio anterior, sem resposta, chega nesse meio tempo, ele não conta como mudança de outra pessoa", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", DROPPED, CHANGED, { data: 1 });
      resetTable("school_attendance_view", { data: [E1] }, DROPPED, { data: [E1] }, { data: [E1, row("e2", "present")] });
      fireEvent.click(saveButton());
      await screen.findByRole("button", { name: "Tentar de novo" });
      fireEvent.click(option("Leo Nunes", "Ausente"));
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
      await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
      expect(sent(2)).toMatchObject({ _entries: [{ ...row("e2", "absent"), expected: { status: "present", justification: null } }] });
      expect(screen.queryByText(/^Outra pessoa mudou/)).not.toBeInTheDocument();
    });

    it("recusado duas vezes, para, com a mensagem do servidor e as marcações na tela", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", CHANGED, CHANGED);
      fireEvent.click(saveButton());
      expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGE);
      expect(saves()).toHaveLength(2);
      expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    });
  });

  it("digitar um espaço na justificativa gravada não desfaz a digitação", async () => {
    renderTab({ rows: [{ enrollment_id: "e1", status: "absent", justification: "gripe" }] });
    await ready();
    const field = () => screen.getByRole("textbox", { name: "Justificativa de Aline Moraes (opcional)" });
    fireEvent.change(field(), { target: { value: "gripe " } });
    expect(field()).toHaveValue("gripe ");
    expect(screen.getByText("Nenhuma alteração para salvar")).toBeInTheDocument();
    // Trocar de opção e voltar também mantém o texto.
    fireEvent.change(field(), { target: { value: "gripe forte" } });
    fireEvent.click(option("Aline Moraes", "Presente"));
    fireEvent.click(option("Aline Moraes", "Ausente"));
    expect(field()).toHaveValue("gripe forte");
  });

  it("desfeita a marca de um envio que não chegou, a tela não diz que salvou", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", DROPPED);
    fireEvent.click(saveButton());
    await screen.findByRole("button", { name: "Tentar de novo" });
    fireEvent.click(option("Leo Nunes", "Presente"));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "O envio anterior não chegou a ser gravado. A chamada continua como estava." }),
    );
    expect(toast).toHaveBeenCalledTimes(1);
    expect(saves()).toHaveLength(1);
  });

  it("o envio anterior chegou, mas a pessoa mudou de ideia: a tela diz o que falta salvar", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Aline Moraes", "Ausente"));
    respondToRpc("save_attendance", DROPPED);
    let release: () => void = () => {};
    const until = new Promise<void>((resolve) => (release = resolve));
    resetTable("school_attendance_view", { data: [E1] }, { data: [row("e1", "absent")], until });
    fireEvent.click(saveButton());
    await screen.findByRole("button", { name: "Tentar de novo" });
    fireEvent.click(option("Aline Moraes", "Presente"));
    await act(async () => release());
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "O envio anterior foi salvo. Falta salvar 1 alteração." }));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
  });

  it("com só marcas de 'Marcar todos' em conflito, não manda salvar de novo; e mostra a justificativa gravada", async () => {
    renderTab();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos como presentes" }));
    const server = { data: [E1, { enrollment_id: "e2", status: "absent", justification: "Viagem" } as const] };
    resetTable("school_attendance_view", server, server, server);
    fireEvent.click(saveButton());
    expect(await screen.findByText(/Confira as presenças que já estavam gravadas\.$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leo Nunes: gravada como Ausente (justificada), “Viagem”" })).toBeInTheDocument();
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
  });

  describe("marca desfeita depois de um envio sem resposta que foi gravado", () => {
    it("com a recarga falhando: avisa que já estava gravada, mostra-a e salva a outra", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", DROPPED, { data: 1 });
      resetTable("school_attendance_view", { data: [E1] }, DROPPED, { data: [E1, row("e2", "present")] }, {
        data: [row("e1", "makeup"), row("e2", "present")],
      });
      fireEvent.click(saveButton());
      await screen.findByRole("button", { name: "Tentar de novo" });
      fireEvent.click(option("Leo Nunes", "Presente"));
      expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(option("Aline Moraes", "Reposição"));
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
      expect(await screen.findByText(/^A presença que você desfez já tinha sido gravada/)).toBeInTheDocument();
      expect(sent(1)).toMatchObject({ _entries: [row("e1", "makeup")] });
      expect(screen.getByRole("button", { name: "Leo Nunes: gravada como Presente" })).toBeInTheDocument();
      expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
    });

    it("com a recarga funcionando: o aviso sai sozinho, e a outra continua por salvar", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Leo Nunes", "Presente"));
      respondToRpc("save_attendance", DROPPED);
      let release: () => void = () => {};
      const until = new Promise<void>((resolve) => (release = resolve));
      resetTable("school_attendance_view", { data: [E1] }, { data: [E1, row("e2", "present")], until });
      fireEvent.click(saveButton());
      await screen.findByRole("button", { name: "Tentar de novo" });
      fireEvent.click(option("Leo Nunes", "Presente"));
      fireEvent.click(option("Aline Moraes", "Reposição"));
      await act(async () => release());
      expect(await screen.findByText(/^A presença que você desfez já tinha sido gravada/)).toBeInTheDocument();
      expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
      expect(toast).not.toHaveBeenCalled();
    });

    it("Presente gravado, Ausente sem resposta e de volta a Presente: o Presente é reenviado", async () => {
      renderTab();
      await ready();
      fireEvent.click(option("Aline Moraes", "Ausente"));
      respondToRpc("save_attendance", DROPPED, { data: 1 });
      resetTable("school_attendance_view", { data: [E1] }, DROPPED, { data: [row("e1", "absent")] });
      fireEvent.click(saveButton());
      await screen.findByRole("button", { name: "Tentar de novo" });
      fireEvent.click(option("Aline Moraes", "Presente"));
      expect(screen.getByText("O último envio ainda não foi confirmado")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
      await waitFor(() => expect(saves()).toHaveLength(2));
      expect(sent(1)).toMatchObject({ _entries: [E1] });
      await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    });
  });

  it("a recusa da regra aparece com a mensagem do servidor", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", {
      error: { code: "22023", message: "Esta turma está encerrada.", hint: "app_error", details: JSON.stringify({ code: "class_closed" }) },
    });
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta turma está encerrada.");
  });
});

describe("foco", () => {
  it("'Marcar todos' e 'Recuperar' passam o foco a 'Salvar chamada'", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ savedAt: Date.now(), marks: { e1: { status: "absent", justification: "", replaced: { status: "present", justification: "" } } } }),
    );
    renderTab();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Recuperar" }));
    expect(saveButton()).toHaveFocus();
    saveButton().blur();
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos como presentes" }));
    expect(saveButton()).toHaveFocus();
  });

  it("'Continuar editando' devolve o foco a quem pediu a troca de aula", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    const next = screen.getByRole("button", { name: "Aula seguinte" });
    next.focus();
    fireEvent.click(next);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(next).toHaveFocus());
  });

  it("'Descartar alterações' do rodapé passa o foco a 'Salvar chamada'", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    const discard = screen.getByRole("button", { name: "Descartar alterações" });
    discard.focus();
    fireEvent.click(discard);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Descartar alterações" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
    expect(saveButton()).toHaveFocus();
  });
});

describe("rascunho", () => {
  it("oferece o guardado, recupera junto do que já foi marcado e apaga ao descartar", async () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), marks: { e2: { status: "makeup", justification: "", replaced: { status: null, justification: "" } } } }));
    renderTab();
    await ready();
    expect(screen.getByText(/^Há uma chamada não salva desta aula, de \d\d\/\d\d às \d\d:\d\d\.$/)).toBeInTheDocument();
    fireEvent.click(option("Aline Moraes", "Ausente"));
    // Antes da decisão, os dois continuam guardados.
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? "{}").marks).sort()).toEqual(["e1", "e2"]);
    fireEvent.click(screen.getByRole("button", { name: "Recuperar" }));
    expect(option("Leo Nunes", "Reposição")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 alterações não salvas")).toBeInTheDocument();
  });

  it("o que já está gravado não é oferecido e sai do aparelho", async () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), marks: { e1: { status: "present", justification: "", replaced: { status: null, justification: "" } } } }));
    renderTab();
    await ready();
    expect(screen.queryByRole("button", { name: "Recuperar" })).not.toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("salvar ou descartar as marcações novas não apaga o guardado ainda não recuperado", async () => {
    const kept = (status: string) => ({ status, justification: "", replaced: { status: null, justification: "" } });
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), marks: { e1: { ...kept("absent"), replaced: { status: "present", justification: "" } }, e2: kept("makeup") } }));
    renderTab();
    await ready();
    const keptIds = () => Object.keys(JSON.parse(localStorage.getItem(KEY) ?? '{"marks":{}}').marks);
    fireEvent.click(option("Leo Nunes", "Presente"));
    act(() => requestLeave(() => {}));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Descartar alterações" }));
    expect(keptIds()).toEqual(["e1", "e2"]);
    fireEvent.click(option("Leo Nunes", "Presente"));
    respondToRpc("save_attendance", { data: 1 });
    fireEvent.click(saveButton());
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Chamada da aula 1 salva." }));
    expect(keptIds()).toEqual(["e1"]);
    expect(screen.getByRole("button", { name: "Recuperar" })).toBeInTheDocument();
  });

  it("descartar o guardado o apaga", async () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), marks: { e2: { status: "makeup", justification: "", replaced: { status: null, justification: "" } } } }));
    renderTab();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(option("Leo Nunes", "Reposição")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("sair com alterações", () => {
  it("trocar de aula pergunta; 'Continuar editando' fica e 'Descartar alterações' segue", async () => {
    renderTab();
    await ready();
    fireEvent.click(option("Leo Nunes", "Presente"));
    fireEvent.click(screen.getByRole("button", { name: "Aula seguinte" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Descartar as alterações da aula 1?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
    const leave = vi.fn();
    act(() => requestLeave(leave));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Descartar alterações" }));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBeNull();
    // Sem alterações, sai direto.
    act(() => requestLeave(leave));
    expect(leave).toHaveBeenCalledTimes(2);
  });
});

describe("estados", () => {
  it("a aula que ainda não aconteceu não tem controles nem rodapé (ESC-17)", async () => {
    renderTab();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Aula seguinte" }));
    expect(await screen.findByText(/A chamada libera em 20\/03\/2027\.$/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Presença de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Salvar a chamada" })).not.toBeInTheDocument();
  });

  it("a turma encerrada é só para consulta", async () => {
    renderTab({ schoolClass: { is_closed: true } });
    expect(await screen.findByText("Aline Moraes")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Presença de/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/lança a sua presença/)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Salvar a chamada" })).not.toBeInTheDocument();
  });

  it("a data do servidor que falhou e é relida não fecha a aula aberta", async () => {
    resetFakeSupabase();
    const failed = { error: { code: "500", message: "x" } };
    respondToRpc("server_weeks", failed, failed, { ...failed, until: new Promise(() => {}) });
    renderTab();
    await screen.findByRole("group", { name: "Presença de Leo Nunes" }, { timeout: 4000 });
    fireEvent.click(option("Leo Nunes", "Presente"));
    const reads = () => fakeRpcs().filter((call) => call.fn === "server_weeks").length;
    const before = reads();
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(option("Leo Nunes", "Presente")).toHaveAttribute("aria-pressed", "true");
  });

  it("sem alunos, oferece a matrícula", async () => {
    renderTab({ students: [] });
    expect(await screen.findByText("Esta turma ainda não tem alunos.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Matricular alunos" })).toBeInTheDocument();
  });

  it("a grade só existe a partir de 768 px; a célula abre a aula com o foco no aluno", async () => {
    const { unmount } = renderTab({ view: "grid" });
    await ready();
    expect(screen.queryByRole("region", { name: "Grade de presenças" })).not.toBeInTheDocument();
    unmount();
    setWidth(1280);
    resetFakeSupabase();
    renderTab({ view: "grid" });
    const grid = await screen.findByRole("region", { name: "Grade de presenças" });
    expect(within(grid).getByRole("button", { name: "Eu Mesmo, aula 1: Ausente (justificada)" })).toHaveTextContent("AJ");
    fireEvent.click(within(grid).getByRole("button", { name: "Leo Nunes, aula 1: Não lançada" }));
    await ready();
    await waitFor(() => expect(option("Leo Nunes", "Presente")).toHaveFocus());
  });
});
