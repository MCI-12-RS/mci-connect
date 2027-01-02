import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeRpcs, resetFakeSupabase, respondToRpc, type FakeError } from "@/test/fake-supabase";
import type { PermissionAction } from "@/lib/access/permissions";
import ChurchEventDetail from "./ChurchEventDetail";
import ChurchEvents from "./ChurchEvents";

// Eventos (T11) e a página do evento (T12), com respostas simuladas.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/components/AppLayout", () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
let permissions: PermissionAction[] = [];
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: { permissions, teaches_class: false } }) }));

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const GIL: PermissionAction[] = ["create_events", "manage_events"];
const TITLE = "Conferência de Jovens";

const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023",
  message,
  hint: "app_error",
  details: JSON.stringify({ code, ...detail }),
});
const listRow = (overrides: Record<string, unknown> = {}) => ({
  id: EVENT_ID, title: TITLE, starts_at: "2027-03-10T22:00:00Z", ends_at: null, location: "Templo", image_path: null,
  is_cancelled: false, blocked_code: null, amount: 0, seats_left: null, last_day: "2027-03-10", my_status: null, total_count: 1, ...overrides,
});
const eventPage = (overrides: Record<string, unknown> = {}) => ({
  kind: "event", id: EVENT_ID, name: TITLE, state: "open", description: "Três noites de celebração.", image_path: null,
  starts_at: "2027-03-10T22:00:00Z", ends_at: null, location: "Templo", blocked: null, viewer: { role: null }, today: "2027-02-10", details: true, accepts_guests: true,
  last_day: "2027-03-10", price: { amount: 50, until: null, next_amount: null, next_from: null },
  self: { registration: null, enrollment_status: null, registered_directly: false, problem: null }, ...overrides,
});
const managed = (overrides: Record<string, unknown> = {}) => eventPage({ viewer: { role: "manager" }, ...overrides });
const eventConfig = (overrides: Record<string, unknown> = {}) => ({
  payments_ready: false, receipt_prefix: null, is_cancelled: false, has_started: false, starts_at_local: "2027-03-10T19:00:00", ends_at_local: null,
  active_registrations: 0,
  settings: { is_open: true, accepts_guests: true, prices: [{ amount: 0, until: null }], methods: null }, ...overrides,
});
const respondList = (rows: unknown[]) => {
  for (let times = 0; times < 4; times += 1) respondToRpc("church_events_list", { data: rows });
};
const respondEvent = (data: unknown, config: unknown = eventConfig()) => {
  for (let times = 0; times < 4; times += 1) {
    respondToRpc("registration_page", { data });
    respondToRpc("registration_config", { data: config });
    respondToRpc("server_weeks", { data: [{ today: "2027-02-10" }] });
  }
};

const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};
function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <Routes>
          <Route path="/church-events" element={<ChurchEvents />} />
          <Route path="/church-events/:id" element={<ChurchEventDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const rpc = (fn: string) => fakeRpcs().filter((call) => call.fn === fn);
const openMenu = async () => {
  const button = await screen.findByRole("button", { name: `Ações de ${TITLE}` });
  fireEvent.keyDown(button, { key: "Enter" });
  return screen.findByRole("menu");
};
const choose = async (action: string) => fireEvent.click(within(await openMenu()).getByRole("menuitem", { name: action }));
const renderEvent = (data: unknown, config?: unknown) => {
  respondEvent(data, config);
  renderAt(`/church-events/${EVENT_ID}`);
};

beforeEach(() => {
  resetFakeSupabase();
  toast.mockClear();
  permissions = [];
});

describe("Eventos (T11)", () => {
  it("vazio: a mensagem, e 'Criar evento' só para quem cria (UX-EE-02, UX-EE-03)", async () => {
    respondList([]);
    const { unmount } = renderAt("/church-events");
    expect(await screen.findByText("Nenhum evento no momento.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Criar evento" })).not.toBeInTheDocument();
    unmount();
    permissions = ["manage_events"];
    renderAt("/church-events");
    await screen.findByText("Nenhum evento no momento.");
    expect(screen.queryByRole("button", { name: "Criar evento" })).not.toBeInTheDocument();
  });

  it("avisa quem tem uma inscrição aguardando pagamento", async () => {
    respondList([]);
    respondToRpc("my_registrations_count", { data: 1 });
    renderAt("/church-events");
    expect(await screen.findByText("Você tem uma inscrição aguardando pagamento.")).toBeInTheDocument();
    expect(rpc("my_registrations_count")[0].args).toEqual({ _statuses: ["pending_payment"] });
  });

  it("os cartões dizem a data, o local, o valor e o estado, e abrem a página", async () => {
    respondList([
      listRow({ total_count: 2 }),
      listRow({ id: OTHER_ID, title: "Retiro", ends_at: "2027-03-12T22:00:00Z", amount: 50, blocked_code: "sold_out", total_count: 2 }),
    ]);
    renderAt("/church-events");
    const [first, second] = await screen.findAllByRole("listitem");
    expect(first).toHaveTextContent(/Inscrições abertas.*10\/03\/2027 19:00.*Templo.*Gratuito/);
    expect(second).toHaveTextContent(/Esgotado.*10\/03 a 12\/03\/2027.*R\$\s50,00/);
    expect(within(first).getByRole("link", { name: TITLE })).toHaveAttribute("href", `/church-events/${EVENT_ID}`);
  });

  it("os realizados só são pedidos ao abrir 'Eventos realizados'", async () => {
    respondList([]);
    renderAt("/church-events");
    await screen.findByText("Nenhum evento no momento.");
    expect(rpc("church_events_list").map((call) => (call.args as { _ended?: boolean })._ended)).toEqual([false]);
    fireEvent.click(screen.getByRole("button", { name: "Eventos realizados" }));
    expect(await screen.findByText("Nenhum evento realizado nos últimos 30 dias.")).toBeInTheDocument();
    expect(rpc("church_events_list")[1]?.args).toMatchObject({ _ended: true });
  });

  it("numa página além do fim, lê o total e vai para a última", async () => {
    respondToRpc("church_events_list", { data: [] }, { data: [listRow({ total_count: 13 })] }, { data: [listRow({ total_count: 13 })] });
    renderAt("/church-events?page=9");
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
    await waitFor(() => expect(rpc("church_events_list")[2]?.args).toMatchObject({ _limit: 12, _offset: 12 }));
  });

  it("cria com o que foi digitado, sem nada pré-escolhido, e abre a página", async () => {
    permissions = GIL;
    respondList([]);
    respondEvent(managed(), { payments_ready: false, settings: null });
    renderAt("/church-events");
    fireEvent.click((await screen.findAllByRole("button", { name: "Criar evento" }))[0]);
    const dialog = await screen.findByRole("dialog", { name: "Criar evento" });
    const submit = within(dialog).getByRole("button", { name: "Criar evento" });
    fireEvent.click(submit);
    expect(within(dialog).getByText("Informe o título do evento.")).toBeInTheDocument();
    expect(rpc("save_church_event")).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText("Título *"), { target: { value: TITLE } });
    fireEvent.change(within(dialog).getByLabelText("Data de início *"), { target: { value: "2027-03-10" } });
    fireEvent.change(within(dialog).getByLabelText("Horário de início *"), { target: { value: "1900" } });
    fireEvent.change(within(dialog).getByLabelText("Descrição *"), { target: { value: "Três noites." } });
    respondToRpc("save_church_event", { data: EVENT_ID });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(`/church-events/${EVENT_ID}`));
    expect(rpc("save_church_event")[0]?.args).toMatchObject({
      _id: null, _title: TITLE, _starts_at: "2027-03-10T19:00", _ends_at: null, _image_path: null, _receipt_prefix: null,
      _registration: { is_open: true, gender: null, accepts_guests: false, prices: [{ amount: 0, until: null }], methods: null },
    });
  });
});

describe("página do evento (T12)", () => {
  it("quem não cuida vê os dados, sem ações", async () => {
    renderEvent(eventPage());
    expect(await screen.findByRole("heading", { level: 1, name: TITLE })).toBeInTheDocument();
    expect(screen.getByText("10/03/2027 19:00")).toBeInTheDocument();
    expect(screen.getByText("Três noites de celebração.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Ações de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("o cartão da página pública diz o valor e leva à própria inscrição e à de outra pessoa (T12)", async () => {
    renderEvent(eventPage());
    const card = await screen.findByRole("region", { name: "Inscrição" });
    expect(within(card).getByTestId("registration-price")).toHaveTextContent("R$ 50,00");
    expect(within(card).getByRole("link", { name: "Inscrever-me" })).toHaveAttribute("href", expect.stringContaining(`/register/event/${EVENT_ID}`));
    expect(within(card).getByRole("link", { name: "Inscrever outra pessoa" })).toBeInTheDocument();
  });

  it("o gestor tem as abas Evento e Inscritos, com a aba na URL", async () => {
    permissions = GIL;
    respondToRpc("registration_target_summary", { data: { state: "open", occupied: 0 } });
    respondToRpc("registrations_list", { data: [] });
    respondToRpc("registrations_list_count", { data: 0 });
    renderEvent(managed());
    expect(await screen.findByRole("tab", { name: "Evento" })).toHaveAttribute("aria-selected", "true");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Inscritos" }));
    expect(await screen.findByText("Nenhuma inscrição ainda.")).toBeInTheDocument();
    expect(screen.getByTestId("address")).toHaveTextContent("?tab=registrations");
  });

  it.each([
    ["Criar e Gerenciar", GIL, ["Copiar link de inscrição", "Editar", "Duplicar", "Cancelar evento", "Excluir"]],
    ["só Gerenciar", ["manage_events"], ["Copiar link de inscrição", "Editar", "Cancelar evento"]],
  ] as const)("as ações de quem tem %s (UX-EE-03)", async (_, granted, labels) => {
    permissions = [...granted];
    renderEvent(managed());
    expect(within(await openMenu()).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(labels);
  });

  it("inexistente ou excluído: o mesmo texto", async () => {
    respondToRpc("registration_page", { error: refusal("event_not_found", "Evento não encontrado.") });
    renderAt(`/church-events/${EVENT_ID}`);
    expect(await screen.findByText("Evento não encontrado ou você não tem acesso.")).toBeInTheDocument();
  });

  it("cancelado: avisa, conta as devoluções para o gestor e não oferece editar nem cancelar", async () => {
    permissions = GIL;
    respondToRpc("registration_target_summary", { data: { refund_due: 2 } });
    renderEvent(managed({ state: "cancelled", blocked: { code: "event_cancelled", message: "x" } }));
    expect(await screen.findByText("Este evento foi cancelado.")).toBeInTheDocument();
    expect(await screen.findByText("2 inscrições pagas aguardam devolução.")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Inscrição" });
    expect(within(card).queryByRole("link", { name: /Inscrever/ })).not.toBeInTheDocument();
    expect(within(card).queryByTestId("registration-price")).not.toBeInTheDocument();
    expect(within(await openMenu()).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Duplicar", "Excluir"]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Ver as inscrições que aguardam devolução" }));
    expect(screen.getByTestId("address")).toHaveTextContent("registration=confirmed");
    expect(screen.getByRole("tab", { name: "Inscritos" })).toHaveAttribute("aria-selected", "true");
  });

  it.each([
    ["sem inscrição, só consulta", null, ["Consultar inscrição"]],
    ["com a que caiu junto, a situação e o comprovante", "cancelled", ["Ver comprovante", "Consultar inscrição"]],
    ["com a paga, que espera a devolução", "confirmed", ["Ver comprovante", "Consultar inscrição"]],
  ])("cancelado, para quem não cuida: %s (T2P)", async (_, status, links) => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "chave");
    const registration = status && {
      id: "r1", status, amount: 0, expires_at: null, enrollment_step: null, confirmed_at: "2027-02-01T12:00:00Z", created_at: "2027-02-01T12:00:00Z",
      made_by: "self", receipt_number: "INS-2027-000001", receipt_method: "free",
    };
    renderEvent(eventPage({
      state: "cancelled", blocked: { code: "event_cancelled", message: "x" },
      self: { registration, enrollment_id: null, blocked: { code: "event_cancelled", message: "x" }, missing: [] },
    }));
    const card = await screen.findByRole("region", { name: "Inscrição" });
    expect(screen.getAllByText("Este evento foi cancelado.")).toHaveLength(1);
    expect(within(card).getAllByRole("link").map((link) => link.textContent)).toEqual(links);
    expect(within(card).queryByText("Sua inscrição") !== null).toBe(status !== null);
    vi.unstubAllEnvs();
  });

  it.each([["Editar", "Salvar alterações"], ["Duplicar", "Criar evento"]])(
    "%s relê o evento: o que outra pessoa mudou não é desfeito",
    async (action, submit) => {
      permissions = GIL;
      respondToRpc("registration_page", { data: managed() }, { error: { code: "XX000", message: "x" } });
      renderEvent(managed({ description: "Texto de outra pessoa.", location: "Chácara" }));
      await choose(action);
      // A releitura falhou: nada de abrir com o que estava na tela.
      fireEvent.click(await screen.findByRole("button", { name: /Tentar/ }));
      const title = await screen.findByLabelText("Título *");
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByLabelText("Descrição *")).toHaveValue("Texto de outra pessoa.");
      fireEvent.change(title, { target: { value: "Novo título" } });
      respondToRpc("save_church_event", { data: EVENT_ID });
      fireEvent.click(within(dialog).getByRole("button", { name: submit }));
      await waitFor(() =>
        expect(rpc("save_church_event")[0]?.args).toMatchObject({ _title: "Novo título", _description: "Texto de outra pessoa.", _location: "Chácara" }),
      );
    },
  );

  it("cancelar diz quantas inscrições são canceladas e quantas pagas ficam (EVT-06)", async () => {
    permissions = GIL;
    for (let i = 0; i < 3; i += 1) respondToRpc("registration_target_summary", { data: { to_cancel: 3, refund_due: 1 } });
    respondToRpc("cancel_church_event", { data: { cancelled: 3, paid_kept: 1 } });
    renderEvent(managed());
    await choose("Cancelar evento");
    const dialog = await screen.findByRole("alertdialog", { name: `Cancelar ${TITLE}?` });
    expect(await within(dialog).findByText("3 inscrições serão canceladas.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 paga continua confirmada até você devolver o valor.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Manter evento" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar evento" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Evento cancelado." })));
  });

  it("excluir com inscrição ativa abre o bloqueio; sem, volta para a lista", async () => {
    permissions = GIL;
    respondList([]);
    respondToRpc("delete_church_event", { error: refusal("event_has_registrations", "Cancele as inscrições antes de excluir.") }, { data: null });
    renderEvent(managed());
    await choose("Excluir");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir evento" }));
    expect(await screen.findByText("Cancele as inscrições antes de excluir.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await choose("Excluir");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir evento" }));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(/^\/church-events$/));
  });

  it("começado, só título, descrição, imagem e término mudam, e as inscrições vão nulas (EVT-05)", async () => {
    permissions = ["manage_events"];
    renderEvent(managed(), eventConfig({ has_started: true, starts_at_local: "2027-02-01T19:00:00" }));
    await choose("Editar");
    // O diálogo de "carregando" dá lugar ao do formulário.
    expect(await screen.findByText("O evento já começou.")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog", { name: "Editar evento" });
    expect(within(dialog).queryByLabelText("Data de início *")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Título *"), { target: { value: "Novo título" } });
    respondToRpc("save_church_event", { data: EVENT_ID });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(rpc("save_church_event")).toHaveLength(1));
    expect(rpc("save_church_event")[0]?.args).toMatchObject({ _id: EVENT_ID, _title: "Novo título", _starts_at: "2027-02-01T19:00", _registration: null });
  });

  it("duplicar: avisa, deixa as datas passadas em branco, e a imagem que sumiu vira erro no campo", async () => {
    permissions = GIL;
    renderEvent(managed({ image_path: "events/a.png" }), eventConfig({ starts_at_local: "2027-01-10T19:00:00" }));
    await choose("Duplicar");
    expect(await screen.findByText(`Cópia de ${TITLE}. Nada é gravado até você salvar.`)).toBeInTheDocument();
    const dialog = screen.getByRole("dialog", { name: "Duplicar evento" });
    expect(within(dialog).getByLabelText("Data de início *")).toHaveValue("");
    fireEvent.change(within(dialog).getByLabelText("Data de início *"), { target: { value: "2027-04-10" } });
    respondToRpc("save_church_event", { error: refusal("image_not_found", "Envie a imagem de novo.", { field: "image_path" }) });
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar evento" }));
    expect(await within(dialog).findByText("Envie a imagem de novo.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Título *")).toHaveValue(TITLE);
    expect(rpc("save_church_event")[0]?.args).toMatchObject({ _id: null, _image_path: "events/a.png" });
  });

  it("copia o link público; sem permissão do navegador, mostra o endereço", async () => {
    permissions = GIL;
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("x"));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    renderEvent(managed());
    const url = `${window.location.origin}/register/event/${EVENT_ID}`;
    await choose("Copiar link de inscrição");
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Link copiado." }));
    expect(writeText).toHaveBeenCalledWith(url);
    await choose("Copiar link de inscrição");
    expect(await screen.findByLabelText("Link de inscrição")).toHaveValue(url);
  });
});
