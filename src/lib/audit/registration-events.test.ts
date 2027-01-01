import { describe, expect, it } from "vitest";
import type { Json } from "@/integrations/supabase/types";
import { changeItems, eventNameLists, eventSecondLine, type AuditEvent } from "./events";

// INS.01 (GER-06, DT-EE-31): a configuração das inscrições e a inscrição na Auditoria, com o `changes` como o
// banco grava (private.registration_settings_save e private.audit_write).

const event = (over: Partial<AuditEvent>): AuditEvent => ({
  id: "e1",
  occurred_at: "2027-01-10T12:00:00Z",
  seq: 1,
  actor_kind: "member",
  actor_label: "Ana",
  action: "update",
  entity: "church_event",
  entity_id: "v1",
  entity_label: "Encontro",
  description: "Alterou o evento Encontro",
  changed_fields: null,
  changes: null,
  metadata: null,
  success: true,
  error_reason: null,
  ...over,
});
const lists = (over: Partial<AuditEvent>) => eventNameLists(event(over)).map(({ title, items }) => [title, items]);

describe("a configuração das inscrições no evento do pai", () => {
  it("na primeira vez, só o que foi preenchido", () => {
    const changes: Json = {
      fields: [],
      registration: {
        all: {
          is_open: true, enrollment_mode: null, gender: "M", min_age: 14, max_age: null, accepts_guests: false,
          capacity: null, deadline: "2027-03-01", methods: ["pix", "credit_card"], max_installments: 6,
          installments_above: 100, fee_mode: "absorb",
          prices: [{ amount: 120, until: "2027-02-10" }, { amount: 150, until: null }],
        },
      },
    };
    expect(lists({ action: "create", changes })).toEqual([
      ["Configuração das inscrições", [
        "Receber inscrições pelo app: Sim",
        "Sexo: Homens",
        "Idade mínima: 14",
        "Aceita convidados: Não",
        "Prazo de inscrição: 01/03/2027",
        "Valores: R$ 120,00 até 10/02/2027; R$ 150,00",
        "Meios de pagamento: Pix, Cartão de crédito",
        "Máximo de parcelas: 6",
        "Parcelar só acima de: R$ 100,00",
        "Taxa: Absorvida pela igreja",
      ]],
    ]);
  });

  it("depois, só o que mudou, também na turma", () => {
    const changes: Json = {
      fields: [{ field: "title", from: "A", to: "B" }],
      registration: {
        changed: [
          { field: "gender", from: "F", to: null },
          { field: "capacity", from: null, to: 40 },
          { field: "deadline", from: "2027-03-01", to: null },
          { field: "desconhecido", from: 1, to: 2 },
        ],
      },
    };
    const items = ["Sexo: de Mulheres para Todos", "Vagas: de sem limite para 40", "Prazo de inscrição: de 01/03/2027 para (vazio)"];
    expect(eventSecondLine(event({ changes }))).toBe("Título · Inscrições");
    expect(lists({ changes })).toEqual([["Configuração das inscrições", items]]);
    expect(lists({ entity: "school_class", changes: { ...changes, fields: [] } })).toEqual([["Configuração das inscrições", items]]);
    expect(eventSecondLine(event({ entity: "school_class", changes: { ...changes, fields: [] } }))).toBe("Inscrições");
  });

  it("um changes fora do formato não quebra a tela", () => {
    for (const registration of [null, "x", [], { changed: [null, { field: 1 }] }, { all: [] }]) {
      expect(lists({ changes: { registration } })).toEqual([]);
    }
  });
});

describe("a inscrição", () => {
  it("os campos com os textos da tela", () => {
    const changes: Json = {
      fields: [{ field: "status", from: "pending_payment", to: "confirmed" }, { field: "enrollment_step", from: null, to: "enrolled" }],
    };
    expect(changeItems(event({ entity: "registration", changes }))).toEqual([
      { field: "status", label: "Situação", values: { from: "Aguardando pagamento", to: "Confirmada" } },
      { field: "enrollment_step", label: "Matrícula", values: { from: "(vazio)", to: "Matriculado(a)" } },
    ]);
  });
});
