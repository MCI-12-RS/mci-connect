import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeQueries, fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable, type FakeError } from "@/test/fake-supabase";
import { CLASS_ID, classRow, SCHOOL_ID, schoolRow } from "@/test/schools-fixture";
import type { PermissionAction } from "@/lib/access/permissions";
import type { ClassDetailRow, SchoolDetailRow } from "@/lib/schools/fields";
import Classes from "./Classes";
import SchoolDetail from "./SchoolDetail";
import Schools from "./Schools";

// Escolas (T1 a T3) e a lista e o formulário de Turmas (T4 e T5), com respostas simuladas.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/components/AppLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
let permissions: PermissionAction[] = [];
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: { permissions, teaches_class: false } }) }));

const DIRECTOR: PermissionAction[] = ["view_schools", "create_schools", "manage_schools"];
const originalWidth = window.innerWidth;
const setWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });

const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023",
  message,
  hint: "app_error",
  details: JSON.stringify({ code, ...detail }),
});
const respondTable = (table: string, data: unknown, count: number | null = null) => {
  for (let times = 0; times < 5; times += 1) respondToTable(table, { data, count });
};

const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};
const address = () => screen.getByTestId("address").textContent;

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <Routes>
          <Route path="/schools" element={<Schools />} />
          <Route path="/schools/:id" element={<SchoolDetail />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/classes/:id" element={<h1>Página da turma</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
function renderSchool(school: Partial<SchoolDetailRow> = {}, classes: ClassDetailRow[] = []) {
  respondTable("schools_view", schoolRow(school));
  respondTable("school_classes_view", classes, classes.length);
  return renderAt(`/schools/${SCHOOL_ID}`);
}
const rpc = (fn: string) => fakeRpcs().filter((call) => call.fn === fn);
const openMenu = async () => {
  const button = await screen.findByRole("button", { name: "Ações de Pré-Encontro" });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  return screen.findByRole("menu");
};
const choose = async (action: string) => fireEvent.click(within(await openMenu()).getByRole("menuitem", { name: action }));

beforeEach(() => {
  resetFakeSupabase();
  toast.mockClear();
  permissions = DIRECTOR;
  setWidth(1280);
});
afterEach(() => setWidth(originalWidth));

describe("lista de Escolas (T1)", () => {
  it("filtra a situação no servidor, pela URL, e mostra o total", async () => {
    respondTable("schools_view", [schoolRow({ is_active: false })], 1);
    renderAt("/schools?status=inactive");
    expect(await screen.findByRole("link", { name: "Pré-Encontro" })).toHaveAttribute("href", `/schools/${SCHOOL_ID}`);
    expect(screen.getAllByText("1 escola").length).toBeGreaterThan(0);
    expect(fakeQueries()[0]?.calls).toContainEqual(["eq", "is_active", false]);
  });

  it("só quem cria e gerencia tem 'Nova escola' (GER-02)", async () => {
    permissions = ["view_schools", "manage_schools"];
    respondTable("schools_view", [], 0);
    renderAt("/schools");
    expect(await screen.findByText("Nenhuma escola cadastrada.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nova escola" })).not.toBeInTheDocument();
  });

  it("na volta da escola, o foco vai para o link dela", async () => {
    respondToTable("schools_view", { data: [schoolRow()], count: 1 }, { data: schoolRow() });
    respondTable("school_classes_view", [], 0);
    renderAt("/schools");
    fireEvent.click(await screen.findByRole("link", { name: "Pré-Encontro" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Pré-Encontro" })).toBeInTheDocument();
    respondToTable("schools_view", { data: [schoolRow()], count: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Escolas" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Pré-Encontro" })).toHaveFocus());
  });

  it("na falha, oferece tentar de novo", async () => {
    respondToTable("schools_view", { error: { code: "500", message: "x" } }, { data: [schoolRow()], count: 1 });
    renderAt("/schools");
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("link", { name: "Pré-Encontro" })).toBeInTheDocument();
  });
});

describe("formulário da escola (T3)", () => {
  const openForm = async () => {
    respondTable("schools_view", [], 0);
    renderAt("/schools");
    fireEvent.click(await screen.findByRole("button", { name: "Nova escola" }));
    return screen.findByRole("dialog", { name: "Nova escola" });
  };

  it("sem nome, aponta o campo e não envia; com nome, cria com as aulas na ordem e abre a escola", async () => {
    const dialog = await openForm();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar escola" }));
    expect(within(dialog).getByText("Informe o nome da escola.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome da escola *")).toHaveAttribute("aria-invalid", "true");
    expect(rpc("save_school")).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText("Nome da escola *"), { target: { value: " Encontro " } });
    fireEvent.change(within(dialog).getByLabelText("Título da aula 1"), { target: { value: "Cruz" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar aula" }));
    fireEvent.change(within(dialog).getByLabelText("Título da aula 2"), { target: { value: "Perdão" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover a aula 2 para cima" }));
    respondToRpc("save_school", { data: SCHOOL_ID });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar escola" }));
    await waitFor(() => expect(address()).toBe(`/schools/${SCHOOL_ID}`));
    expect(rpc("save_school")[0]?.args).toMatchObject({ _id: null, _name: "Encontro", _lesson_titles: ["Perdão", "Cruz"] });
  });

  it("a recusa do servidor vai para o campo dela, e o digitado fica", async () => {
    const dialog = await openForm();
    fireEvent.change(within(dialog).getByLabelText("Nome da escola *"), { target: { value: "Encontro" } });
    respondToRpc("save_school", { error: refusal("school_name_taken", "Já existe uma escola com este nome.", { field: "name" }) });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar escola" }));
    expect(await within(dialog).findByText("Já existe uma escola com este nome.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome da escola *")).toHaveValue("Encontro");
  });
});

describe("página da escola (T2)", () => {
  it("quem só vê o catálogo não tem ações nem a seção Turmas vazia", async () => {
    permissions = ["view_schools"];
    renderSchool({ required_by_names: ["Universidade da Vida"] });
    expect(await screen.findByRole("heading", { level: 1, name: "Pré-Encontro" })).toBeInTheDocument();
    expect(screen.getByText("Boas-vindas")).toBeInTheDocument();
    expect(screen.getByText("Sem título")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Ações de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Turmas" })).not.toBeInTheDocument();
    expect(screen.queryByText("É pré-requisito de")).not.toBeInTheDocument();
  });

  it("quem só vê o catálogo vê as turmas com inscrições, com o link da página delas (ESC-39)", async () => {
    permissions = ["view_schools"];
    respondToRpc("school_open_classes", {
      data: [
        { id: CLASS_ID, name: "2027.1", start_date: "2027-02-01", end_date: "2027-04-30", teacher_names: ["Paulo Ramos"], amount: 50, blocked_code: null, last_day: "2027-02-10" },
        { id: "c2", name: "2027.2", start_date: "2027-05-01", end_date: "2027-07-30", teacher_names: [], amount: 0, blocked_code: "sold_out", last_day: "2027-05-10" },
      ],
    });
    renderSchool({ has_open_registrations: true });
    const link = await screen.findByRole("link", { name: "Abrir página de inscrição da turma 2027.1" });
    expect(link).toHaveAttribute("href", `/register/class/${CLASS_ID}`);
    const [first, second] = [link, screen.getByRole("link", { name: /turma 2027\.2/ })].map((item) => item.closest("li"));
    expect(first).toHaveTextContent(/Inscrições abertas.*Paulo Ramos.*R\$\s50,00.*Inscrições até 10\/02\/2027/);
    expect(second).toHaveTextContent(/Esgotado.*Gratuito/);
  });

  it("sem 'Criar Escolas', o gestor edita e desativa, mas não exclui (GER-02)", async () => {
    permissions = ["manage_schools"];
    renderSchool();
    const labels = within(await openMenu()).getAllByRole("menuitem").map((item) => item.textContent);
    expect(labels).toEqual(["Editar", "Desativar"]);
  });

  it("com turmas, excluir abre o bloqueio e leva às turmas da escola", async () => {
    renderSchool({ open_classes_count: 1 }, [classRow()]);
    await choose("Excluir");
    fireEvent.click(await screen.findByRole("button", { name: "Ver turmas desta escola" }));
    await waitFor(() => expect(address()).toBe(`/classes?school=${SCHOOL_ID}`));
    expect(rpc("delete_school")).toHaveLength(0);
  });

  it("desativar confirma antes e chama a RPC uma vez", async () => {
    renderSchool();
    respondToRpc("set_school_active", { data: null });
    await choose("Desativar");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desativar escola" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Escola desativada." }));
    expect(rpc("set_school_active").map((call) => call.args)).toEqual([{ _id: SCHOOL_ID, _is_active: false }]);
  });

  it("escola inativa não abre turma; a que não se vê tem uma mensagem só", async () => {
    const { unmount } = renderSchool({ is_active: false });
    expect(await screen.findByText("Esta escola está inativa. Reative-a para abrir turmas.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nova turma" })).not.toBeInTheDocument();
    unmount();
    resetFakeSupabase();
    respondTable("schools_view", null);
    renderAt(`/schools/${SCHOOL_ID}`);
    expect(await screen.findByText("Escola não encontrada ou você não tem acesso.")).toBeInTheDocument();
  });
});

describe("Turmas (T4 e T5)", () => {
  it("lista só as turmas que a pessoa gere ou leciona; 'Lançar chamada' é de quem leciona", async () => {
    respondTable(
      "school_classes_view",
      [classRow({ viewer_is_teacher: true }), classRow({ id: "c2", name: "2027.2" })],
      2,
    );
    renderAt("/classes?status=open");
    expect(await screen.findByRole("link", { name: "2027.1" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Lançar chamada/ }).map((link) => link.getAttribute("href"))).toEqual([
      `/classes/${CLASS_ID}?tab=attendance`,
    ]);
    const calls = fakeQueries()[0]?.calls;
    expect(calls).toContainEqual(["in", "viewer_role", ["manager", "teacher"]]);
    expect(calls).toContainEqual(["eq", "is_closed", false]);
  });

  it("o professor sem turma lê o vazio dele e não cria turma", async () => {
    permissions = [];
    respondTable("school_classes_view", [], 0);
    renderAt("/classes");
    expect(await screen.findByText("Você não é professor de nenhuma turma.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nova turma" })).not.toBeInTheDocument();
  });

  it("pela escola, a turma nova já vem com ela e diz quantas aulas recebe; os obrigatórios são apontados juntos", async () => {
    renderSchool();
    fireEvent.click(await screen.findByRole("button", { name: "Nova turma" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova turma" });
    expect(dialog).toHaveTextContent("A turma vai receber as 2 aulas de Pré-Encontro.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar turma" }));
    for (const message of ["Informe o nome da turma.", "Informe a data de início.", "Informe a data de fim.", "Escolha pelo menos um professor."]) {
      expect(within(dialog).getByText(message)).toBeInTheDocument();
    }
    expect(within(dialog).getByText("Confira os campos destacados (4).")).toBeInTheDocument();
    expect(rpc("save_school_class")).toHaveLength(0);
  });

  it("cria a turma com o professor escolhido e abre a página dela na aba Turma", async () => {
    renderSchool();
    respondToRpc("person_options", { data: [{ member_id: "t1", name: "Paulo Ramos" }] });
    respondToRpc("save_school_class", { data: CLASS_ID });
    fireEvent.click(await screen.findByRole("button", { name: "Nova turma" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova turma" });
    fireEvent.change(within(dialog).getByLabelText("Nome da turma *"), { target: { value: "2027.1" } });
    fireEvent.change(within(dialog).getByLabelText("Início das aulas *"), { target: { value: "2027-02-01" } });
    fireEvent.change(within(dialog).getByLabelText("Fim das aulas *"), { target: { value: "2027-04-30" } });
    const teachers = within(dialog).getByLabelText("Professores *");
    fireEvent.focus(teachers);
    fireEvent.keyDown(teachers, { key: "ArrowDown" });
    fireEvent.click(await screen.findByText("Paulo Ramos"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar turma" }));
    await waitFor(() => expect(address()).toBe(`/classes/${CLASS_ID}?tab=class`));
    expect(rpc("save_school_class")[0]?.args).toMatchObject({
      _id: null,
      _school_id: SCHOOL_ID,
      _teacher_ids: ["t1"],
      _start_date: "2027-02-01",
      _meeting_day: null,
    });
  });
});
