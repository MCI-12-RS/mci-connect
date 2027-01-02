import { describe, expect, it } from "vitest";
import { CPF } from "@/test/registration-fixtures";
import { droppedChoiceText, EMPTY_PERSON, personPayload, refusalMessage, refusedPersonFields, reviewRows, validatePerson, withMinistry, type PersonFormValues } from "./person-form";

const TODAY = "2027-01-02";
const MINISTRY = { id: "g12-1", label: "João e Maria" };
const CELL = { id: "cell-1", label: "Carlos · quarta · Centro" };
const person = (over: Partial<PersonFormValues> = {}): PersonFormValues => ({
  ...EMPTY_PERSON,
  name: "  Nadia   Caminho ",
  gender: "F",
  birth_date: "1995-06-20",
  cpf: CPF,
  mobile_whatsapp: "(51) 92050-0001",
  ministry: MINISTRY,
  authorized: true,
  ...over,
});

describe("validatePerson", () => {
  it("primeira vez: nome, sexo e celular obrigatórios; o ministério, não", () => {
    expect(Object.keys(validatePerson(EMPTY_PERSON, { mode: "first_time", today: TODAY }))).toEqual(["name", "gender", "mobile_whatsapp"]);
    expect(validatePerson(person({ ministry: null, authorized: false }), { mode: "first_time", today: TODAY })).toEqual({});
  });

  it("outra pessoa: CPF, data, ministério e autorização obrigatórios; o celular, não (UX-EE-17)", () => {
    expect(Object.keys(validatePerson(EMPTY_PERSON, { mode: "other", today: TODAY }))).toEqual(["name", "gender", "birth_date", "cpf", "ministry", "authorized"]);
    expect(validatePerson(person({ mobile_whatsapp: "" }), { mode: "other", today: TODAY })).toEqual({});
    expect(validatePerson(person({ ministry: null, guest: true }), { mode: "other", today: TODAY })).toEqual({});
  });

  it("outra pessoa já cadastrada: nem ministério nem célula", () => {
    expect(validatePerson(person({ ministry: null, has_cell: true }), { mode: "other", today: TODAY, existingPerson: true })).toEqual({});
  });

  it("vinculado a uma célula: exige a célula, e antes o ministério (INS-12)", () => {
    expect(validatePerson(person({ has_cell: true }), { mode: "other", today: TODAY }).cell).toBe("Escolha a célula ou desligue a opção acima.");
    expect(validatePerson(person({ has_cell: true, ministry: null }), { mode: "first_time", today: TODAY }).cell).toBe("Escolha primeiro o ministério.");
    expect(validatePerson(person({ has_cell: true, cell: CELL }), { mode: "other", today: TODAY })).toEqual({});
  });

  it("formatos: CPF, datas, celular e e-mail", () => {
    const errors = validatePerson(person({ cpf: "111.111.111-11", birth_date: "2028-01-01", mobile_whatsapp: "123", email: "ana@" }), { mode: "other", today: TODAY });
    expect(Object.keys(errors)).toEqual(["birth_date", "cpf", "mobile_whatsapp", "email"]);
  });

  it("meus dados: o celular antigo ilegível não impede, se não mudou (P24)", () => {
    const stored = person({ mobile_whatsapp: "98887777" });
    expect(validatePerson(stored, { mode: "own", today: TODAY, stored })).toEqual({});
    expect(validatePerson({ ...stored, mobile_whatsapp: "9888777" }, { mode: "own", today: TODAY, stored })).toHaveProperty("mobile_whatsapp");
  });
});

describe("o que vai para o servidor", () => {
  it("normaliza, tira os vazios e leva só as escolhas que valem", () => {
    expect(personPayload(person({ has_cell: true, cell: CELL }))).toEqual({
      name: "Nadia Caminho",
      gender: "F",
      birth_date: "1995-06-20",
      cpf: "52998224725",
      mobile_whatsapp: "(51) 92050-0001",
      ministry_g12_id: "g12-1",
      cell_id: "cell-1",
    });
    expect(personPayload(person({ has_cell: false, cell: CELL }))).not.toHaveProperty("cell_id");
    const guest = personPayload(person({ guest: true, has_cell: true, cell: CELL }));
    expect(guest).toMatchObject({ declared_guest: true });
    expect(guest).not.toHaveProperty("ministry_g12_id");
    expect(guest).not.toHaveProperty("cell_id");
    expect(personPayload(person(), { existingPerson: true })).not.toHaveProperty("ministry_g12_id");
  });

  it("a Revisão mostra o mesmo que vai", () => {
    const labels = reviewRows(person({ cell: CELL })).map((row) => row.label);
    expect(labels).toEqual(["Nome", "Data de nascimento", "Sexo", "CPF", "Celular", "Ministério"]);
    expect(reviewRows(person({ guest: true })).find((row) => row.label === "Ministério")?.value).toBe("Convidado(a)");
  });
});

describe("escolhas e recusas", () => {
  it("trocar o ministério limpa a célula; escolher o mesmo, não", () => {
    const values = person({ has_cell: true, cell: CELL });
    expect(withMinistry(values, { id: "g12-2", label: "Outro" }).cell).toBeNull();
    expect(withMinistry(values, MINISTRY).cell).toEqual(CELL);
  });
  it("avisa o que o interruptor deixa de enviar (P20)", () => {
    expect(droppedChoiceText(person({ cell: CELL }))).toBe("A célula escolhida não será enviada.");
    expect(droppedChoiceText(person({ guest: true }))).toBe("O ministério escolhido não será enviado.");
    expect(droppedChoiceText(person())).toBeNull();
  });
  it("a falta da autorização, recusada pelo banco, volta à caixa dela", () => {
    expect(refusedPersonFields(["consent"])).toEqual(["authorized"]);
  });
  it("celular e e-mail repetidos: cada um no seu campo (INS-26)", () => {
    const refusal = { code: "value_in_use", message: "Este celular já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja." };
    expect(refusedPersonFields(["mobile_whatsapp", "email", "desconhecido"])).toEqual(["mobile_whatsapp", "email"]);
    expect(refusalMessage(refusal, "mobile_whatsapp", 1)).toBe(refusal.message);
    expect(refusalMessage(refusal, "email", 2)).toBe("Este e-mail já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja.");
  });
});
