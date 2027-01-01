import { describe, expect, it } from "vitest";
import type { Json } from "@/integrations/supabase/types";
import { eventNameLists, eventSecondLine, type AuditEvent } from "./events";

// ESC.01 (GER-05, DT-EE-31): a leitura dos eventos de Escolas, com o `changes` como o banco grava
// (supabase/tests/database/esc01_05_audit.test.sql).

const event = (over: Partial<AuditEvent>): AuditEvent => ({
  id: "e1",
  occurred_at: "2027-01-10T12:00:00Z",
  seq: 1,
  actor_kind: "member",
  actor_label: "Gisele",
  action: "update",
  entity: "school",
  entity_id: "s1",
  entity_label: "Escola A",
  description: "Alterou a escola Escola A",
  changed_fields: null,
  changes: null,
  metadata: null,
  success: true,
  error_reason: null,
  ...over,
});
const lists = (over: Partial<AuditEvent>) => eventNameLists(event(over)).map(({ title, items }) => [title, items]);

describe("escola e turma: os filhos no evento do pai", () => {
  const created: Json = {
    fields: [],
    lessons: { all: [{ position: 1, title: "Batismo" }, { position: 2, title: null }] },
    prerequisites: { all: [{ id: "s2", name: "Universidade da Vida" }] },
  };

  it("no cadastro, as aulas e os pré-requisitos", () => {
    expect(eventSecondLine(event({ action: "create", changes: created }))).toBe("2 aulas");
    expect(lists({ action: "create", changes: created })).toEqual([
      ["Aulas", ["Aula 1: Batismo", "Aula 2"]],
      ["Pré-requisitos", ["Universidade da Vida"]],
    ]);
  });

  it("na alteração, os campos e o que entrou, mudou e saiu", () => {
    const changes: Json = {
      fields: [{ field: "name", from: "A", to: "B" }, { field: "description" }],
      lessons: {
        count: { from: 2, to: 2 },
        changed: [
          { position: 1, from: { title: null }, to: { title: "Batismo" } },
          { position: 2, from: { title: "Fé" }, to: null },
          { position: 3, from: null, to: { title: "Dons" } },
        ],
      },
      prerequisites: { added: [{ id: "s2", name: "Encontro" }], removed: [] },
    };
    expect(eventSecondLine(event({ changes }))).toBe("Nome da escola, Descrição · 3 aulas alteradas · 1 pré-requisito incluído");
    expect(lists({ changes })).toEqual([
      ["Aulas incluídas", ["Aula 3: Dons"]],
      ["Aulas alteradas", ["Aula 1: título de (vazio) para Batismo"]],
      ["Aulas retiradas", ["Aula 2: Fé"]],
      ["Pré-requisitos incluídos", ["Encontro"]],
    ]);
  });

  it("na turma, a data da aula e os professores", () => {
    const changes: Json = {
      fields: [],
      lessons: {
        count: { from: 1, to: 1 },
        changed: [{ position: 1, from: { title: "Fé", lesson_date: null }, to: { title: "Amor", lesson_date: "2027-03-12" } }],
      },
      teachers: { added: [{ id: "1", name: "Lia" }, { id: "2", name: "Rui" }], removed: [{ id: "3", name: "Davi" }] },
    };
    expect(eventSecondLine(event({ entity: "school_class", changes }))).toBe("1 aula alterada · 2 professores incluídos · 1 professor retirado");
    expect(lists({ entity: "school_class", changes })).toEqual([
      ["Aulas alteradas", ["Aula 1: título de Fé para Amor; data de (vazio) para 12/03/2027"]],
      ["Professores incluídos", ["Lia", "Rui"]],
      ["Professores retirados", ["Davi"]],
    ]);
  });
});

describe("chamada", () => {
  const changes: Json = {
    fields: [],
    attendance: [
      { id: "1", name: "Bruno", from: null, to: "present", justification_changed: false },
      { id: "2", name: "Carla", from: "present", to: "absent", justification_changed: true },
      { id: "3", name: "Olga", from: "absent", to: "absent", justification_changed: true },
    ],
  };

  it("cada aluno, com a justificativa só como alterada", () => {
    expect(eventSecondLine(event({ entity: "school_attendance", changes }))).toBe("3 alunos");
    expect(lists({ entity: "school_attendance", changes })).toEqual([
      ["Chamada", ["Bruno: de Não lançada para Presente", "Carla: de Presente para Ausente (justificativa alterada)", "Olga: Ausente (justificativa alterada)"]],
    ]);
  });
});

describe("o que não casa fica de fora", () => {
  it.each<[string, Json | null]>([
    ["nulo", null],
    ["texto", "x"],
    ["formatos trocados", { lessons: [], teachers: "x", attendance: { a: 1 }, prerequisites: { added: [1, { id: "x" }] } }],
    ["aula sem número", { lessons: { changed: [{ from: null, to: { title: "x" } }] } }],
  ])("%s", (_, changes) => {
    expect(eventSecondLine(event({ changes }))).toBeNull();
    expect(eventNameLists(event({ changes }))).toEqual([]);
  });
});
