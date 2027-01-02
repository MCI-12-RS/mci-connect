import { describe, expect, it } from "vitest";
import {
  chargesAnything,
  duplicateEnrollment,
  emptyEnrollment,
  enrollmentErrorField,
  enrollmentFromSettings,
  newPrice,
  previewPrice,
  pricesEndEarly,
  readEnrollmentConfig,
  savedUntilDates,
  toEnrollmentPayload,
  validateEnrollment,
  type EnrollmentContext,
  type EnrollmentValues,
} from "./config";
import { ENROLLMENT_TEXTS } from "./texts";

// O bloco "Inscrição" da turma e do evento (T6; INS-01, INS-04).

const event: EnrollmentContext = { kind: "event", start: "2027-03-10", end: "", today: "2027-02-01", savedUntil: [], paymentsReady: true };
const klass: EnrollmentContext = { ...event, kind: "class", end: "2027-05-30" };
const price = (amount: string, until = "") => ({ ...newPrice(), amount, until });
const paid = (prices: [string, string?][], extra: Partial<EnrollmentValues> = {}): EnrollmentValues => ({
  ...emptyEnrollment("event"),
  pricing: "paid",
  prices: prices.map(([amount, until]) => price(amount, until)),
  methods: ["pix"],
  feeMode: "absorb",
  ...extra,
});

describe("bloco Inscrição: começo e leitura", () => {
  it("nada vem escolhido, salvo a ausência de restrição e de cobrança (GER-01)", () => {
    expect(emptyEnrollment("class")).toMatchObject({ isOpen: false, mode: "", gender: "", methods: [], maxInstallments: "", feeMode: "", pricing: "free" });
    expect(emptyEnrollment("event").isOpen).toBe(true);
  });

  it("a configuração lida e gravada sem mexer volta igual", () => {
    const settings = {
      is_open: true, enrollment_mode: "approval", gender: "F", min_age: 12, max_age: 30, accepts_guests: true, capacity: 40,
      deadline: "2027-02-20", prices: [{ amount: 50, until: "2027-02-10" }, { amount: 80.5, until: null }],
      methods: ["pix", "credit_card"], max_installments: 3, installments_above: 100, fee_mode: "add",
    };
    const config = readEnrollmentConfig({ payments_ready: true, settings, active_registrations: 2 });
    expect(config).toMatchObject({ paymentsReady: true, hasActiveRegistrations: true });
    expect(toEnrollmentPayload(enrollmentFromSettings("class", config.settings), "class")).toEqual(settings);
    expect(savedUntilDates(config.settings)).toEqual(["2027-02-10"]);
  });

  it("um valor único de zero, sem data, é Gratuito", () => {
    const { settings } = readEnrollmentConfig({ settings: { is_open: true, prices: [{ amount: 0, until: null }] } });
    expect(enrollmentFromSettings("event", settings).pricing).toBe("free");
  });

  it("resposta fora do contrato não quebra", () => {
    expect(readEnrollmentConfig(null)).toEqual({ paymentsReady: false, settings: null, hasActiveRegistrations: false });
  });

  it("duplicar deixa em branco o prazo e os 'Até' que já passaram (GER-04)", () => {
    const { settings } = readEnrollmentConfig({
      settings: { is_open: true, deadline: "2027-01-10", prices: [{ amount: 50, until: "2027-01-05" }, { amount: 60, until: "2027-03-01" }] },
    });
    const copy = duplicateEnrollment("event", settings, "2027-02-01");
    expect(copy.deadline).toBe("");
    expect(copy.prices.map(({ until }) => until)).toEqual(["", "2027-03-01"]);
    expect(duplicateEnrollment("event", settings, null).prices.map(({ until }) => until)).toEqual(["", ""]);
  });
});

describe("bloco Inscrição: conferência", () => {
  it("gratuito e sem restrição salva; turma desligada não confere nada", () => {
    expect(validateEnrollment(emptyEnrollment("event"), event)).toEqual({});
    expect(validateEnrollment({ ...emptyEnrollment("class"), minAge: "999" }, klass)).toEqual({});
  });

  it("idades, vagas e prazo (o do evento vai até o início; o da turma, até o fim)", () => {
    const values = { ...emptyEnrollment("event"), minAge: "18", maxAge: "12", capacity: "0", deadline: "2027-03-11" };
    expect(validateEnrollment(values, event)).toEqual({
      max_age: ENROLLMENT_TEXTS.errors.ageOrder,
      capacity: ENROLLMENT_TEXTS.errors.capacity,
      deadline: ENROLLMENT_TEXTS.errors.deadlineTooLate.event,
    });
    expect(validateEnrollment({ ...values, isOpen: true, mode: "automatic", maxAge: "", capacity: "" }, klass)).toEqual({});
  });

  it("valor em branco e data fora de ordem: cada erro na sua linha", () => {
    const errors = validateEnrollment(paid([["", "2027-02-20"], ["60,00", "2027-02-10"], ["70,00"]]), event);
    expect(errors.price_amount_0).toBe(ENROLLMENT_TEXTS.errors.amount);
    expect(errors.price_until_1).toBeTruthy();
    expect(errors.price_until_2).toBeUndefined();
  });

  it("só a última linha pode ficar sem data, e no passado só a data já gravada", () => {
    expect(validateEnrollment(paid([["50,00"], ["60,00"]]), event)).toHaveProperty("price_until_0");
    const past = paid([["50,00", "2027-01-10"], ["60,00"]]);
    expect(validateEnrollment(past, event)).toHaveProperty("price_until_0");
    expect(validateEnrollment(past, { ...event, savedUntil: ["2027-01-10"] })).toEqual({});
  });

  it("sem pagamentos configurados, valor maior que zero não salva e é o único erro; zero salva (UX-EE-13)", () => {
    const notReady = { ...event, paymentsReady: false };
    const values = paid([["50,00"]], { methods: [], feeMode: "" });
    expect(validateEnrollment(values, notReady)).toEqual({ prices: ENROLLMENT_TEXTS.paymentsNotReady });
    expect(validateEnrollment(paid([["0,00"]], { methods: [], feeMode: "" }), notReady)).toEqual({});
  });

  it("com valor, pede meio e taxa; com cartão, as parcelas e, acima de 1, o valor mínimo", () => {
    expect(Object.keys(validateEnrollment(paid([["50,00"]], { methods: [], feeMode: "" }), event)).sort()).toEqual(["fee_mode", "methods"]);
    const card = paid([["50,00"]], { methods: ["credit_card"] });
    expect(validateEnrollment(card, event)).toHaveProperty("max_installments");
    expect(validateEnrollment({ ...card, maxInstallments: "3" }, event)).toHaveProperty("installments_above");
    expect(validateEnrollment({ ...card, maxInstallments: "1" }, event)).toEqual({});
  });
});

describe("bloco Inscrição: envio, prévia e recusas", () => {
  it("sem valor maior que zero, meios, parcelas e taxa não vão", () => {
    const values = paid([["0,00"]], { methods: ["pix"], maxInstallments: "3" });
    expect(chargesAnything(values)).toBe(false);
    expect(toEnrollmentPayload(values, "event")).toMatchObject({ methods: null, max_installments: null, fee_mode: null, enrollment_mode: null });
  });

  it("a prévia mostra o valor de hoje e o seguinte; vencida, encerrada; incompleta, nada", () => {
    const values = paid([["50,00", "2027-02-10"], ["60,00"]]);
    expect(previewPrice(values, event)).toMatchObject({ kind: "price", price: { amount: 50, next_amount: 60 } });
    expect(previewPrice(paid([["", "2027-02-10"]]), event)).toBeNull();
    expect(previewPrice(values, { ...event, start: "" })).toBeNull();
    const ended = paid([["50,00", "2027-01-10"]]);
    expect(previewPrice(ended, { ...event, savedUntil: ["2027-01-10"] })).toEqual({ kind: "closed" });
  });

  it("avisa quando o último valor acaba antes do prazo", () => {
    expect(pricesEndEarly(paid([["50,00", "2027-02-20"]]), event)).toBe("2027-02-20");
    expect(pricesEndEarly(paid([["50,00"]]), event)).toBeNull();
  });

  it("a recusa do servidor vai para a linha certa", () => {
    expect(enrollmentErrorField("prices", "price_amount_invalid", 2)).toBe("price_amount_2");
    expect(enrollmentErrorField("prices", "price_until_order", 1)).toBe("price_until_1");
    expect(enrollmentErrorField("prices", "payments_not_configured", null)).toBe("prices");
    expect(enrollmentErrorField("capacity", "capacity_below_occupied", null)).toBe("capacity");
    expect(enrollmentErrorField("name", "x", null)).toBeNull();
  });
});
