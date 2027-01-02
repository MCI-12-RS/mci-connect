import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeRpcs, resetFakeSupabase, respondToRpc, type FakeError } from "@/test/fake-supabase";
import type { ConsolidationPerson, ConsolidationRow } from "@/lib/consolidation/person";
import Consolidation from "./Consolidation";

// Em Consolidação (T19): a lista, concluir, editar e excluir, com respostas simuladas.

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: { ...fakeSupabase, functions: { invoke } } };
});
vi.mock("@/components/AppLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/auth/session-check", () => ({ requestSessionCheck: vi.fn(), requestGate: vi.fn() }));

const originalWidth = window.innerWidth;
const setWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });

const ana: ConsolidationRow = {
  member_id: "ana",
  name: "Ana Duarte",
  mobile_whatsapp: "51999990000",
  email: null,
  registration_source: "class_registration",
  registration_source_id: "t1",
  registration_source_name: "UV · 2027.1",
  created_at: "2027-03-02T12:00:00Z",
};
const anaPerson: ConsolidationPerson = {
  ...ana,
  gender: "F",
  birth_date: "1990-05-10",
  sensitive_visible: false,
  cpf: null,
  phone: null,
  street: null,
  number: null,
  complement: null,
  zip_code: null,
  neighborhood: null,
  city: null,
  state: null,
  instagram: null,
  notes: null,
  updated_at: null,
};

const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023",
  message,
  hint: "app_error",
  details: JSON.stringify({ code, ...detail }),
});
const functionError = (status: number, body: unknown) =>
  invoke.mockResolvedValueOnce({
    data: null,
    error: Object.assign(new Error("non-2xx"), {
      name: "FunctionsHttpError",
      context: new Response(JSON.stringify(body), { status }),
    }),
  });

const Address = () => <output data-testid="address">{useLocation().search}</output>;
const rpc = (fn: string) => fakeRpcs().filter((call) => call.fn === fn);

function renderPage(search = "", rows: ConsolidationRow[] = [ana]) {
  for (let times = 0; times < 4; times += 1) {
    respondToRpc("consolidation_list", { data: rows });
    respondToRpc("consolidation_list_count", { data: rows.length });
  }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/consolidation${search}`]}>
        <Address />
        <Consolidation />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const choose = async (action: string) => {
  const button = await screen.findByRole("button", { name: "Ações de Ana Duarte" });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: action }));
};

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => {
  resetFakeSupabase();
  invoke.mockReset();
  toast.mockClear();
  setWidth(1280);
});
afterEach(() => setWidth(originalWidth));

describe("a lista (T19, UX-EE-44)", () => {
  it("em cartões no celular: celular, origem, turma e a data do cadastro", async () => {
    setWidth(360);
    renderPage();
    const card = (await screen.findByText("Ana Duarte")).closest("li");
    for (const text of ["(51) 99999-0000", "Inscrição em turma", "UV · 2027.1", "Desde 02/03/2027"]) expect(card).toHaveTextContent(text);
    expect(screen.getByText("1 pessoa", { selector: "[role=status]" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("em tabela a partir de 1280 px, com a busca, a origem e a página da URL no servidor", async () => {
    renderPage("?q=ana&source=class_registration");
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(rpc("consolidation_list")[0]?.args).toEqual({
      _search: ["%ana%"],
      _registration_sources: ["class_registration"],
      _limit: 25,
      _offset: 0,
    });
    expect(rpc("consolidation_list_count")[0]?.args).toEqual({ _search: ["%ana%"], _registration_sources: ["class_registration"] });
  });

  it("no celular, o chip tira a origem da URL", async () => {
    setWidth(360);
    renderPage("?source=event_registration");
    fireEvent.click(await screen.findByRole("button", { name: /Origem: Inscrição em evento/ }));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(/^$/));
  });

  it("vazia, o texto da tela", async () => {
    renderPage("", []);
    expect(await screen.findByText("Ninguém em consolidação.")).toBeInTheDocument();
  });

  it("com a busca sem resultado, oferece limpar os filtros", async () => {
    renderPage("?q=zz", []);
    expect(await screen.findByText("Nenhuma pessoa encontrada com estes filtros.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Limpar filtros" }).length).toBeGreaterThan(0);
  });

  it("a falha da leitura oferece tentar de novo", async () => {
    respondToRpc("consolidation_list", { error: { code: "", message: "TypeError: Failed to fetch" } });
    renderPage();
    expect(await screen.findByText("Não foi possível carregar as pessoas em consolidação.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Ana Duarte")).toBeInTheDocument();
  });
});

describe("concluir (GER-07, UX-EE-43)", () => {
  const openConclude = async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Concluir consolidação de Ana Duarte" }));
    return screen.findByRole("dialog", { name: "Concluir consolidação" });
  };
  const submit = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Concluir consolidação" }));
  const chooseLeader = async (dialog: HTMLElement) => {
    respondToRpc("consolidation_leader_options", { data: [{ member_id: "gil", name: "Gil Souza" }] });
    const input = within(dialog).getByLabelText("Líder *");
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "Gil Souza" }));
  };

  it("sem líder, o erro fica no campo e nada é enviado", async () => {
    const dialog = await openConclude();
    submit(dialog);
    expect(await within(dialog).findByText("Escolha o líder para concluir a consolidação.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Líder *")).toHaveAttribute("aria-invalid", "true");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("envia a pessoa e o líder, avisa e fecha", async () => {
    const dialog = await openConclude();
    await chooseLeader(dialog);
    invoke.mockResolvedValueOnce({ data: { member: { id: "ana" }, replayed: false }, error: null });
    submit(dialog);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Consolidação concluída." }));
    expect(invoke.mock.calls[0]?.[0]).toBe("consolidation-conclude");
    expect(invoke.mock.calls[0]?.[1].body).toEqual({ memberId: "ana", leaderId: "gil" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("a recusa do líder vai ao campo; a queda de conexão mantém o diálogo e repete o mesmo envio", async () => {
    const dialog = await openConclude();
    await chooseLeader(dialog);
    functionError(400, { error: "O líder escolhido não está mais disponível.", code: "leader_not_available", field: "leader_id" });
    submit(dialog);
    expect(await within(dialog).findByText("O líder escolhido não está mais disponível.")).toBeInTheDocument();

    invoke.mockResolvedValueOnce({ data: null, error: new TypeError("Failed to fetch") });
    submit(dialog);
    expect(await within(dialog).findByText(/Verifique a conexão e tente de novo/)).toBeInTheDocument();
    invoke.mockResolvedValueOnce({ data: { member: { id: "ana" }, replayed: true }, error: null });
    submit(dialog);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Consolidação concluída." }));
    expect(invoke.mock.calls[2]?.[1].body).toEqual(invoke.mock.calls[1]?.[1].body);
  });

  it("quem já saiu da lista: o aviso do servidor, e o diálogo fecha", async () => {
    const dialog = await openConclude();
    await chooseLeader(dialog);
    functionError(404, { error: "Esta pessoa não está mais em consolidação.", code: "consolidation_person_not_found" });
    submit(dialog);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Esta pessoa não está mais em consolidação." }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("excluir (UX-EE-43)", () => {
  it("com inscrição ou matrícula ativa, abre o bloqueio com as turmas e os eventos", async () => {
    renderPage();
    await choose("Excluir");
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir o cadastro de Ana Duarte?" });
    respondToRpc("delete_consolidation_person", {
      error: refusal("person_has_active_enrollment", "x", { classes: ["UV · 2027.1", "Congresso"] }),
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir cadastro" }));
    expect(await screen.findByText("Não é possível excluir Ana Duarte")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(expect.arrayContaining(["UV · 2027.1", "Congresso"]));
    expect(toast).not.toHaveBeenCalled();
  });

  it("sem impedimento, exclui e avisa", async () => {
    renderPage();
    await choose("Excluir");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir cadastro" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Cadastro excluído." }));
    expect(rpc("delete_consolidation_person")[0]?.args).toEqual({ _member_id: "ana" });
  });
});

describe("editar dados (INS-22)", () => {
  const openEdit = async (person: Partial<ConsolidationPerson> = {}) => {
    renderPage();
    respondToRpc("consolidation_person", { data: [{ ...anaPerson, ...person }] });
    await choose("Editar dados");
    await screen.findByLabelText("Nome *");
    return screen.getByRole("dialog", { name: "Editar dados" });
  };
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

  it("sem 'Ver Dados Sensíveis': o celular e o e-mail, sem CPF, telefone, endereço nem bloco ministerial; a origem só leitura", async () => {
    const dialog = await openEdit();
    expect(dialog).toHaveTextContent("Origem do cadastro: Inscrição em turma · UV · 2027.1");
    expect(screen.getByLabelText("Celular / WhatsApp")).toHaveValue("(51) 99999-0000");
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    for (const label of ["CPF", "Telefone", "Rua", "Líder *", "Cônjuge"]) expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
  });

  it("sem ver o CPF, o celular antigo ilegível é avisado, mas não a falta de identificador", async () => {
    await openEdit({ mobile_whatsapp: "98887777" });
    expect(document.getElementById("mobile_whatsapp-warning")).not.toBeNull();
    expect(document.getElementById("identification-warning")).toBeNull();
  });

  it("com 'Ver Dados Sensíveis', também o CPF e o endereço", async () => {
    await openEdit({ sensitive_visible: true });
    expect(screen.getByLabelText("CPF")).toBeInTheDocument();
    expect(screen.getByLabelText("CEP")).toBeInTheDocument();
  });

  it("grava só o que mudou", async () => {
    await openEdit();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    respondToRpc("save_consolidation_person", { data: true });
    save();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Dados atualizados." }));
    expect(rpc("save_consolidation_person")[0]?.args).toEqual({ _member_id: "ana", _person: { email: "ana@exemplo.com" } });
  });

  it("sem mudança, nada é enviado", async () => {
    await openEdit();
    save();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Nenhuma alteração para salvar." }));
    expect(rpc("save_consolidation_person")).toHaveLength(0);
  });

  it("sem ver o CPF, 'nenhum identificador' fica para o servidor, que pode aceitar", async () => {
    await openEdit();
    fireEvent.change(screen.getByLabelText("Celular / WhatsApp"), { target: { value: "" } });
    respondToRpc("save_consolidation_person", {
      error: refusal("identifier_required", "Informe o celular, o e-mail ou o CPF.", { field: "identification" }),
    });
    save();
    await waitFor(() => expect(document.getElementById("identification-error")).not.toBeNull());
    expect(rpc("save_consolidation_person")[0]?.args).toMatchObject({ _person: { mobile_whatsapp: null } });
  });

  it("o valor em uso vai ao campo", async () => {
    await openEdit();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    respondToRpc("save_consolidation_person", { error: refusal("value_in_use", "x", { fields: ["email"] }) });
    save();
    await waitFor(() => expect(document.getElementById("email-error")).not.toBeNull());
    expect(toast).not.toHaveBeenCalled();
  });

  it("quem já saiu da lista enquanto editava: o aviso, e o formulário fecha", async () => {
    await openEdit();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    respondToRpc("save_consolidation_person", { error: refusal("consolidation_person_not_found", "x") });
    save();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Esta pessoa não está mais em consolidação." }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
