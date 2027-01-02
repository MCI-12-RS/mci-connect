import { describe, expect, it } from "vitest";
import {
  NO_REGISTRANT_FILTERS,
  clearRegistrantParams,
  countRegistrantFilters,
  openRegistrations,
  pendingRegistrationFilters,
  readRegistrantFilters,
  registrantFilterChips,
  withoutRegistrantChip,
  writeRegistrantFilters,
} from "./filters";
import { amountLine, fromManagerRow, fromTeacherRow, registrantActions } from "./registrant";
import { managerRow, teacherRow } from "@/test/registrants-fixture";

const CELL = "cccccccc-0000-4000-8000-000000000001";
const read = (query: string, kind: "class" | "event" = "class", isManager = true) =>
  readRegistrantFilters(new URLSearchParams(query), { kind, isManager });

describe("filtros na URL (T17)", () => {
  it("lê, grava e volta para a página 1", () => {
    const filters = read(`registration=confirmed,x&step=pending&cell=${CELL}`);
    expect(filters).toEqual({ statuses: ["confirmed"], steps: ["pending"], cellId: CELL });
    expect(countRegistrantFilters(filters)).toBe(3);
    const url = writeRegistrantFilters(new URLSearchParams("tab=registrations&page=3"), filters);
    expect(url.get("page")).toBeNull();
    expect(read(url.toString())).toEqual(filters);
  });

  it("a matrícula não vale no evento, nem a célula para o professor", () => {
    expect(read(`step=pending&cell=${CELL}`, "event").steps).toEqual([]);
    expect(read(`step=pending&cell=${CELL}`, "class", false)).toEqual({ statuses: [], steps: ["pending"], cellId: null });
    expect(read("cell=abc").cellId).toBeNull();
  });

  it("cada chip tira só o seu valor", () => {
    const filters = read(`registration=confirmed,cancelled&step=pending&cell=${CELL}`);
    expect(registrantFilterChips(filters, "Ana").map((chip) => chip.text)).toEqual([
      "Inscrição: Confirmada",
      "Inscrição: Cancelada",
      "Matrícula: Matrícula pendente",
      "Célula: Ana",
    ]);
    expect(withoutRegistrantChip(filters, "cancelled")).toEqual({ ...filters, statuses: ["confirmed"] });
    expect(withoutRegistrantChip(filters, "cell").cellId).toBeNull();
  });

  it("abrir com filtros descarta a busca anterior; sair da aba limpa tudo o que é dela", () => {
    const url = openRegistrations(new URLSearchParams("q=ana&page=2&size=50&cell=x"), { ...NO_REGISTRANT_FILTERS, statuses: ["confirmed"] });
    expect(url.toString()).toBe("registration=confirmed&tab=registrations");
    expect(clearRegistrantParams(new URLSearchParams("tab=x&q=a&step=pending&size=50")).toString()).toBe("tab=x");
  });

  it("o que impede encerrar: só pagamento, só matrícula ou os dois", () => {
    const counts = (payment: number, approval: number, pending: number) =>
      pendingRegistrationFilters({
        registrations_pending_payment_count: payment,
        registrations_awaiting_approval_count: approval,
        registrations_pending_enrollment_count: pending,
      });
    expect(counts(1, 0, 0).statuses).toEqual(["pending_payment"]);
    expect(counts(0, 0, 2).steps).toEqual(["awaiting_approval", "pending"]);
    expect(counts(1, 1, 0)).toEqual(NO_REGISTRANT_FILTERS);
  });
});

describe("o inscrito (INS-22, ESC-16)", () => {
  it("o professor não recebe nada além do nome, do estado e da matrícula", () => {
    expect(fromTeacherRow(teacherRow()).details).toBeNull();
  });

  it("quem inscreveu, o ministério e a célula informada", () => {
    const made = fromManagerRow(managerRow({ registered_by_name: "Carla", ministry_name: "João e Maria" })).details;
    expect(made?.origin).toBe("Inscrito por Carla · em 02/01/2027");
    expect(made?.ministry).toBe("G12 João e Maria");
    expect(fromManagerRow(managerRow({ channel: "public", declared_guest: true })).details).toMatchObject({
      origin: "Sem login · em 02/01/2027",
      ministry: "Convidado(a)",
    });
  });

  it("o valor com o prazo da vaga; a gratuita não tem linha", () => {
    const pending = fromManagerRow(managerRow({ status: "pending_payment", amount: 120, expires_at: "2027-01-10T02:59:00Z" }));
    expect(pending.details && amountLine(pending.details)?.replace(/\u00a0/g, " ")).toBe("R$ 120,00 · Vaga reservada até 09/01/2027 às 23:59");
    const free = fromManagerRow(managerRow());
    expect(free.details && amountLine(free.details)).toBeNull();
  });

  it("as ações dependem do estado, da matrícula e da devolução", () => {
    const actions = (over: Parameters<typeof managerRow>[0], kind: "class" | "event" = "class", canChange = true) =>
      registrantActions(fromManagerRow(managerRow(over)), { kind, canChange });
    expect(actions({ enrollment_step: "awaiting_approval" })).toEqual(["approve", "refuse", "cancel"]);
    expect(actions({ enrollment_step: "pending", refund_due: true })).toEqual(["approve"]);
    expect(actions({ enrollment_step: "enrolled" })).toEqual(["cancel"]);
    expect(actions({ status: "pending_payment" }, "event")).toEqual(["cancel"]);
    expect(actions({ refund_due: true }, "event")).toEqual([]);
    expect(actions({ status: "cancelled" })).toEqual([]);
    expect(actions({ enrollment_step: "pending" }, "class", false)).toEqual([]);
    expect(registrantActions(fromTeacherRow(teacherRow({ enrollment_step: "pending" })), { kind: "class", canChange: true })).toEqual([]);
  });
});
