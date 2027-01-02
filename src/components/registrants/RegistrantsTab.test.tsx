import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeRpcs, resetFakeSupabase, respondToRpc, type FakeError } from "@/test/fake-supabase";
import { managerRow, teacherRow } from "@/test/registrants-fixture";
import type { PermissionAction } from "@/lib/access/permissions";
import type { ManagerRow } from "@/lib/registrants/registrant";
import { RegistrantsTab } from "./RegistrantsTab";

// A aba Inscritos (T17), com respostas simuladas.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
let permissions: PermissionAction[] = [];
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: { permissions } }) }));

const TARGET = { kind: "class", id: "bbbbbbbb-0000-4000-8000-000000000001" } as const;
const ANA = managerRow({ enrollment_step: "awaiting_approval", member_cpf: "52998224725", receipt_number: "UV-2027-000123", registered_by_name: "Carla" });
const BIA = managerRow({ id: "r2", member_name: "Bia Reis", enrollment_step: "pending", step_reason: "Falta o pré-requisito." });
const CAIO = managerRow({ id: "r3", member_name: "Caio Dias", enrollment_step: "enrolled", enrollment_id: "e3", enrollment_status: "approved" });
const SUMMARY = {
  configured: true, state: "open", capacity: 25, occupied: 18, seats_left: 7, last_day: "2027-02-01", enrollment_mode: "approval",
  accepts_guests: false, is_paid: false, blocked: null, price: { amount: 0, until: null, next_amount: null, next_from: null },
};
const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023", message, hint: "app_error", details: JSON.stringify({ code, ...detail }),
});

const originalWidth = window.innerWidth;
const setWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });

function respond(rows: ManagerRow[], summary: Record<string, unknown> = {}) {
  for (let times = 0; times < 4; times += 1) {
    respondToRpc("registrations_list", { data: rows });
    respondToRpc("registrations_list_count", { data: rows.length });
    respondToRpc("registration_target_summary", { data: { ...SUMMARY, ...summary } });
  }
}
function respondTeacher(summary: Record<string, unknown> = {}) {
  for (let times = 0; times < 4; times += 1) {
    respondToRpc("class_registrations_teacher_list", { data: [teacherRow({ enrollment_step: "awaiting_approval" })] });
    respondToRpc("registration_target_summary", { data: { ...SUMMARY, price: undefined, ...summary } });
  }
}

const Address = () => <output data-testid="address">{useLocation().search}</output>;
const onViewApproved = vi.fn();
function renderTab({ isManager = true, canChange = true, url = "/?tab=registrations" } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Address />
        <RegistrantsTab target={TARGET} isManager={isManager} canChange={canChange} today="2027-01-02" onViewApproved={onViewApproved} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const rpc = (fn: string) => fakeRpcs().filter((call) => call.fn === fn);
const total = () => screen.getAllByRole("status").map((status) => status.textContent).find((text) => text?.includes("inscrito"));
const chooseAction = async (name: string, action: string) => {
  const button = await screen.findByRole("button", { name: `Ações de ${name}` });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: action }));
};

beforeEach(() => {
  resetFakeSupabase();
  toast.mockClear();
  onViewApproved.mockClear();
  permissions = [];
  setWidth(1280);
});
afterEach(() => setWidth(originalWidth));

describe("a lista (UX-EE-04, INS-22)", () => {
  it("a ocupação, o total e as linhas em tabela; o CPF só com 'Ver Dados Sensíveis'", async () => {
    permissions = ["view_sensitive_data"];
    respond([ANA, BIA]);
    const { unmount } = renderTab();
    expect(await screen.findByText("Ocupadas 18 de 25")).toBeInTheDocument();
    await waitFor(() => expect(total()).toBe("2 inscritos"));
    // O CPF fica embaixo do nome: uma coluna a mais cortaria as outras em 1280 px.
    expect(screen.queryByRole("columnheader", { name: "CPF" })).not.toBeInTheDocument();
    expect(screen.getByText("CPF 529.982.247-25").closest("td")).toHaveTextContent("Ana Lima");
    expect(screen.getByText("UV-2027-000123")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Falta o pré-requisito.")).toBeInTheDocument();
    unmount();
    permissions = [];
    renderTab();
    await waitFor(() => expect(total()).toBe("2 inscritos"));
    expect(screen.queryByText(/^CPF/)).not.toBeInTheDocument();
  });

  it("os filtros da URL vão ao servidor; sem resultado, 'Limpar filtros' traz todos", async () => {
    respond([]);
    renderTab({ url: "/?tab=registrations&registration=confirmed&step=pending&q=ana" });
    expect(await screen.findByText("Nenhuma inscrição para estes filtros.")).toBeInTheDocument();
    expect(rpc("registrations_list")[0].args).toMatchObject({
      _kind: "class", _id: TARGET.id, _statuses: ["confirmed"], _steps: ["pending"], _limit: 25, _offset: 0,
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Limpar filtros" })[0]);
    expect(await screen.findByText("Nenhuma inscrição ainda.")).toBeInTheDocument();
    expect(screen.getByTestId("address")).toHaveTextContent(/^\?tab=registrations$/);
  });

  it("num link com a célula, o painel também a tira", async () => {
    respond([ANA]);
    renderTab({ url: "/?tab=registrations&cell=cccccccc-0000-4000-8000-000000000001" });
    fireEvent.click(await screen.findByRole("button", { name: /^Filtros/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Tirar o filtro de célula" }));
    expect(screen.getByLabelText("Ministério da célula")).toHaveFocus();
    expect(screen.getByTestId("address")).toHaveTextContent(/^\?tab=registrations$/);
  });

  it("a falha oferece tentar de novo", async () => {
    respondToRpc("registrations_list", { error: { code: "XX000", message: "x" } });
    respondToRpc("registrations_list_count", { data: 0 });
    respond([ANA]);
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: /Tentar/ }));
    expect(await screen.findByText("Ana Lima")).toBeInTheDocument();
  });
});

describe("o professor (ESC-16, UX-EE-50)", () => {
  it("vê o nome, o estado e a matrícula, e só inscreve", async () => {
    respondTeacher({ is_paid: true });
    renderTab({ isManager: false });
    const row = (await screen.findByText("Ana Lima")).closest("tr");
    expect(row).toHaveTextContent("Confirmada");
    expect(row).toHaveTextContent("Aguardando aprovação");
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Inscrito", "Situação"]);
    expect(screen.queryByRole("button", { name: /Ações de|aprovar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(rpc("registrations_list")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Inscrever pessoa" }));
    const dialog = await screen.findByRole("dialog", { name: "Inscrever pessoa" });
    expect(within(dialog).getByText("Esta turma é paga.")).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent("R$");
    expect(dialog).not.toHaveTextContent("A vaga fica reservada");
  });

  it("depois do fim da lista, o total vem da primeira linha", async () => {
    respondToRpc("class_registrations_teacher_list", { data: [] }, { data: [teacherRow({ total_count: 26 })] }, { data: [teacherRow({ total_count: 26 })] });
    respondToRpc("registration_target_summary", { data: SUMMARY });
    renderTab({ isManager: false, url: "/?tab=registrations&page=3" });
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("page=2"));
  });
});

describe("aprovar, recusar e cancelar (ESC-39, INS-15, UX-EE-27, UX-EE-28)", () => {
  it("aprovar em lote, tudo ou nada: a recusa lista os motivos e a seleção fica", async () => {
    respond([ANA, BIA]);
    respondToRpc(
      "registration_approve",
      { error: refusal("batch_refused", "Nenhuma matrícula foi aprovada.", { items: [{ id: "r2", name: "Bia Reis", code: "x", message: "Falta o pré-requisito." }] }) },
      { data: 1 },
    );
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "Selecionar 2 para aprovar" }));
    const approve = screen.getByRole("button", { name: "Aprovar (2)" });
    fireEvent.click(approve);
    const dialog = await screen.findByRole("alertdialog", { name: "Aprovar 2 matrículas?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Aprovar 2" }));
    expect(await within(dialog).findByText("Bia Reis: Falta o pré-requisito.")).toBeInTheDocument();
    expect(within(dialog).getByText("Nenhuma matrícula foi aprovada.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retirar 1 da seleção" }));
    expect(screen.getByRole("checkbox", { name: "Selecionar Ana Lima" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Selecionar Bia Reis" })).not.toBeChecked();
    // O rótulo muda, o botão é o mesmo: o foco volta a ele.
    expect(screen.getByRole("button", { name: "Aprovar (1)" })).toBe(approve);
    await waitFor(() => expect(approve).toHaveFocus());
    fireEvent.click(approve);
    fireEvent.click(await screen.findByRole("button", { name: "Aprovar matrícula" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Matrícula aprovada." }));
    expect(rpc("registration_approve").map((call) => call.args)).toEqual([{ _ids: ["r1", "r2"] }, { _ids: ["r1"] }]);
  });

  it.each([
    ["a pessoa continua na lista: o foco vai ao nome dela", [{ ...ANA, enrollment_step: "enrolled" as const, enrollment_id: "e1" }], () => screen.getByText("Ana Lima")],
    ["a pessoa sai da lista: o foco vai à busca", [BIA], () => screen.getByRole("searchbox", { name: "Buscar inscrito" })],
  ])("aprovada pelo cartão, %s", async (_, after: ManagerRow[], target) => {
    setWidth(360);
    respondToRpc("registrations_list", { data: [ANA] }, { data: after });
    respondToRpc("registrations_list_count", { data: 1 }, { data: 1 });
    respondToRpc("registration_target_summary", { data: SUMMARY }, { data: SUMMARY });
    respondToRpc("registration_approve", { data: 1 });
    renderTab();
    const button = await screen.findByRole("button", { name: "Aprovar matrícula de Ana Lima" });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "Aprovar matrícula" }));
    await waitFor(() => expect(target()).toHaveFocus());
  });

  it("recusar exige o motivo, com o foco no campo", async () => {
    respond([ANA]);
    respondToRpc("registration_refuse", { data: null });
    renderTab();
    await chooseAction("Ana Lima", "Recusar");
    const dialog = await screen.findByRole("alertdialog", { name: "Recusar a matrícula de Ana Lima?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Recusar matrícula" }));
    const reason = within(dialog).getByLabelText("Motivo *");
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/Informe o motivo da recusa\./);
    expect(rpc("registration_refuse")).toHaveLength(0);
    fireEvent.change(reason, { target: { value: "Fora do perfil" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Recusar matrícula" }));
    await waitFor(() => expect(rpc("registration_refuse")[0].args).toEqual({ _id: "r1", _reason: "Fora do perfil" }));
  });

  it("cancelar: o aluno também sai da turma; o aprovado leva aos aprovados", async () => {
    respond([managerRow({ enrollment_step: "enrolled", enrollment_id: "e1", enrollment_status: "in_progress" }), CAIO]);
    respondToRpc("registration_cancel", { data: null });
    renderTab();
    await chooseAction("Ana Lima", "Cancelar inscrição");
    const dialog = await screen.findByRole("alertdialog", { name: "Cancelar a inscrição de Ana Lima?" });
    expect(within(dialog).getByText("Ela também sai da turma.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Manter inscrição" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar inscrição" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Inscrição cancelada." }));
    await chooseAction("Caio Dias", "Cancelar inscrição");
    fireEvent.click(await screen.findByRole("button", { name: "Ver aprovados" }));
    await waitFor(() => expect(onViewApproved).toHaveBeenCalled());
    expect(rpc("registration_cancel")).toHaveLength(1);
  });

  it("na turma encerrada, só consulta", async () => {
    respond([ANA, CAIO]);
    renderTab({ canChange: false });
    await screen.findByText("Ana Lima");
    await screen.findByText("Ocupadas 18 de 25");
    expect(screen.queryByRole("button", { name: /Ações de|Inscrever pessoa|aprovar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("no celular, aprovar e recusar ficam no cartão, e a seleção tem o próprio modo", async () => {
    setWidth(360);
    respond([ANA]);
    renderTab();
    expect(await screen.findByRole("button", { name: "Aprovar matrícula de Ana Lima" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recusar matrícula de Ana Lima" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    expect(screen.getByRole("button", { name: "Cancelar seleção" })).toHaveFocus();
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar Ana Lima" }));
    expect(screen.getByRole("button", { name: "Aprovar (1)" })).toBeEnabled();
  });
});

describe("inscrever pessoa (INS-28, UX-EE-47)", () => {
  const open = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Inscrever pessoa" }));
    return screen.findByRole("dialog", { name: "Inscrever pessoa" });
  };

  it("quem não pode vem desabilitado com o motivo; o escolhido é inscrito pela equipe", async () => {
    respond([]);
    respondToRpc("person_options", {
      data: [
        { member_id: "m1", name: "Davi Luz", in_consolidation: false, block_code: null, block_message: null },
        { member_id: "m2", name: "Eva Sol", in_consolidation: false, block_code: "already", block_message: "Já tem uma inscrição." },
      ],
    });
    respondToRpc("registration_submit", {
      data: { result: "ok", registration: { id: "x", status: "confirmed", amount: 0, expires_at: null, enrollment_step: "awaiting_approval", made_by: "other", receipt_number: null, receipt_method: null } },
    });
    renderTab();
    const dialog = await open();
    expect(await within(dialog).findByRole("radio", { name: /Eva Sol/ })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /Eva Sol/ })).toHaveAccessibleDescription("Já tem uma inscrição.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscrever" }));
    const search = within(dialog).getByLabelText("Buscar pessoa pelo nome");
    await waitFor(() => expect(search).toHaveFocus());
    expect(search).toBeInvalid();
    expect(search).toHaveAccessibleDescription("Escolha a pessoa.");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Davi Luz" }));
    expect(within(dialog).queryByText("Escolha a pessoa.")).not.toBeInTheDocument();
    expect(search).toBeValid();
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscrever" }));
    await waitFor(() => expect(rpc("registration_submit")[0]?.args).toMatchObject({ _kind: "class", _channel: "staff", _member_id: "m1" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Inscrição feita. A matrícula aguarda aprovação." }));
  });

  it("com pagamento pendente, termina no link para a pessoa pagar", async () => {
    respond([], { is_paid: true, price: { amount: 120, until: null, next_amount: null, next_from: null } });
    respondToRpc("person_options", { data: [{ member_id: "m1", name: "Davi Luz", in_consolidation: false, block_code: null, block_message: null }] });
    respondToRpc("registration_submit", {
      data: { result: "ok", registration: { id: "x", status: "pending_payment", amount: 120, expires_at: "2027-02-02T02:59:00Z", enrollment_step: null, made_by: "other", receipt_number: null, receipt_method: null } },
    });
    renderTab();
    const dialog = await open();
    expect(dialog).toHaveTextContent(/Valor de hoje: R\$\s120,00/);
    expect(within(dialog).getByText("A vaga fica reservada até 01/02/2027.")).toBeInTheDocument();
    fireEvent.click(await within(dialog).findByRole("radio", { name: "Davi Luz" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscrever" }));
    const done = await screen.findByRole("dialog", { name: "Falta o pagamento" });
    expect(within(done).getByText("Inscrição feita. Falta o pagamento.")).toBeInTheDocument();
    expect(within(done).getByRole("button", { name: "Copiar link da inscrição" })).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("recusada, a lista atrás confere as vagas; sem permissão, avisa e fecha", async () => {
    respond([]);
    for (let i = 0; i < 2; i += 1) respondToRpc("person_options", { data: [{ member_id: "m1", name: "Davi Luz", in_consolidation: false, block_code: null, block_message: null }] });
    respondToRpc("registration_submit", { error: refusal("sold_out", "Vagas esgotadas.") }, { error: { code: "42501", message: "x" } });
    renderTab();
    const dialog = await open();
    fireEvent.click(await within(dialog).findByRole("radio", { name: "Davi Luz" }));
    const before = rpc("registration_target_summary").length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscrever" }));
    expect(await within(dialog).findByText("Vagas esgotadas.")).toBeInTheDocument();
    await waitFor(() => expect(rpc("registration_target_summary").length).toBeGreaterThan(before));
    fireEvent.click(within(dialog).getByRole("button", { name: "Inscrever" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("com as inscrições encerradas, a mensagem no lugar do botão", async () => {
    respond([], { blocked: { code: "deadline_passed", message: "As inscrições estão encerradas." } });
    renderTab();
    expect(await screen.findByText(/As inscrições estão encerradas\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inscrever pessoa" })).not.toBeInTheDocument();
  });
});
