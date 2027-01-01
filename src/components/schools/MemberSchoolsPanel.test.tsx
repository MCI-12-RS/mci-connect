import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeQueries, fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable, type FakeResponse } from "@/test/fake-supabase";
import { MemberSchoolsSection } from "@/components/members/MemberSchoolsSection";
import type { CertificationRow, MemberClassRow } from "@/lib/schools/fields";

// "Escolas do membro" (T13) com respostas simuladas, dentro do formulário do cadastro.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
const access = vi.hoisted(() => ({ current: { permissions: [] as string[], member_id: "me" } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ access: access.current }) }));
vi.mock("@/lib/auth/session-check", () => ({ requestSessionCheck: vi.fn(), requestGate: vi.fn() }));

const MANUAL: CertificationRow = {
  id: "c1", member_id: "m1", school_id: "s1", source: "manual", completed_on: "2019-05-10", school_name: "Pré-Encontro",
  class_id: null, class_name: null, notes: "Antes do sistema", revoke_fallback_class_name: null, revoke_fallback_approved_on: null,
};
const FROM_CLASS: CertificationRow = { ...MANUAL, id: "c2", school_id: "s2", source: "enrollment", school_name: "Encontro", class_id: "t2", class_name: "2026.2", notes: null };
const IN_PROGRESS: MemberClassRow = {
  id: "e1", class_id: "t1", class_name: "2027.1", school_name: "Universidade da Vida", status: "in_progress", member_gender: "F",
  class_start_date: "2027-02-01", class_end_date: "2027-04-30",
};

const manager = () => {
  access.current = { permissions: ["manage_schools"], member_id: "me" };
};
const Address = () => <output data-testid="address">{useLocation().pathname}</output>;
const submitMember = vi.fn();
const onClose = vi.fn();

function renderPanel({ id = "m1", certifications = [MANUAL, FROM_CLASS], classes = { data: [IN_PROGRESS] }, dirty = false, busy = false }: {
  id?: string;
  certifications?: CertificationRow[];
  classes?: FakeResponse;
  dirty?: boolean;
  busy?: boolean;
} = {}) {
  for (let times = 0; times < 3; times += 1) {
    respondToTable("member_certifications_view", { data: certifications });
    respondToTable("school_enrollments_view", classes);
  }
  respondToRpc("server_weeks", { data: [{ today: "2027-02-10", week_start: "2027-02-07" }] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/members"]}>
        <Address />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitMember();
          }}
        >
          <MemberSchoolsSection member={{ id, name: "Aline Moraes" }} isDirty={() => dirty} busy={busy} onClose={onClose} />
        </form>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetFakeSupabase();
  vi.clearAllMocks();
  access.current = { permissions: [], member_id: "me" };
});

describe("o que cada um vê (ESC-30)", () => {
  it("quem só vê o membro: as concluídas, sem turma, observação nem ações", async () => {
    renderPanel({ classes: { data: [] } });
    expect(await screen.findByText("Pré-Encontro")).toBeInTheDocument();
    expect(screen.getAllByText("Concluída em 10/05/2019")).toHaveLength(2);
    expect(screen.getByText("Concedida manualmente")).toBeInTheDocument();
    expect(screen.queryByText("Turma 2026.2")).not.toBeInTheDocument();
    expect(screen.queryByText(/Antes do sistema/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Em andamento" })).not.toBeInTheDocument();
  });

  it("o gestor: a turma, a observação, conceder e revogar só a manual", async () => {
    manager();
    renderPanel();
    expect(await screen.findByRole("link", { name: "Turma 2026.2" })).toHaveAttribute("href", "/classes/t2");
    expect(screen.getByText("Observação: Antes do sistema")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revogar certificação de Pré-Encontro" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revogar certificação de Encontro" })).not.toBeInTheDocument();
    expect(screen.getByText(/Para retirá-la, mude a situação do aluno na turma\./)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Em andamento" })).toBeInTheDocument();
  });

  it("no próprio cadastro: 'Minhas turmas' com a situação e 'Ver turma', sem conceder nem revogar (ESC-27)", async () => {
    manager();
    renderPanel({ id: "me", classes: { data: [IN_PROGRESS, { ...IN_PROGRESS, id: "e2", status: "approved", class_name: "2026.1" }] } });
    expect(await screen.findByRole("heading", { name: "Minhas turmas" })).toBeInTheDocument();
    expect(await screen.findByText("Aprovada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /certificação/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ver turma 2027.1 de Universidade da Vida" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByTestId("address")).toHaveTextContent("/classes/t1");
  });

  it("os vazios", async () => {
    renderPanel({ id: "me", certifications: [], classes: { data: [] } });
    expect(await screen.findByText("Nenhuma escola concluída ainda.")).toBeInTheDocument();
    expect(await screen.findByText("Você ainda não participou de nenhuma turma.")).toBeInTheDocument();
  });

  it("com o cadastro alterado, 'Ver turma' pergunta antes", async () => {
    renderPanel({ dirty: true });
    fireEvent.click(await screen.findByRole("link", { name: /^Ver turma 2027.1/ }));
    const dialog = await screen.findByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(screen.getByTestId("address")).toHaveTextContent("/members");
    fireEvent.click(within(dialog).getByRole("button", { name: "Descartar" }));
    expect(screen.getByTestId("address")).toHaveTextContent("/classes/t1");
  });
});

it("enquanto o cadastro é gravado, 'Ver turma' não o fecha (P44)", async () => {
  renderPanel({ busy: true });
  fireEvent.click(await screen.findByRole("link", { name: /^Ver turma 2027.1/ }));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByTestId("address")).toHaveTextContent("/members");
});

describe("conceder e revogar", () => {
  it("o envio sem os campos mostra todos os erros e não chega ao formulário do cadastro", async () => {
    manager();
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Conceder certificação" }));
    const dialog = await screen.findByRole("dialog", { name: "Conceder certificação" });
    expect(within(dialog).getByText("Aline Moraes")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Conceder certificação" }));
    expect(await within(dialog).findByText("Escolha a escola.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe a data de conclusão.")).toBeInTheDocument();
    expect(submitMember).not.toHaveBeenCalled();
    expect(fakeRpcs().some((call) => call.fn === "grant_certification")).toBe(false);
  });

  it("revoga na hora, depois de confirmar", async () => {
    manager();
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Revogar certificação de Pré-Encontro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Revogar a certificação de Pré-Encontro de Aline Moraes?" });
    expect(dialog).toHaveTextContent("Ela sai do cadastro e deixa de valer como pré-requisito.");
    respondToRpc("revoke_certification", { data: null });
    const reads = fakeQueries().length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Revogar certificação" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Certificação revogada." }));
    expect(fakeRpcs().find((call) => call.fn === "revoke_certification")?.args).toEqual({ _certification_id: "c1" });
    await waitFor(() => expect(fakeQueries().length).toBeGreaterThan(reads));
    expect(submitMember).not.toHaveBeenCalled();
  });
});
