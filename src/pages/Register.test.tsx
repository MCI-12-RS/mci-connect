import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable } from "@/test/fake-supabase";
import { createQueryWrapper } from "@/test/query-wrapper";
import { classPage, CPF, CREDENTIAL, details, eventPage, OTHER_CPF, pageJson, receipt, situation, TARGET_ID } from "@/test/registration-fixtures";
import type { RegistrationPage } from "@/lib/registration/types";
import Register from "./Register";

// A página pública e a inscrição (INS.03, T2P e T14): UX-EE-16 a 18, 36, 37, 39 a 42, 46 e 48.

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const getToken = vi.hoisted(() => vi.fn<(action: string) => Promise<string | null>>());
vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("@/hooks/use-turnstile", async () => {
  const { useRef } = await import("react");
  const { turnstileSiteKey } = await import("@/lib/registration/turnstile");
  return { useTurnstile: () => ({ available: turnstileSiteKey() !== null, containerRef: useRef(null), getToken }) };
});

const ANONYMOUS = { session: null, loading: false, passwordStatusLoaded: false, mustChangePassword: false, permissionsLoaded: false, accessLoadFailed: false, access: null, retryAccess: vi.fn() };
const MEMBER_ID = "cccccccc-0000-4000-8000-000000000001";
const SIGNED_IN = {
  ...ANONYMOUS,
  session: {},
  passwordStatusLoaded: true,
  permissionsLoaded: true,
  access: { member_id: MEMBER_ID, permissions: ["edit_own_data"] },
};
const SELF = { registration: null, enrollment_id: null, blocked: null, missing: [] };

type Answer = { status?: number; body: unknown };
interface SentRequest {
  url: string;
  body: Record<string, unknown>;
  credential: string | null;
}
let answers: Record<string, Answer[]>;
let sent: SentRequest[];
/** A última resposta de cada ação se repete. */
const answer = (action: string, ...list: Answer[]) => {
  answers[action] = list;
};
const requests = (action: string) => sent.filter((request) => request.body.action === action);

beforeEach(() => {
  resetFakeSupabase();
  auth.value = ANONYMOUS;
  answers = {};
  sent = [];
  sessionStorage.clear();
  localStorage.clear();
  getToken.mockReset().mockImplementation((action) => Promise.resolve(`token-${action}`));
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "chave");
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push({ url, body, credential: new Headers(init.headers).get("X-Registration-Token") });
    const queue = answers[String(body.action)] ?? [];
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (!next) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(new Response(JSON.stringify(next.body), { status: next.status ?? 200 }));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

let currentUrl = "";
let navigate: NavigateFunction;
function Probe() {
  navigate = useNavigate();
  const { pathname, search } = useLocation();
  currentUrl = pathname + search;
  return null;
}

function open(page: RegistrationPage | null, search = "") {
  if (page) {
    answer("page", { body: { result: "ok", page: pageJson(page) } });
    for (let i = 0; i < 4; i++) respondToRpc("registration_page", { data: { ...pageJson(page), self: page.self } });
  }
  const Wrapper = createQueryWrapper();
  const kind = page?.kind ?? "event";
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[`/register/${kind}/${TARGET_ID}${search}`]}>
        <Probe />
        <Routes>
          <Route path="/register/event/:id" element={<Register kind="event" />} />
          <Route path="/register/class/:id" element={<Register kind="class" />} />
          <Route path="/login" element={<p>Login</p>} />
        </Routes>
      </MemoryRouter>
    </Wrapper>,
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });

async function identify(cpf = CPF) {
  await heading(/Quem é você|Consultar inscrição/);
  fireEvent.change(screen.getByLabelText("CPF"), { target: { value: cpf } });
  fireEvent.change(screen.getByLabelText("Data de nascimento"), { target: { value: "1995-06-20" } });
  fireEvent.click(button("Continuar"));
}

const identified = (over = {}) => ({ body: { result: "ok", token: CREDENTIAL, known: false, first_name: null, registration: null, blocked: null, ...over } });

async function fillFirstTime() {
  await heading("Seus dados");
  fireEvent.change(screen.getByLabelText("Nome completo *"), { target: { value: "Nadia Caminho" } });
  fireEvent.click(screen.getByLabelText("Feminino"));
  fireEvent.change(screen.getByLabelText("Celular *"), { target: { value: "51920500001" } });
  fireEvent.click(button("Continuar"));
  await heading("Revisão");
}

describe("a página (UX-EE-36)", () => {
  it("sem login: a turma, as regras e os botões, sem menu nem inscritos", async () => {
    open(classPage());
    await heading("Universidade da Vida");
    expect(screen.getByText("Turma 2027.1")).toBeInTheDocument();
    expect(screen.getByText("Quarta, 20:00 · Sala 3")).toBeInTheDocument();
    expect(screen.getByText("Prof.: João Ramos, Ana Prado")).toBeInTheDocument();
    expect(screen.getByText("Exige: Pré-Encontro e Encontro")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Inscrever-me" })).toHaveAttribute("href", `/register/class/${TARGET_ID}?step=identify`);
    expect(screen.getByRole("link", { name: "Entrar com a minha conta" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(`/register/class/${TARGET_ID}`)}`);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it.each([
    ["evento cancelado", eventPage({ state: "cancelled" }), "Este evento foi cancelado."],
    ["esgotada", eventPage({ blocked: { code: "sold_out", message: "Vagas esgotadas." } }), "Vagas esgotadas."],
    ["encerrada, só com o nome", classPage({ state: "off", details: null }), "As inscrições estão encerradas."],
  ])("%s: o motivo no lugar de Inscrever-me", async (_, page, text) => {
    open(page);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inscrever-me" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Consultar inscrição" })).toBeInTheDocument();
  });

  it("não encontrada, e a falha com nova tentativa", async () => {
    answer("page", { status: 404, body: { result: "not_found" } });
    open(null);
    await heading("Página não encontrada.");
    cleanup();

    answer("page", { status: 503, body: { result: "try_again" } });
    open(null);
    expect(await heading("Não foi possível carregar a página.")).toHaveFocus();
    answer("page", { body: { result: "ok", page: pageJson(eventPage()) } });
    fireEvent.click(button("Tentar de novo"));
    await heading("Encontro de Casais");
  });

  it("sem a chave do Turnstile, a inscrição sem login fica indisponível", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    open(eventPage());
    expect(await screen.findByText(/A inscrição sem login está indisponível/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inscrever-me" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar com a minha conta" })).toBeInTheDocument();
  });
});

describe("sem login", () => {
  it("primeira vez: só confirma com o aceite, e o CPF não sai do corpo (UX-EE-39, 40)", async () => {
    answer("identify", identified());
    answer("submit", { body: { result: "ok", first_name: "Nadia", registration: situation() } });
    answer("status", { body: { result: "ok", first_name: "Nadia", registration: situation(), receipt: receipt({ person_name: "Nadia" }) } });
    open(eventPage(), "?step=identify");
    await identify();
    await fillFirstTime();

    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Para se inscrever, aceite o uso dos dados.")).toBeInTheDocument();
    expect(requests("submit")).toHaveLength(0);

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Inscrição confirmada");
    expect(await screen.findByText("INS-2027-000123")).toBeInTheDocument();
    // O comprovante mostra o nome que a própria pessoa digitou.
    expect(within(screen.getByTestId("receipt")).getByText("Nadia Caminho")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancelar/i })).not.toBeInTheDocument();

    const [request] = requests("submit");
    expect(request?.credential).toBe(CREDENTIAL);
    expect(request?.body).toMatchObject({ consent_version: "inscricao-2027-01", turnstile_token: "token-submit", person: { name: "Nadia Caminho", cpf: "52998224725" } });
    expect(requests("identify")[0]?.body.turnstile_token).toBe("token-identify");
    expect(sent.every(({ url }) => !url.includes("52998224725"))).toBe(true);
    expect(currentUrl).not.toMatch(/529|1995/);
    expect(localStorage).toHaveLength(0);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/529|1995|Nadia/);
  });

  it("cadastro encontrado: só o primeiro nome, e nenhum dado é pedido (UX-EE-37)", async () => {
    answer("identify", identified({ known: true, first_name: "Rute" }));
    answer("submit", { body: { result: "ok", first_name: "Rute", registration: situation() } });
    open(eventPage(), "?step=identify");
    await identify();
    await heading("Olá, Rute!");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(button("Continuar"));
    await heading("Revisão");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Inscrição confirmada");
    expect(requests("submit")[0]?.body.person).toBeNull();
  });

  it("celular repetido volta ao campo, sem perder o resto (UX-EE-18)", async () => {
    const message = "Este celular já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja.";
    answer("identify", identified());
    answer("submit", { status: 422, body: { result: "refused", code: "value_in_use", message, field: "mobile_whatsapp", fields: ["mobile_whatsapp"] } });
    open(eventPage(), "?step=identify");
    await identify();
    await fillFirstTime();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Seus dados");
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText("Celular *")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Nome completo *")).toHaveValue("Nadia Caminho");
  });

  it("não confirmado: uma tela só, sem dizer o motivo", async () => {
    answer("identify", identified());
    answer("submit", { status: 422, body: { result: "refused", code: "not_confirmed", message: "detalhe do servidor" } });
    open(eventPage(), "?step=identify");
    await identify();
    await fillFirstTime();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Não foi possível continuar");
    expect(screen.queryByText("detalhe do servidor")).not.toBeInTheDocument();
    expect(screen.getByText(/Entre com a sua conta ou procure a secretaria/)).toBeInTheDocument();
  });

  it("sem resposta, a nova tentativa manda o mesmo id", async () => {
    answer("identify", identified());
    answer("submit", { status: 503, body: { result: "try_again" } }, { body: { result: "ok", first_name: "Nadia", registration: situation() } });
    open(eventPage(), "?step=identify");
    await identify();
    await fillFirstTime();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText(/Tente de novo/)).toBeInTheDocument();
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Inscrição confirmada");
    const ids = requests("submit").map(({ body }) => body.registration_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("muitas tentativas: diz quanto esperar e desabilita", async () => {
    answer("identify", { status: 429, body: { result: "locked", retry_after_minutes: 15 } });
    open(eventPage(), "?step=identify");
    await identify();
    expect(await screen.findByText("Muitas tentativas. Aguarde 15 minutos e tente de novo.")).toBeInTheDocument();
    expect(button("Continuar")).toBeDisabled();
  });

  it("o motivo vem antes do formulário (UX-EE-16)", async () => {
    answer("identify", identified({ known: true, first_name: "Rute", blocked: { code: "age_not_allowed", message: "Só para maiores de 14 anos." } }));
    open(eventPage(), "?step=identify");
    await identify();
    expect(await screen.findByText("Só para maiores de 14 anos.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continuar" })).not.toBeInTheDocument();
  });

  it("já inscrito: a situação; aguardando pagamento, sem botão para pagar (UX-EE-41)", async () => {
    const registration = situation({ status: "pending_payment", amount: 120, expires_at: "2027-04-10T21:30:00Z", receipt_number: null, receipt_method: null });
    answer("identify", identified({ known: true, first_name: "Rute", registration }));
    open(eventPage(), "?step=check");
    await identify();
    await heading("Sua inscrição");
    expect(screen.getByText("Aguardando pagamento")).toBeInTheDocument();
    expect(screen.getByText("Pague até 10/04/2027 às 18:30")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pagar|cancelar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver comprovante" })).not.toBeInTheDocument();
  });

  it("ao recarregar, a situação volta pela credencial, sem identificar de novo", async () => {
    sessionStorage.setItem(`mci:registration:event:${TARGET_ID}`, CREDENTIAL);
    answer("status", { body: { result: "ok", first_name: "Rute", registration: situation(), receipt: receipt() } });
    open(eventPage(), "?step=done");
    await heading("Sua inscrição");
    expect(requests("status")[0]?.credential).toBe(CREDENTIAL);
    expect(requests("identify")).toHaveLength(0);
  });
});

describe("com a credencial guardada", () => {
  const ENDED = situation({ status: "expired", receipt_number: null, receipt_method: null });
  const status = (registration: unknown, over = {}) => ({ body: { result: "ok", first_name: "Rute", registration, receipt: null, ...over } });
  const restoreAt = (step: string) => {
    sessionStorage.setItem(`mci:registration:event:${TARGET_ID}`, CREDENTIAL);
    open(eventPage(), `?step=${step}`);
  };

  it("vencida no envio, depois de recarregar: volta à identificação, com o aviso", async () => {
    answer("status", status(null));
    answer("submit", { status: 401, body: { result: "session_expired" } });
    restoreAt("person");
    await heading("Olá, Rute!");
    fireEvent.click(button("Continuar"));
    await heading("Revisão");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Quem é você?");
    expect(screen.getByText(/O tempo para concluir a inscrição acabou/)).toBeInTheDocument();
  });

  it("Fazer nova inscrição e Voltar: nunca uma tela vazia", async () => {
    answer("status", status(ENDED));
    restoreAt("done");
    await heading("Sua inscrição");
    fireEvent.click(button("Fazer nova inscrição"));
    await heading("Olá, Rute!");
    fireEvent.click(button("Voltar"));
    await heading("Encontro de Casais");
  });

  it("nova inscrição recusada: a antiga, expirada, não toma o lugar da mensagem", async () => {
    answer("status", status(ENDED));
    answer("submit", { status: 422, body: { result: "refused", code: "sold_out", message: "Vagas esgotadas." } });
    restoreAt("done");
    await heading("Sua inscrição");
    fireEvent.click(button("Fazer nova inscrição"));
    await heading("Olá, Rute!");
    fireEvent.click(button("Continuar"));
    await heading("Revisão");
    fireEvent.click(screen.getByRole("checkbox"));
    const before = requests("status").length;
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Vagas esgotadas.")).toBeInTheDocument();
    await waitFor(() => expect(requests("status")).toHaveLength(before + 1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.getByRole("heading", { level: 1, name: "Revisão" })).toBeInTheDocument();
    expect(screen.getByText("Vagas esgotadas.")).toBeInTheDocument();
  });

  it("expirada de quem não pode mais se inscrever: sem Fazer nova inscrição (INS-27)", async () => {
    answer("identify", identified({ known: true, first_name: "Rute", registration: ENDED, blocked: { code: "age_not_allowed", message: "Idade." } }));
    open(eventPage(), "?step=check");
    await identify();
    await heading("Sua inscrição");
    expect(screen.queryByRole("button", { name: "Fazer nova inscrição" })).not.toBeInTheDocument();
  });

  it("Consultar inscrição sem inscrição guardada pede de quem é", async () => {
    answer("status", status(null));
    restoreAt("check");
    await heading("Consultar inscrição");
    expect(await screen.findByLabelText("CPF")).toBeInTheDocument();
  });

  it("vencida ao ler o comprovante: pede a identificação de novo", async () => {
    answer("status", status(situation()), { status: 401, body: { result: "session_expired" } });
    restoreAt("done");
    expect(await screen.findByText(/O tempo da consulta acabou/)).toBeInTheDocument();
    expect(screen.getByLabelText("CPF")).toBeInTheDocument();
  });
});

describe("depois de um envio recusado ou sem resposta", () => {
  const SOLD_OUT = { code: "sold_out", message: "Vagas esgotadas." };
  const reachReview = async () => {
    answer("identify", identified());
    open(eventPage(), "?step=identify");
    await identify();
    await fillFirstTime();
    fireEvent.click(screen.getByRole("checkbox"));
  };
  const noRegistration = { body: { result: "ok", first_name: null, registration: null, receipt: null } };

  it("sem login, recusada: relê a página e a situação, sem sair do passo nem perder os dados", async () => {
    answer("submit", { status: 422, body: { result: "refused", ...SOLD_OUT } });
    answer("status", noRegistration);
    await reachReview();
    answer("page", { body: { result: "ok", page: pageJson(eventPage({ blocked: SOLD_OUT })) } });
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Vagas esgotadas.")).toBeInTheDocument();
    await waitFor(() => expect(requests("page")).toHaveLength(2));
    await waitFor(() => expect(requests("status")).toHaveLength(1));
    await heading("Revisão");
    expect(screen.getByText("Nadia Caminho")).toBeInTheDocument();
  });

  it("sem login, sem resposta: a inscrição que foi gravada aparece sozinha", async () => {
    answer("status", { body: { result: "ok", first_name: "Nadia", registration: situation({ id: "11111111-1111-4111-8111-111111111111" }), receipt: receipt() } });
    answer("submit", { status: 503, body: { result: "try_again" } });
    await reachReview();
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Sua inscrição");
  });

  it("sem login, sem resposta e nada gravado: o texto não diz que nada foi gravado", async () => {
    answer("status", noRegistration);
    answer("submit", { status: 503, body: { result: "try_again" } });
    await reachReview();
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Não foi possível confirmar o envio. Tente de novo: a inscrição não será repetida.")).toBeInTheDocument();
  });

  it("identificador já usado: texto próprio, sem recarregar, e a nova tentativa manda outro", async () => {
    answer("status", noRegistration);
    answer("submit", { status: 422, body: { result: "refused", code: "attempt_already_used", message: "Recarregue a página." } });
    await reachReview();
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText(/^O envio anterior já tinha sido gravado/)).toBeInTheDocument();
    expect(screen.queryByText(/Recarregue/)).not.toBeInTheDocument();
    fireEvent.click(button("Confirmar inscrição"));
    await waitFor(() => expect(requests("submit")).toHaveLength(2));
    const [first, second] = requests("submit");
    expect(first?.body.registration_id).not.toBe(second?.body.registration_id);
  });

  it("com login, sem resposta: relê, e a inscrição gravada leva à conclusão", async () => {
    auth.value = SIGNED_IN;
    respondToTable("members_view", ...Array.from({ length: 4 }, () => ({ data: [{ id: MEMBER_ID, name: "Rute Prado", gender: "F", cpf: CPF }] })));
    respondToRpc("registration_submit", { error: { code: "", message: "TypeError: Failed to fetch" } });
    respondToRpc("registration_page", { data: { ...pageJson(eventPage()), self: SELF } });
    const recorded = eventPage({ self: { ...SELF, registration: situation() } });
    open(recorded, "?step=review&who=me");
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar inscrição" }));
    await heading("Sua inscrição");
  });

  it("sem login, aceite recusado: a mensagem fica na Revisão, onde está o aceite", async () => {
    answer("status", noRegistration);
    answer("submit", { status: 422, body: { result: "refused", code: "consent_required", message: "Aceite o uso dos dados.", field: "consent", fields: ["consent"] } });
    await reachReview();
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Aceite o uso dos dados.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Revisão" })).toBeInTheDocument();
  });

  it("com login, voltar depois de concluir: a conclusão, e não a Revisão de novo", async () => {
    auth.value = SIGNED_IN;
    respondToTable("members_view", ...Array.from({ length: 4 }, () => ({ data: [{ id: MEMBER_ID, name: "Rute Prado", gender: "F", cpf: CPF }] })));
    respondToRpc("registration_submit", { data: { result: "ok", registration: situation() } });
    respondToRpc("registration_page", { data: { ...pageJson(eventPage()), self: SELF } });
    open(eventPage({ self: { ...SELF, registration: situation() } }), "?step=review&who=me");
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar inscrição" }));
    await heading("Inscrição confirmada");
    act(() => navigate(`/register/event/${TARGET_ID}?step=review&who=me`));
    await heading("Inscrição confirmada");
    expect(currentUrl).toContain("step=done");
    expect(screen.queryByRole("button", { name: "Confirmar inscrição" })).not.toBeInTheDocument();
  });

  it("com login, outra pessoa recusada: a releitura sem vagas mantém o que foi digitado", async () => {
    auth.value = SIGNED_IN;
    respondToRpc("registration_cpf_check", { data: { result: "registered", message: "x" } });
    respondToRpc("registration_submit", { error: { code: "22023", message: SOLD_OUT.message, hint: "app_error", details: JSON.stringify({ code: "sold_out" }) } });
    respondToRpc("registration_page", { data: { ...pageJson(eventPage()), self: SELF } });
    open(eventPage({ self: SELF, blocked: SOLD_OUT }), "?step=data&who=other");
    await heading("Dados da pessoa");
    fireEvent.change(screen.getByLabelText("Nome *"), { target: { value: "Otto Farias" } });
    fireEvent.click(screen.getByLabelText("Masculino"));
    fireEvent.change(screen.getByLabelText("Data de nascimento *"), { target: { value: "1988-09-10" } });
    fireEvent.change(screen.getByLabelText("CPF *"), { target: { value: OTHER_CPF } });
    fireEvent.blur(screen.getByLabelText("CPF *"));
    await waitFor(() => expect(screen.queryByLabelText("Ministério *")).not.toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(/Tenho autorização/));
    fireEvent.click(button("Continuar"));
    await heading("Revisão");
    fireEvent.click(button("Confirmar inscrição"));
    expect(await screen.findByText("Vagas esgotadas.")).toBeInTheDocument();
    await waitFor(() => expect(fakeRpcs().filter((call) => call.fn === "registration_page")).toHaveLength(2));
    await heading("Revisão");
    fireEvent.click(button("Editar dados"));
    expect(await screen.findByLabelText("Nome *")).toHaveValue("Otto Farias");
  });
});

describe("o comprovante (T16)", () => {
  const confirm = async (over = {}) => {
    const registration = situation(over);
    answer("identify", identified({ known: true, first_name: "Rute" }));
    answer("submit", { body: { result: "ok", first_name: "Rute", registration } });
    open(eventPage(), "?step=identify");
    await identify();
    await heading("Olá, Rute!");
    fireEvent.click(button("Continuar"));
    await heading("Revisão");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Confirmar inscrição"));
    await heading("Inscrição confirmada");
  };

  it("na conclusão, o nome e o estado aparecem uma vez só, com o aviso da matrícula pendente", async () => {
    answer("status", { body: { result: "ok", first_name: "Rute", registration: situation(), receipt: receipt() } });
    await confirm({ enrollment_step: "pending" });
    await screen.findByTestId("receipt");
    expect(screen.getAllByText("Confirmada")).toHaveLength(1);
    expect(screen.getAllByText("Rute")).toHaveLength(1);
    expect(screen.getByText(/^Matrícula pendente\. Fale com/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Comprovante" })).not.toHaveFocus();
  });

  it("isento: a conclusão também diz em texto (UX-EE-23)", async () => {
    answer("status", { body: { result: "ok", first_name: "Rute", registration: situation(), receipt: receipt({ method: "exempt" }) } });
    await confirm({ receipt_method: "exempt" });
    await screen.findByTestId("receipt");
    expect(screen.getByText("Isento de pagamento")).toBeInTheDocument();
  });

  it("sem conseguir ler o comprovante, a conclusão mostra o resumo", async () => {
    answer("status", { status: 503, body: { result: "try_again" } });
    await confirm();
    expect(await screen.findByText("Não foi possível carregar o comprovante.")).toBeInTheDocument();
    expect(screen.getByTestId("registration-situation")).toHaveTextContent("RuteEncontro de CasaisConfirmada");
  });

  it("Ver comprovante leva o foco ao título dele", async () => {
    sessionStorage.setItem(`mci:registration:event:${TARGET_ID}`, CREDENTIAL);
    answer("status", { body: { result: "ok", first_name: "Rute", registration: situation(), receipt: receipt() } });
    open(eventPage(), "?step=done");
    fireEvent.click(await screen.findByRole("button", { name: "Ver comprovante" }));
    expect(screen.getByRole("heading", { level: 2, name: "Comprovante" })).toHaveFocus();
  });
});

describe("com login", () => {
  beforeEach(() => {
    auth.value = SIGNED_IN;
  });

  it("já inscrito: a situação no lugar de Inscrever-me, e dá para inscrever outra pessoa", async () => {
    open(eventPage({ self: { ...SELF, registration: situation() } }));
    expect(await screen.findByText("Sua inscrição")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver comprovante" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inscrever-me" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Inscrever outra pessoa" })).toBeInTheDocument();
  });

  it("fora da regra: Para mim desabilitado, com o motivo; Para outra pessoa segue (UX-EE-16)", async () => {
    open(eventPage({ self: { ...SELF, blocked: { code: "age_not_allowed", message: "Só para maiores de 14 anos." } } }), "?step=who");
    await heading("Para quem é a inscrição?");
    expect(screen.getByLabelText("Para mim")).toBeDisabled();
    expect(screen.getByText("Só para maiores de 14 anos.")).toBeInTheDocument();
    fireEvent.click(button("Continuar"));
    await heading("Dados da pessoa");
  });

  it("outra pessoa: obrigatórios, convidado e CPF já cadastrado (UX-EE-17, UX-EE-48)", async () => {
    respondToRpc("registration_cpf_check", { data: { result: "registered", message: "Esta pessoa já tem cadastro." } });
    open(eventPage({ self: SELF }), "?step=data&who=other");
    await heading("Dados da pessoa");
    fireEvent.click(button("Continuar"));
    expect(await screen.findByText("Escolha o ministério.")).toBeInTheDocument();
    expect(screen.getByText("Confirme que você tem a autorização da pessoa.")).toBeInTheDocument();
    expect(screen.getByText("Informe o CPF.")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Convidado (sem ministério)"));
    expect(screen.queryByText("É vinculado a uma célula?")).not.toBeInTheDocument();

    const cpf = screen.getByLabelText("CPF *");
    fireEvent.change(cpf, { target: { value: OTHER_CPF } });
    fireEvent.blur(cpf);
    await waitFor(() => expect(screen.queryByLabelText("Convidado (sem ministério)")).not.toBeInTheDocument());
    expect(fakeRpcs().filter((call) => call.fn === "registration_cpf_check")).toHaveLength(1);
  });

  it("evento que não aceita convidados não oferece Convidado", async () => {
    open(eventPage({ self: SELF, details: details({ accepts_guests: false }) }), "?step=data&who=other");
    await heading("Dados da pessoa");
    expect(screen.queryByLabelText("Convidado (sem ministério)")).not.toBeInTheDocument();
  });
});
