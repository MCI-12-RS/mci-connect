import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { fakeRpcs, resetFakeSupabase, respondToRpc } from "@/test/fake-supabase";
import { createQueryWrapper } from "@/test/query-wrapper";
import { receipt, REGISTRATION_ID, TARGET_ID } from "@/test/registration-fixtures";
import MyRegistrations from "./MyRegistrations";

// Minhas inscrições (INS.03, T16): UX-EE-22 e INS-15.

const wide = vi.hoisted(() => ({ value: false }));
vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/components/AppLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/hooks/use-min-width", async (original) => ({ ...(await original<object>()), useMinWidth: () => wide.value }));

const row = (over = {}) => ({
  registration_id: REGISTRATION_ID,
  enrollment_id: null,
  kind: "event",
  target_id: TARGET_ID,
  name: "Encontro de Casais",
  school_name: null,
  starts_at: "2027-03-10T22:00:00Z",
  start_date: null,
  end_date: null,
  is_self: true,
  person_name: "Rute Prado",
  made_by: "self",
  status: "confirmed",
  amount: 0,
  expires_at: null,
  enrollment_step: null,
  receipt_number: "INS-2027-000123",
  receipt_method: "free",
  is_direct: false,
  created_at: "2027-01-02T12:00:00Z",
  ...over,
});
const direct = row({
  registration_id: null,
  enrollment_id: "e1",
  kind: "class",
  name: "2027.1",
  school_name: "Universidade da Vida",
  starts_at: null,
  start_date: "2027-05-15",
  end_date: "2027-07-30",
  made_by: null,
  status: null,
  amount: null,
  receipt_number: null,
  receipt_method: null,
  is_direct: true,
});
const pending = row({
  registration_id: "r3",
  is_self: false,
  person_name: "Nadia Caminho",
  status: "pending_payment",
  amount: 120,
  expires_at: "2027-04-10T21:30:00Z",
  receipt_number: null,
  receipt_method: null,
});

/** As duas contagens (total e pendentes) usam a mesma RPC: a lista pede a dela primeiro ou depois. */
function respond(rows: unknown[], hasPending = false) {
  respondToRpc("my_registrations", { data: rows });
  const total = { data: rows.length };
  respondToRpc("my_registrations_count", hasPending ? { data: 1 } : total, hasPending ? { data: 1 } : { data: 0 });
}

function open(search = "") {
  const Wrapper = createQueryWrapper();
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[`/my-registrations${search}`]}>
        <MyRegistrations />
      </MemoryRouter>
    </Wrapper>,
  );
}

beforeEach(() => {
  resetFakeSupabase();
  wide.value = false;
});
afterEach(cleanup);

describe("Minhas inscrições", () => {
  it.each([[false], [true]])("mostra as próprias, as dos outros e a matrícula direta, sem cancelar (tabela: %s)", async (table) => {
    wide.value = table;
    respond([row(), direct, pending], true);
    open();
    expect((await screen.findAllByText("Encontro de Casais"))[0]).toBeInTheDocument();
    expect(screen.queryByRole("table") !== null).toBe(table);
    expect(screen.getByText("Matrícula direta")).toBeInTheDocument();
    expect(screen.getByText(/Nadia Caminho/)).toBeInTheDocument();
    expect(screen.getByText(/Pague até 10\/04\/2027 às 18:30/)).toBeInTheDocument();
    expect(await screen.findByText("Você tem uma inscrição aguardando pagamento.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Ver turma/ })).toHaveAttribute("href", `/classes/${TARGET_ID}`);
    expect(screen.getAllByRole("button", { name: /^Ver comprovante/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /cancelar|pagar/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Para cancelar, procure a coordenação/)).toBeInTheDocument();
  });

  it("abre o comprovante", async () => {
    respond([row()]);
    respondToRpc("registration_receipt", { data: receipt({ person_name: "Rute Prado" }) });
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Ver comprovante/ }));
    const dialog = await screen.findByRole("dialog", { name: "Comprovante" });
    expect(await within(dialog).findByText("INS-2027-000123")).toBeInTheDocument();
    expect(within(dialog).getByText("Rute Prado")).toBeInTheDocument();
  });

  it("vazia leva a Eventos; com filtro, oferece limpar", async () => {
    respond([]);
    open();
    expect(await screen.findByRole("link", { name: "Ver eventos" })).toHaveAttribute("href", "/church-events");
    cleanup();

    resetFakeSupabase();
    respond([]);
    respond([row()]);
    open("?status=expired");
    fireEvent.click(await screen.findByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => {
      const calls = fakeRpcs().filter((call) => call.fn === "my_registrations");
      expect(calls.map((call) => call.args)).toEqual([expect.objectContaining({ _statuses: ["expired"] }), expect.not.objectContaining({ _statuses: expect.anything() })]);
    });
  });

  it("falha: a mensagem e a nova tentativa", async () => {
    respondToRpc("my_registrations", { error: { code: "XX000", message: "falha" } });
    open();
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });
});
