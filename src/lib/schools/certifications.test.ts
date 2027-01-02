import { describe, expect, it } from "vitest";
import {
  canRevoke,
  memberClassesSection,
  revokeConsequence,
  toGrantPersonOption,
  toGrantRequest,
  toGrantSchoolOption,
  validateGrant,
  type GrantForm,
} from "./certifications";
import type { CertificationRow, MemberClassRow } from "./fields";

// "Escolas do membro" (T13): o que cada um vê e faz, e o formulário de conceder.

const certification = (overrides: Partial<CertificationRow> = {}): CertificationRow => ({
  id: "c1",
  member_id: "m1",
  school_id: "s1",
  source: "manual",
  completed_on: "2019-05-10",
  school_name: "Pré-Encontro",
  class_id: null,
  class_name: null,
  notes: null,
  revoke_fallback_class_name: null,
  revoke_fallback_approved_on: null,
  ...overrides,
});
const classOf = (status: MemberClassRow["status"]): MemberClassRow => ({
  id: `e-${status}`,
  class_id: "t1",
  class_name: "2027.1",
  school_name: "Pré-Encontro",
  status,
  member_gender: "F",
  class_start_date: "2027-02-01",
  class_end_date: "2027-04-30",
});
const MANAGER = { isManager: true, isSelf: false };
const OTHER = { isManager: false, isSelf: false };

describe("quem vê e faz o quê", () => {
  it("só o gestor revoga, só a manual e nunca a própria (ESC-27)", () => {
    expect(canRevoke(MANAGER, certification())).toBe(true);
    expect(canRevoke(MANAGER, certification({ source: "enrollment" }))).toBe(false);
    expect(canRevoke({ isManager: true, isSelf: true }, certification())).toBe(false);
    expect(canRevoke(OTHER, certification())).toBe(false);
  });

  it("a própria pessoa vê todas as turmas; o gestor, as em andamento; os demais, só se houver", () => {
    const rows = [classOf("in_progress"), classOf("failed")];
    expect(memberClassesSection({ isManager: true, isSelf: true }, rows)).toMatchObject({ kind: "own", rows });
    expect(memberClassesSection(MANAGER, rows)?.rows).toHaveLength(1);
    expect(memberClassesSection(MANAGER, [])).toEqual({ kind: "in_progress", rows: [] });
    expect(memberClassesSection(OTHER, [classOf("approved")])).toBeNull();
    expect(memberClassesSection(OTHER, rows)?.rows).toHaveLength(1);
  });

  it("revogar diz se a certificação sai ou passa a vir de uma turma", () => {
    expect(revokeConsequence(certification())).toBe("Ela sai do cadastro e deixa de valer como pré-requisito.");
    expect(revokeConsequence(certification({ revoke_fallback_class_name: "2027.1", revoke_fallback_approved_on: "2027-02-03" }))).toBe(
      "A certificação passa a vir da turma 2027.1, concluída em 03/02/2027.",
    );
  });
});

describe("conceder", () => {
  const form = (overrides: Partial<GrantForm> = {}): GrantForm => ({
    person: { id: "m1", name: "Aline" },
    school: { id: "s1", name: "Pré-Encontro" },
    completedOn: "2027-02-10",
    notes: "",
    ...overrides,
  });

  it("todos os erros de uma vez; a data vai até o hoje do servidor", () => {
    expect(Object.keys(validateGrant({ person: null, school: null, completedOn: "", notes: "x".repeat(1001) }, null))).toEqual([
      "member_id",
      "school_id",
      "completed_on",
      "notes",
    ]);
    expect(validateGrant(form(), "2027-02-10")).toEqual({});
    expect(validateGrant(form({ completedOn: "2027-02-11" }), "2027-02-10").completed_on).toBe("A data de conclusão não pode ser futura.");
    expect(validateGrant(form({ completedOn: "1899-12-31" }), "2027-02-10").completed_on).toBeDefined();
    expect(validateGrant(form({ completedOn: "2027-02-11" }), null)).toEqual({});
  });

  it("a observação em branco não vai", () => {
    expect(toGrantRequest(form({ notes: "  " })).notes).toBeNull();
    expect(toGrantRequest(form({ notes: " Encontro " })).notes).toBe("Encontro");
  });

  it("a já concluída aparece desabilitada, e a inativa, identificada", () => {
    expect(toGrantSchoolOption({ id: "s1", name: "Antiga", is_active: false }, new Set(["s1"]))).toEqual({
      value: "s1",
      label: "Antiga (inativa)",
      disabledReason: "já concluída",
    });
    expect(toGrantSchoolOption({ id: "s2", name: "Nova", is_active: true }, new Set(["s1"]))).toEqual({ value: "s2", label: "Nova" });
    const person = {
      member_id: "m1", name: "Aline", already_certified: true, already_in_class: false, in_consolidation: false,
      block_code: null, block_message: null, registered_elsewhere: false, registration_status: null, in_progress_class_name: "",
      last_failed_class_name: "", missing_prerequisites: [], teacher_of_class: false,
    };
    expect(toGrantPersonOption(person)).toEqual({ value: "m1", label: "Aline", disabledReason: "já concluída" });
    // Quem está Em Consolidação também recebe a certificação, identificado na segunda linha (T13, GER-07).
    expect(toGrantPersonOption({ ...person, already_certified: false, in_consolidation: true })).toEqual({
      value: "m1",
      label: "Aline",
      description: "Em Consolidação",
    });
  });
});
