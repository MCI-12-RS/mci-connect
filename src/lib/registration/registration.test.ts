import { beforeEach, describe, expect, it } from "vitest";
import { classPage, CREDENTIAL, details, eventPage, pageJson, receipt, situation, TARGET_ID } from "@/test/registration-fixtures";
import { clearCredential, readCredential, saveCredential } from "./credential";
import { audienceLines, cellOptionLabel, closedText, eventPeriod, payUntilText, priceLine, receiptLines, seatsLine, selfAction, selfProblem, targetPeriod, whereAndWhen } from "./labels";
import { failureFromError, readPublicResponse, readSubmitResult } from "./outcome";
import { previousStep, readRegistrationLocation, registrationPath } from "./paths";
import { parseCells, parseReceipt, parseRegistrationPage, parseSituation } from "./types";

describe("o contrato", () => {
  it("lê a página aberta, a fechada (só o nome) e recusa o que não é uma página", () => {
    expect(parseRegistrationPage(pageJson(classPage()))).toEqual(classPage());
    const off = classPage({ state: "off", details: null, blocked: { code: "registrations_closed", message: "Inscrições encerradas." } });
    expect(parseRegistrationPage(pageJson(off))).toEqual(off);
    expect(parseRegistrationPage({ kind: "other" })).toBeNull();
    expect(parseRegistrationPage(null)).toBeNull();
  });

  it("lê a própria situação, com o que falta no cadastro", () => {
    const self = { registration: situation(), enrollment_id: null, blocked: null, missing: ["cpf", "algo"] };
    expect(parseRegistrationPage({ ...pageJson(eventPage()), self })?.self).toEqual({ ...self, missing: ["cpf"] });
  });

  it("lê a situação e o comprovante; estado desconhecido não vale", () => {
    expect(parseSituation(situation())).toEqual(situation());
    expect(parseSituation({ id: "1", status: "outro" })).toBeNull();
    expect(parseReceipt(receipt())).toEqual(receipt());
    expect(parseReceipt({})).toBeNull();
    expect(parseCells([{ cell_id: "1", leader_name: "Ana" }, {}])).toEqual([{ cell_id: "1", leader_name: "Ana", meeting_day: null, neighborhood: null }]);
  });
});

describe("as respostas", () => {
  const read = () => "dados";
  it.each([
    [200, { result: "ok" }, { kind: "ok", data: "dados" }],
    [400, { result: "invalid", field: "cpf", message: "CPF inválido." }, { kind: "refused", code: "invalid", message: "CPF inválido.", fields: ["cpf"] }],
    [400, { result: "invalid_request" }, { kind: "try_again" }],
    [401, { result: "session_expired" }, { kind: "session_expired" }],
    [403, { result: "challenge_failed" }, { kind: "challenge_failed" }],
    [404, { result: "not_found" }, { kind: "not_found" }],
    [422, { result: "refused", code: "value_in_use", message: "Em uso.", field: "mobile_whatsapp", fields: ["mobile_whatsapp", "email"] }, { kind: "refused", code: "value_in_use", message: "Em uso.", fields: ["mobile_whatsapp", "email"] }],
    [429, { result: "locked", retry_after_minutes: 12 }, { kind: "locked", minutes: 12 }],
    [503, { result: "try_again" }, { kind: "try_again" }],
    [500, { result: "server_error" }, { kind: "try_again" }],
    [200, "<html>", { kind: "try_again" }],
  ])("%i %j", (status, body, expected) => expect(readPublicResponse(status, body, read)).toEqual(expected));

  it("com login: o erro de regra, o não encontrado, o portão e a queda de conexão", () => {
    const app = (code: string, extra = {}) => ({ code: "22023", message: "Texto do banco.", hint: "app_error", details: JSON.stringify({ code, ...extra }) });
    expect(failureFromError(app("age_not_allowed"))).toEqual({ kind: "refused", code: "age_not_allowed", message: "Texto do banco.", fields: [] });
    expect(failureFromError(app("class_not_found"))).toEqual({ kind: "not_found" });
    expect(failureFromError({ ...app("session_ended"), code: "42501" })).toEqual({ kind: "gate" });
    expect(failureFromError({ code: "", message: "TypeError: Failed to fetch" })).toEqual({ kind: "try_again" });
    expect(readSubmitResult({ result: "locked", retry_after_minutes: 3 }, read)).toEqual({ kind: "locked", minutes: 3 });
    expect(readSubmitResult({ result: "ok" }, read)).toEqual({ kind: "ok", data: "dados" });
  });
});

describe("os textos da turma e do evento", () => {
  it("valor de hoje e o próximo (INS-04)", () => {
    const price = { amount: 120, until: "2027-04-10", next_amount: 150, next_from: "2027-04-11" };
    expect(priceLine(price, "2027-01-02")).toMatch(/^R\$\s120,00 até 10\/04 · depois, R\$\s150,00$/);
    expect(priceLine({ ...price, next_amount: null }, "2027-01-02")).toMatch(/^R\$\s120,00$/);
    expect(priceLine({ amount: 0, until: null, next_amount: null, next_from: null }, "2027-01-02")).toBe("Gratuito");
    expect(priceLine({ amount: 0, until: "2028-04-10", next_amount: 50, next_from: null }, "2027-01-02")).toMatch(/^Gratuito até 10\/04\/2028 · depois/);
  });

  it("público, vagas, prazo, período e local", () => {
    expect(audienceLines(details())).toEqual(["Homens e mulheres · 14+ anos"]);
    expect(audienceLines(details({ gender: "M", min_age: 18, max_age: 30, accepts_guests: false }))).toEqual(["Só homens · 18 a 30 anos", "Só para membros da igreja"]);
    expect(seatsLine(details({ seats_left: 1 }), "2027-01-02")).toBe("1 vaga · inscrições até 09/03");
    expect(seatsLine(details({ seats_left: null }), "2027-01-02")).toBe("Inscrições até 09/03");
    expect(eventPeriod("2027-03-10T22:00:00Z", null)).toBe("10/03/2027 19:00");
    expect(eventPeriod("2027-03-10T22:00:00Z", "2027-03-11T01:00:00Z")).toBe("10/03/2027, 19:00 a 22:00");
    expect(eventPeriod("2027-03-12T22:00:00Z", "2027-03-14T15:00:00Z")).toBe("12/03/2027 19:00 a 14/03/2027 12:00");
    const classDetails = classPage().details ?? details();
    expect(targetPeriod(classDetails, "class")).toBe("15/05 a 30/07/2027");
    expect(whereAndWhen(classDetails)).toBe("Quarta, 20:00 · Sala 3");
  });

  it("por que ninguém se inscreve", () => {
    expect(closedText(eventPage())).toBeNull();
    expect(closedText(eventPage({ state: "cancelled" }))).toBe("Este evento foi cancelado.");
    expect(closedText(eventPage({ state: "off" }))).toBe("As inscrições estão encerradas.");
    expect(closedText(eventPage({ blocked: { code: "sold_out", message: "Vagas esgotadas." } }))).toBe("Vagas esgotadas.");
    expect(closedText(eventPage({ blocked: { code: "registrations_closed", message: "Inscrições encerradas." } }))).toBe("As inscrições estão encerradas.");
  });

  it("a célula com líder, dia e bairro, e o prazo de pagamento", () => {
    expect(cellOptionLabel({ cell_id: "1", leader_name: "Carlos Lima", meeting_day: "Quarta", neighborhood: "Centro" })).toBe("Carlos Lima · quarta · Centro");
    expect(cellOptionLabel({ cell_id: "1", leader_name: "Carlos Lima", meeting_day: null, neighborhood: null })).toBe("Carlos Lima");
    expect(payUntilText("2027-04-10T21:30:00Z")).toBe("Pague até 10/04/2027 às 18:30");
    expect(payUntilText(null)).toBeNull();
  });

  it("o comprovante", () => {
    expect(receiptLines(receipt()).map(({ label, value }) => `${label}: ${value}`)).toEqual([
      "Evento: Encontro de Casais",
      "Data: 10/03/2027 19:00 · Sítio da igreja",
      "Inscrito(a): Rute",
      expect.stringMatching(/^Valor: R\$\s0,00$/),
      "Forma: Gratuito",
      "Emitido em: 02/01/2027 às 15:30",
    ]);
  });
});

describe("com login, o que aparece no lugar de Inscrever-me", () => {
  const self = { registration: null, enrollment_id: null, blocked: null, missing: [] };
  it("situação, turma, motivo ou inscrição", () => {
    expect(selfAction(self, "event", true)).toBe("register");
    expect(selfAction({ ...self, registration: situation({ status: "pending_payment" }) }, "event", true)).toBe("situation");
    expect(selfAction({ ...self, registration: situation({ status: "expired" }) }, "event", true)).toBe("register");
    expect(selfAction({ ...self, enrollment_id: TARGET_ID }, "class", true)).toBe("class");
    expect(selfAction({ ...self, blocked: { code: "age_not_allowed", message: "Idade." } }, "event", true)).toBe("blocked");
  });
  it("cadastro incompleto só impede quem não pode completá-lo", () => {
    const incomplete = { ...self, blocked: { code: "person_incomplete", message: "Incompleto." } };
    expect(selfProblem(incomplete, true)).toBeNull();
    expect(selfProblem(incomplete, false)).toBe("Incompleto.");
  });
});

describe("os passos na URL", () => {
  it("monta e lê, e ignora valores desconhecidos", () => {
    expect(registrationPath("class", TARGET_ID, { step: "data", who: "other" })).toBe(`/register/class/${TARGET_ID}?step=data&who=other`);
    expect(registrationPath("event", TARGET_ID)).toBe(`/register/event/${TARGET_ID}`);
    expect(readRegistrationLocation(new URLSearchParams("step=data&who=other"))).toEqual({ step: "data", who: "other" });
    expect(readRegistrationLocation(new URLSearchParams("step=x&who=y"))).toEqual({ step: null, who: null });
  });
  it("o passo anterior de quem chegou por link", () => {
    expect(previousStep("review", true)).toBe("data");
    expect(previousStep("review", false)).toBe("person");
    expect(previousStep("identify", false)).toBeNull();
  });
});

describe("a credencial (UX-EE-39)", () => {
  beforeEach(() => sessionStorage.clear());
  it("fica só em sessionStorage, uma por turma ou evento", () => {
    saveCredential("event", TARGET_ID, CREDENTIAL);
    expect(readCredential("event", TARGET_ID)).toBe(CREDENTIAL);
    expect(readCredential("class", TARGET_ID)).toBeNull();
    expect(localStorage).toHaveLength(0);
    clearCredential("event", TARGET_ID);
    expect(readCredential("event", TARGET_ID)).toBeNull();
  });
  it("um valor fora do formato não é usado", () => {
    saveCredential("event", TARGET_ID, "qualquer");
    expect(readCredential("event", TARGET_ID)).toBeNull();
  });
});
