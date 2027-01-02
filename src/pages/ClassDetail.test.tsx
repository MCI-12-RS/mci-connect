import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeQueries, fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable, type FakeError } from "@/test/fake-supabase";
import { CLASS_ID, classRow, enrollmentRow, lessonRow, SCHOOL_ID, schoolRow } from "@/test/schools-fixture";
import type { ClassDetailRow, EnrollmentRow } from "@/lib/schools/fields";
import ClassDetail from "./ClassDetail";

// A turma (T7, T8 e T10) com respostas simuladas: o gestor, o professor, o aluno e quem não vê.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/components/AppLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: { permissions: [], teaches_class: false } }) }));

const originalWidth = window.innerWidth;
const setWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
const LESSONS = [lessonRow(1, { lesson_date: "2027-02-03", has_attendance: true, recorded_count: 1 }), lessonRow(2)];
const ALINE = enrollmentRow("e1", "Aline Moraes", { member_gender: "F" });
const LEO = enrollmentRow("e2", "Leo Nunes");
const WEEKS = [{ today: "2027-02-10", week_start: "2027-02-07" }];

const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023",
  message,
  hint: "app_error",
  details: JSON.stringify({ code, ...detail }),
});

/** As respostas se repetem: cada gravação recarrega a tela. */
function respondClass(row: ClassDetailRow | null, students: EnrollmentRow[] = [ALINE, LEO]) {
  for (let times = 0; times < 4; times += 1) {
    respondToTable("school_classes_view", { data: row });
    respondToTable("school_class_lessons_view", { data: LESSONS });
    respondToTable("school_enrollments_view", { data: row?.viewer_role === "student" ? students[0] : students });
    respondToRpc("server_weeks", { data: WEEKS });
  }
}

const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};

function renderClass(path = `/classes/${CLASS_ID}`) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <Routes>
          <Route path="/classes/:id" element={<ClassDetail />} />
          <Route path="/classes" element={<h1>Lista de Turmas</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rpc = (fn: string) => fakeRpcs().filter((call) => call.fn === fn);
const openMenu = async (name: string) => {
  const button = await screen.findByRole("button", { name: `Ações de ${name}` });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  return screen.findByRole("menu");
};
const chooseAction = async (name: string, action: string) =>
  fireEvent.click(within(await openMenu(name)).getByRole("menuitem", { name: action }));

beforeEach(() => {
  resetFakeSupabase();
  toast.mockClear();
  setWidth(1280);
});
afterEach(() => setWidth(originalWidth));

describe("quem abre a turma (ESC-30)", () => {
  it("o gestor começa em Alunos, com matricular, selecionar e as ações da turma", async () => {
    respondClass(classRow());
    renderClass();
    expect(await screen.findByRole("heading", { level: 1, name: "2027.1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Alunos" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("button", { name: "Matricular alunos" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Selecionar Leo Nunes" })).toBeInTheDocument();
    const labels = within(await openMenu("2027.1")).getAllByRole("menuitem").map((item) => item.textContent);
    expect(labels).toEqual(["Editar", "Duplicar", "Encerrar", "Excluir"]);
  });

  it("o professor começa em Chamada e só consulta os alunos", async () => {
    respondClass(classRow({ viewer_role: "teacher", viewer_is_teacher: true }));
    renderClass();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Chamada" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByRole("button", { name: "Ações de 2027.1" })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Alunos" }));
    expect(await screen.findByRole("button", { name: "Leo Nunes" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Matricular alunos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("o aluno vê só a Minha turma: a própria situação e as próprias presenças, sem abas (T10)", async () => {
    respondClass(classRow({ viewer_role: "student", viewer_enrollment_id: "e1", viewer_status: "in_progress", viewer_attendance_rate: 50 }));
    renderClass();
    expect(await screen.findByRole("heading", { name: "Minha situação" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Minhas presenças" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByText("Leo Nunes")).not.toBeInTheDocument();
    const reads = fakeQueries().filter((query) => query.table === "school_enrollments_view");
    expect(reads.every((query) => query.calls.some((call) => call[0] === "eq" && call[1] === "id" && call[2] === "e1"))).toBe(true);
  });

  it("quem não a vê recebe uma mensagem só; o endereço sem formato nem consulta", async () => {
    respondClass(null);
    const { unmount } = renderClass();
    expect(await screen.findByText("Turma não encontrada ou você não tem acesso.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o início" })).toBeInTheDocument();
    unmount();
    resetFakeSupabase();
    renderClass("/classes/abc");
    expect(screen.getByText("Turma não encontrada ou você não tem acesso.")).toBeInTheDocument();
    expect(fakeQueries()).toHaveLength(0);
  });
});

describe("situação dos alunos (T8, ESC-20)", () => {
  it("no celular, o foco acompanha 'Selecionar' e 'Cancelar seleção'", async () => {
    setWidth(390);
    respondClass(classRow());
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar" }));
    expect(screen.getByRole("button", { name: "Selecionar os 2 em andamento" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar seleção" }));
    expect(screen.getByRole("button", { name: "Selecionar" })).toHaveFocus();
  });

  it("aprova os escolhidos numa chamada só, com a consequência dita antes", async () => {
    respondClass(classRow());
    respondToRpc("set_enrollment_status", { data: null });
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar os 2 em andamento" }));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar (2)" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Aprovar 2 alunos?" });
    expect(dialog).toHaveTextContent("2 alunos vão receber a certificação de Pré-Encontro, concluída em 10/02/2027.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Aprovar 2 alunos" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Situação de 2 alunos definida." }));
    expect(rpc("set_enrollment_status").map((call) => call.args)).toEqual([
      expect.objectContaining({ _class_id: CLASS_ID, _enrollment_ids: ["e1", "e2"], _status: "approved" }),
    ]);
    expect(screen.queryByRole("region", { name: "Ações dos alunos selecionados" })).not.toBeInTheDocument();
  });

  it("recusado o lote, o diálogo continua com a mensagem do servidor", async () => {
    respondClass(classRow());
    respondToRpc("set_enrollment_status", { error: refusal("class_closed", "Esta turma está encerrada.") });
    renderClass();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Leo Nunes" }));
    fireEvent.click(screen.getByRole("button", { name: "Reprovar (1)" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reprovar 1 aluno" }));
    expect(await within(screen.getByRole("alertdialog")).findByText("Esta turma está encerrada.")).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("o gestor que também é aluno não se seleciona nem define a própria situação", async () => {
    respondClass(classRow(), [enrollmentRow("e1", "Aline Moraes", { is_self: true }), LEO]);
    renderClass();
    expect(await screen.findByText("Outro gestor define a sua situação.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Selecionar Aline Moraes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ações de Aline Moraes" })).not.toBeInTheDocument();
  });

  it("no painel do aluno, 'Definir situação' só abre a escolha; nada é enviado antes de salvar", async () => {
    respondClass(classRow());
    respondToRpc("set_enrollment_status", { data: null });
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Leo Nunes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Definir situação" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Reprovado(a)" }));
    expect(rpc("set_enrollment_status")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Salvar situação" }));
    await waitFor(() => expect(rpc("set_enrollment_status")[0]?.args).toMatchObject({ _enrollment_ids: ["e2"], _status: "failed" }));
  });
});

describe("motivo, lote misto e foco", () => {
  const FAILED = enrollmentRow("e2", "Leo Nunes", { status: "failed", status_reason: "Desistiu" });

  it("o motivo gravado sai quando a situação muda e volta com ela", async () => {
    respondClass(classRow(), [FAILED]);
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Leo Nunes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Definir situação" }));
    const reason = screen.getByLabelText("Motivo (opcional)");
    expect(reason).toHaveValue("Desistiu");
    fireEvent.click(screen.getByRole("radio", { name: "Aprovado(a)" }));
    expect(reason).toHaveValue("");
    fireEvent.click(screen.getByRole("radio", { name: "Reprovado(a)" }));
    expect(reason).toHaveValue("Desistiu");
  });

  it("o lote não regrava quem já está na situação, para não apagar o motivo", async () => {
    respondClass(classRow(), [ALINE, FAILED]);
    respondToRpc("set_enrollment_status", { data: 1 });
    renderClass();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Aline Moraes" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar Leo Nunes" }));
    fireEvent.click(screen.getByRole("button", { name: "Reprovar (1)" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reprovar 1 aluno" }));
    await waitFor(() => expect(rpc("set_enrollment_status")[0]?.args).toMatchObject({ _enrollment_ids: ["e1"] }));
  });

  it("da ficha para a remoção, o foco volta ao aluno quando o último diálogo fecha", async () => {
    respondClass(classRow());
    renderClass();
    const opener = await screen.findByRole("button", { name: "Leo Nunes" });
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Remover da turma" }));
    const dialog = await screen.findByRole("alertdialog");
    // O Radix devolve o foco do primeiro diálogo num `setTimeout(0)`.
    await new Promise((resolve) => setTimeout(resolve, 20));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it.each(["Editar", "Duplicar"])("%s relê a turma: abre com o que outra pessoa mudou", async (action) => {
    respondToTable("school_classes_view", { data: classRow({ location: "Sala 3" }) }, { error: { code: "XX000", message: "x" } });
    respondClass(classRow({ location: "Auditório", materials: "Livro novo", end_date: "2027-05-30" }));
    respondToTable("schools_view", { data: schoolRow() });
    respondToRpc("person_options", { data: [] });
    respondToRpc("save_school_class", { data: CLASS_ID });
    renderClass();
    await chooseAction("2027.1", action);
    // A releitura falhou: nada de abrir com o que estava na tela.
    fireEvent.click(await screen.findByRole("button", { name: /Tentar/ }));
    const name = await screen.findByLabelText("Nome da turma *");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Fim das aulas *")).toHaveValue("2027-05-30");
    if (action === "Duplicar") return expect(within(dialog).getByDisplayValue("Auditório")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "2027.1 noite" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() =>
      expect(rpc("save_school_class")[0]?.args).toMatchObject({ _name: "2027.1 noite", _location: "Auditório", _materials: "Livro novo" }),
    );
  });

  it("a escola travada por outra pessoa volta à gravada, com a recusa no topo", async () => {
    const locked = "Não é possível trocar a escola.";
    respondClass(classRow({ school_locked: false }));
    respondToTable("schools_view", { data: [{ id: "s2", name: "Encontro", lessons_count: 1, is_active: true }] });
    respondToRpc("save_school_class", { error: refusal("school_locked", locked, { field: "school_id" }) });
    renderClass();
    await chooseAction("2027.1", "Editar");
    const school = await screen.findByLabelText("Escola *");
    fireEvent.focus(school);
    fireEvent.keyDown(school, { key: "ArrowDown" });
    fireEvent.click(await screen.findByText("Encontro"));
    fireEvent.click(await screen.findByRole("button", { name: "Trocar escola" }));
    fireEvent.click(await screen.findByRole("button", { name: "Salvar turma" }));
    expect(await screen.findByText(locked)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("Pré-Encontro")).toBeInTheDocument();
    expect(screen.queryByText(/^Confira os campos/)).not.toBeInTheDocument();
  });
});

describe("encerrar, reabrir e excluir (T7)", () => {
  it("com alunos em andamento, encerrar leva a eles sem chamar o banco", async () => {
    respondClass(classRow());
    renderClass(`/classes/${CLASS_ID}?tab=class`);
    await chooseAction("2027.1", "Encerrar");
    const dialog = await screen.findByRole("alertdialog", { name: "Ainda não dá para encerrar a turma 2027.1" });
    expect(dialog).toHaveTextContent("Faltam 2 alunos em andamento.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver alunos em andamento" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Em andamento (2)" })).toBeChecked());
    expect(rpc("close_school_class")).toHaveLength(0);
  });

  it("encerrada, a turma fica só para consulta e pode ser reaberta", async () => {
    respondClass(classRow({ is_closed: true, closed_at: "2027-04-30T15:00:00Z", in_progress_count: 0 }));
    respondToRpc("reopen_school_class", { data: null });
    renderClass();
    expect(await screen.findByText("Turma encerrada em 30/04/2027. Ela está só para consulta.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Matricular alunos" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir turma" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reabrir turma" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Turma reaberta." }));
  });

  it("com aprovados, excluir leva a eles; sem aprovados, exclui e volta para a lista", async () => {
    respondClass(classRow({ approved_count: 1 }));
    const { unmount } = renderClass();
    await chooseAction("2027.1", "Excluir");
    expect(await screen.findByRole("button", { name: "Ver aprovados" })).toBeInTheDocument();
    unmount();

    resetFakeSupabase();
    respondClass(classRow());
    respondToRpc("delete_school_class", { data: null });
    renderClass();
    await chooseAction("2027.1", "Excluir");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Excluir turma" }));
    expect(await screen.findByRole("heading", { name: "Lista de Turmas" })).toBeInTheDocument();
    expect(screen.getByTestId("address")).toHaveTextContent(/^\/classes$/);
  });
});

describe("editar as aulas (T7, ESC-08)", () => {
  const openLessons = async () => {
    renderClass(`/classes/${CLASS_ID}?tab=class`);
    fireEvent.click(await screen.findByRole("button", { name: "Editar aulas" }));
    return screen.findByRole("dialog", { name: "Aulas da turma 2027.1" });
  };

  it("fora do período, e no futuro com chamada lançada, aponta a aula sem enviar", async () => {
    respondClass(classRow());
    const dialog = await openLessons();
    fireEvent.change(within(dialog).getByLabelText(/Data da aula 1/), { target: { value: "2027-02-20" } });
    fireEvent.change(within(dialog).getByLabelText(/Data da aula 2/), { target: { value: "2027-05-20" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar aulas" }));
    expect(within(dialog).getByText("Uma aula com chamada lançada não pode ter data futura.")).toBeInTheDocument();
    expect(within(dialog).getByText("A data da aula precisa estar dentro do período da turma.")).toBeInTheDocument();
    expect(rpc("save_class_lessons")).toHaveLength(0);
  });

  it("sem mudança, não grava; com mudança, manda todas as aulas numa chamada", async () => {
    respondClass(classRow());
    respondToRpc("save_class_lessons", { data: null });
    let dialog = await openLessons();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar aulas" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Nenhuma alteração para salvar." }));
    expect(rpc("save_class_lessons")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Editar aulas" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Data da aula 2/), { target: { value: "2027-02-17" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar aulas" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Aulas salvas." }));
    expect(rpc("save_class_lessons")[0]?.args).toMatchObject({
      _class_id: CLASS_ID,
      _lessons: [
        { id: "lesson-1", lesson_date: "2027-02-03" },
        { id: "lesson-2", lesson_date: "2027-02-17" },
      ],
    });
  });
});

describe("matricular (T8, ESC-11)", () => {
  const option = (member_id: string, name: string, overrides = {}) => ({
    member_id,
    name,
    is_teacher: false,
    already_in_class: false,
    in_consolidation: false,
    block_code: null, block_message: null, registered_elsewhere: false, registration_status: null,
    current_class_name: null,
    missing_prerequisites: [],
    last_failed_class_name: null,
    already_certified: false,
    ...overrides,
  });

  it("quem não pode vem desabilitado com o motivo; recusado o lote, um toque retira os recusados", async () => {
    respondClass(classRow());
    respondToRpc("person_options", {
      data: [option("m1", "Ana Lima"), option("m2", "Bia Reis"), option("m3", "Caio Dias", { already_in_class: true })],
    });
    respondToRpc(
      "enroll_members",
      { error: refusal("batch_refused", "Ninguém foi matriculado.", { items: [{ id: "m2", name: "Bia Reis", code: "x", message: "já está em outra turma." }, { id: "m2", name: "Bia Reis", code: "y", message: "está inativa." }] }) },
      { data: 1 },
    );
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Matricular alunos" }));
    const dialog = await screen.findByRole("dialog", { name: "Matricular alunos" });
    expect(await within(dialog).findByRole("checkbox", { name: /Caio Dias/ })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Ana Lima/ }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Bia Reis/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Matricular 2 alunos" }));
    expect(await within(dialog).findByText("Bia Reis: já está em outra turma. está inativa.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retirar 1 da seleção" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Matricular 1 aluno" }));
    await waitFor(() => expect(rpc("enroll_members")).toHaveLength(2));
    expect(rpc("enroll_members")[1]?.args).toEqual({ _class_id: CLASS_ID, _member_ids: ["m1"] });
  });
});

it("a escola aparece com o link da página dela", async () => {
  respondClass(classRow());
  renderClass();
  expect(await screen.findByRole("link", { name: "Pré-Encontro" })).toHaveAttribute("href", `/schools/${SCHOOL_ID}`);
});

describe("inscrições da turma (INS.03, T7 e T8)", () => {
  const open = { registrations_enabled: true, has_registrations: true };

  it("o gestor copia o link e cancela as inscrições, com as contagens", async () => {
    respondClass(classRow(open));
    for (let i = 0; i < 3; i += 1) {
      respondToRpc("registration_target_summary", { data: { to_cancel: 2, students_to_remove: 1, refund_due: 0, approved_students: 1 } });
    }
    respondToRpc("cancel_class_registrations", { data: { cancelled: 2, paid_kept: 0 } });
    renderClass();
    const labels = within(await openMenu("2027.1")).getAllByRole("menuitem").map((item) => item.textContent);
    expect(labels).toEqual(["Copiar link de inscrição", "Editar", "Duplicar", "Encerrar", "Cancelar inscrições da turma", "Excluir"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Cancelar inscrições da turma" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancelar as inscrições da turma 2027.1?" });
    expect(await within(dialog).findByText("2 inscrições serão canceladas.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 aluno sai da turma.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 inscrição de aluno aprovado continua.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar inscrições" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "2 inscrições canceladas." })));
  });

  it("o professor só tem o link, e só com as inscrições ligadas", async () => {
    respondClass(classRow({ ...open, viewer_role: "teacher", viewer_is_teacher: true }));
    renderClass();
    expect(await screen.findByRole("button", { name: "Copiar link de inscrição" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ações de 2027.1" })).not.toBeInTheDocument();
  });

  it("encerrar com inscrição pendente e excluir com inscrição ativa levam às inscrições que impedem", async () => {
    respondClass(classRow({ ...open, in_progress_count: 0, registrations_awaiting_approval_count: 1, approved_count: 0 }));
    respondToRpc("delete_school_class", { error: refusal("class_has_registrations", "Cancele as inscrições antes de excluir.") });
    renderClass();
    await chooseAction("2027.1", "Encerrar");
    expect(await screen.findByText("Resolva as inscrições pendentes antes de encerrar a turma.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver inscrições" }));
    expect(screen.getByTestId("address")).toHaveTextContent("tab=registrations&step=awaiting_approval%2Cpending");
    expect(screen.getByRole("tab", { name: "Inscritos" })).toHaveAttribute("aria-selected", "true");
    await chooseAction("2027.1", "Excluir");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir turma" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver inscrições" }));
    expect(screen.getByTestId("address")).toHaveTextContent("tab=registrations&registration=pending_payment%2Cconfirmed");
  });

  it("os selos do aluno, e remover quem veio de inscrição avisa que ela também é cancelada", async () => {
    respondClass(classRow(open), [
      enrollmentRow("e1", "Aline Moraes", { member_in_consolidation: true, is_direct: false }),
      enrollmentRow("e2", "Leo Nunes"),
    ]);
    renderClass();
    const aline = (await screen.findByRole("button", { name: "Aline Moraes" })).closest("tr");
    expect(aline).toHaveTextContent("Em Consolidação");
    expect(aline).not.toHaveTextContent("Matrícula direta");
    expect(screen.getByRole("button", { name: "Leo Nunes" }).closest("tr")).toHaveTextContent("Matrícula direta");
    await chooseAction("Aline Moraes", "Remover da turma");
    expect(await screen.findByText("A inscrição também será cancelada.")).toBeInTheDocument();
  });

  it("na turma paga, a matrícula direta avisa que não cobra; quem aguarda pagamento vem com o motivo", async () => {
    respondClass(classRow({ ...open, is_paid: true }));
    respondToRpc("person_options", {
      data: [
        { member_id: "m1", name: "Ana Lima", in_consolidation: true },
        { member_id: "m2", name: "Bia Reis", registration_status: "pending_payment" },
      ],
    });
    renderClass();
    fireEvent.click(await screen.findByRole("button", { name: "Matricular alunos" }));
    const dialog = await screen.findByRole("dialog", { name: "Matricular alunos" });
    expect(within(dialog).getByText("Esta turma é paga. A matrícula direta não gera cobrança.")).toBeInTheDocument();
    expect(await within(dialog).findByText("Em Consolidação")).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: /Ana Lima/ })).toBeEnabled();
    expect(within(dialog).getByRole("checkbox", { name: /Bia Reis/ })).toHaveAccessibleDescription(
      "Esta pessoa tem uma inscrição aguardando pagamento. Isente o pagamento ou cancele a inscrição.",
    );
  });
});
