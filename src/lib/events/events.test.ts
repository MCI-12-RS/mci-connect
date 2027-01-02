import { describe, expect, it } from "vitest";
import { parseRegistrationPage } from "@/lib/registration/types";
import { eventState, readEventConfig, toEventPage, type EventListRow } from "./event";
import { duplicateEvent, emptyEventForm, eventFormFromPage, isCreatedEvent, sameEventContent, toSaveEventArgs, validateEventForm, type EventFormFacts } from "./event-form";
import { eventPeriod } from "./period";
import { EVENT_TEXTS } from "./texts";

// Eventos (T11 e T12; EVT-01 a EVT-07).

const FACTS: EventFormFacts = { today: "2027-02-01", savedUntil: [], paymentsReady: false, hasStarted: false };
const ERRORS = EVENT_TEXTS.form.errors;
const valid = { ...emptyEventForm(), title: " Conferência ", description: "Três noites.", startDate: "2027-03-10", startTime: "19:00" };
const parsed = parseRegistrationPage({
  kind: "event", id: "e1", name: "Conferência", state: "open", today: "2027-02-01", details: true, description: "Três noites.", image_path: "events/a.png", starts_at: "2027-03-10T22:00:00Z",
  ends_at: "2027-03-12T00:30:00Z", location: "Templo", blocked: null, viewer: { role: "manager" },
});
if (!parsed) throw new Error("massa fora do contrato");
const page = toEventPage(parsed);
const config = readEventConfig({
  payments_ready: false, receipt_prefix: "CF", has_started: false, starts_at_local: "2027-03-10T19:00:00", ends_at_local: "2027-03-11T21:30:00",
  settings: { is_open: true, prices: [{ amount: 0, until: null }], deadline: "2027-03-01" }, active_registrations: 0,
});

describe("datas e estado", () => {
  it("o período no horário de Brasília", () => {
    expect(eventPeriod("2027-03-10T22:00:00Z", null)).toBe("10/03/2027 19:00");
    expect(eventPeriod("2027-03-10T22:00:00Z", "2027-03-11T01:00:00Z")).toBe("10/03/2027 19:00");
    expect(eventPeriod("2027-03-10T22:00:00Z", "2027-03-11T01:00:00Z", { detailed: true })).toBe("10/03/2027, das 19:00 às 22:00");
    expect(eventPeriod("2027-03-12T22:00:00Z", "2027-03-14T15:00:00Z", { detailed: true })).toBe("12/03/2027 19:00 a 14/03/2027 12:00");
    expect(eventPeriod("2027-03-12T22:00:00Z", "2027-03-14T22:00:00Z")).toBe("12/03 a 14/03/2027");
    expect(eventPeriod("2027-12-31T22:00:00Z", "2028-01-01T22:00:00Z")).toBe("31/12/2027 a 01/01/2028");
  });
  it("cancelado vence; sem impedimento, abertas", () => {
    expect(eventState({ is_cancelled: true, blocked_code: null })).toBe("cancelled");
    expect(eventState({ is_cancelled: false, blocked_code: "sold_out" })).toBe("sold_out");
    expect(eventState({ is_cancelled: false, blocked_code: "registrations_closed" })).toBe("closed");
    expect(eventState({ is_cancelled: false, blocked_code: null })).toBe("open");
  });
});

describe("formulário do evento", () => {
  it("pede título, descrição, data e horário de uma vez (P22)", () => {
    expect(Object.keys(validateEventForm(emptyEventForm(), FACTS)).sort()).toEqual(["description", "start_time", "starts_at", "title"]);
    expect(validateEventForm(valid, FACTS)).toEqual({});
  });
  it("o início no passado e o término antes do início", () => {
    expect(validateEventForm({ ...valid, startDate: "2027-01-31" }, FACTS)).toEqual({ starts_at: ERRORS.startPast });
    expect(validateEventForm({ ...valid, endDate: "2027-03-10", endTime: "18:59" }, FACTS)).toEqual({ ends_at: ERRORS.endBeforeStart });
    expect(validateEventForm({ ...valid, endDate: "2027-03-10", endTime: "19:00" }, FACTS)).toEqual({});
  });
  it("o término precisa da data e do horário", () => {
    expect(validateEventForm({ ...valid, endDate: "2027-03-11" }, FACTS)).toEqual({ end_time: ERRORS.endTime });
    expect(validateEventForm({ ...valid, endTime: "20:00" }, FACTS)).toEqual({ ends_at: ERRORS.endDate });
  });
  it("lido e salvo sem mexer não muda nada", () => {
    const args = toSaveEventArgs("e1", eventFormFromPage(page, config), false);
    expect(args).toMatchObject({
      _starts_at: "2027-03-10T19:00", _ends_at: "2027-03-11T21:30", _location: "Templo", _image_path: "events/a.png", _receipt_prefix: "CF",
      _registration: { is_open: true, prices: [{ amount: 0, until: null }], deadline: "2027-03-01" },
    });
    expect(sameEventContent(args, toSaveEventArgs(null, eventFormFromPage(page, config), false))).toBe(true);
  });
  it("já começado, o início no passado não impede e as inscrições vão nulas (EVT-05)", () => {
    const started = { ...valid, startDate: "2027-01-10" };
    expect(validateEventForm(started, { ...FACTS, hasStarted: true })).toEqual({});
    expect(toSaveEventArgs("e1", started, true)._registration).toBeNull();
  });
  it("a cópia deixa em branco as datas que já passaram (GER-04)", () => {
    expect(duplicateEvent(page, config, "2027-03-11")).toMatchObject({
      title: "Conferência", startDate: "", startTime: "19:00", endDate: "2027-03-11", enrollment: { deadline: "" },
    });
    expect(duplicateEvent(page, config, null)).toMatchObject({ startDate: "", endDate: "", endTime: "" });
  });
  it("acha na lista o evento de um envio que ficou sem resposta", () => {
    const sent = toSaveEventArgs(null, valid, false);
    const row: EventListRow = {
      id: "e9", title: "Conferência", starts_at: "2027-03-10T22:00:00Z", ends_at: null, location: null, image_path: null,
      is_cancelled: false, blocked_code: null, amount: 0, total_count: 1,
    };
    expect(isCreatedEvent(row, sent)).toBe(true);
    expect(isCreatedEvent({ ...row, starts_at: "2027-03-10T23:00:00Z" }, sent)).toBe(false);
    expect(isCreatedEvent({ ...row, ends_at: "2027-03-11T23:00:00Z" }, sent)).toBe(false);
  });
});
