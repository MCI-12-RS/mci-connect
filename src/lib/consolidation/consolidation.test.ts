import { describe, expect, it } from "vitest";
import { Constants } from "@/integrations/supabase/types";
import { classifySchoolError } from "@/lib/schools/errors";
import { activeEnrollmentNames, concludeErrorFromBody } from "./errors";
import { consolidationSourceChips, readConsolidationSources, writeConsolidationSources } from "./filters";
import { consolidationContact, toMemberFormRow, type ConsolidationPerson } from "./person";
import { REGISTRATION_SOURCE_LABELS, registrationSourceText } from "./sources";

describe("origem do cadastro (GER-08)", () => {
  it("toda origem do banco tem rótulo, e o nome da turma ou do evento vem depois dele", () => {
    for (const source of Constants.public.Enums.member_registration_source) expect(REGISTRATION_SOURCE_LABELS[source]).toBeTruthy();
    expect(registrationSourceText("class_registration", "UV · 2027.1")).toBe("Inscrição em turma · UV · 2027.1");
    expect(registrationSourceText("event_registration", null)).toBe("Inscrição em evento");
  });
});

describe("filtro Origem na URL (T19, UX-EE-44)", () => {
  it("lê só as origens de inscrição, na ordem das opções", () => {
    const read = (query: string) => readConsolidationSources(new URLSearchParams(query));
    expect(read("source=event_registration,class_registration")).toEqual(["class_registration", "event_registration"]);
    expect(read("source=manual,abc")).toEqual([]);
  });

  it("grava, volta para a página 1 e mantém a busca; sem origem, o parâmetro sai", () => {
    const written = writeConsolidationSources(new URLSearchParams("q=ana&page=3"), ["event_registration"]);
    expect(written.toString()).toBe("q=ana&source=event_registration");
    expect(writeConsolidationSources(written, []).toString()).toBe("q=ana");
    expect(consolidationSourceChips(["event_registration"])).toEqual([
      { key: "event_registration", text: "Origem: Inscrição em evento" },
    ]);
  });
});

describe("a resposta da consolidation-conclude", () => {
  const classify = (body: unknown) => classifySchoolError(concludeErrorFromBody(body) ?? new Error("x"));

  it("recusa com o campo, pessoa que saiu da lista, permissão e portão", () => {
    expect(classify({ error: "Escolha outro líder.", code: "leader_not_available", field: "leader_id" })).toMatchObject({
      kind: "refused",
      refusal: { field: "leader_id", message: "Escolha outro líder." },
    });
    expect(classify({ error: "Saiu.", code: "consolidation_person_not_found" })).toEqual({ kind: "gone", message: "Saiu." });
    expect(classify({ error: "Já.", code: "consolidation_already_concluded" })).toEqual({ kind: "gone", message: "Já." });
    expect(classify({ error: "x", code: "forbidden" })).toEqual({ kind: "forbidden" });
    expect(classify({ error: "x", code: "password_change_required" }).kind).toBe("gate");
  });

  it("erro técnico, corpo ilegível ou nenhum: a falha de conexão, para tentar de novo", () => {
    for (const body of [{ error: "x", code: "server_error" }, { error: "x", code: "unauthenticated" }, "<html>", null])
      expect(classify(body)).toEqual({ kind: "connection" });
  });
});

describe("o que impede a exclusão (UX-EE-43)", () => {
  it("lê as turmas e os eventos da recusa; em outra recusa, nada", () => {
    const refused = (code: string) => {
      const details = JSON.stringify({ code, classes: ["UV · 2027.1", "Congresso"] });
      const result = classifySchoolError({ code: "22023", message: "x", hint: "app_error", details });
      if (result.kind !== "refused") throw new Error(result.kind);
      return result.refusal;
    };
    expect(activeEnrollmentNames(refused("person_has_active_enrollment"))).toEqual(["UV · 2027.1", "Congresso"]);
    expect(activeEnrollmentNames(refused("outra"))).toBeNull();
  });
});

describe("a pessoa", () => {
  it("o contato é o celular com a máscara ou o e-mail", () => {
    expect(consolidationContact({ mobile_whatsapp: "51999990000", email: "a@b.com" })).toBe("(51) 99999-0000");
    expect(consolidationContact({ mobile_whatsapp: null, email: "a@b.com" })).toBe("a@b.com");
    expect(consolidationContact({ mobile_whatsapp: null, email: null })).toBe("Sem celular e sem e-mail");
  });

  it("vira a linha do formulário sem líder, cônjuge, conta nem função (GER-07)", () => {
    const row = toMemberFormRow({ member_id: "p1", name: "Ana", sensitive_visible: false, cpf: null } as ConsolidationPerson);
    expect(row).toMatchObject({ id: "p1", name: "Ana", has_leadership: false, leader_id: null, spouse_id: null, auth_user_id: null });
  });
});
