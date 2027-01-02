// O bloco "Inscrição" (T6, PAD-EE-A): valores do formulário, conferência e o `_registration` das RPCs da
// turma e do evento. Sem React. A regra vale no banco (private.registration_settings_input); aqui ela
// só dá o retorno na hora, com a lista de valores conferida pelo espelho `registrations/price-rule`.

import { offeringValue, formatOffering } from "@/lib/cell-reports/offering";
import { isCompleteIsoDate } from "@/lib/dates/sao-paulo";
import { isJsonObject } from "@/lib/errors";
import {
  currentPrice,
  MAX_AMOUNT,
  MAX_PRICES,
  pricesProblem,
  registrationLastDay,
  type CurrentPrice,
  type RegistrationKind,
  type RegistrationPrice,
} from "@/lib/registrations/price-rule";
import { ENROLLMENT_TEXTS } from "./texts";

export type EnrollmentMode = "automatic" | "approval";
export type PaymentMethod = "pix" | "credit_card";
export type FeeMode = "add" | "absorb";
export type Gender = "M" | "F";

const METHODS: readonly PaymentMethod[] = ["pix", "credit_card"];

/** A configuração gravada, como a `registration_config` a devolve. */
export interface EnrollmentSettings {
  is_open: boolean;
  enrollment_mode: EnrollmentMode | null;
  gender: Gender | null;
  min_age: number | null;
  max_age: number | null;
  accepts_guests: boolean;
  capacity: number | null;
  deadline: string | null;
  prices: RegistrationPrice[];
  methods: PaymentMethod[];
  max_installments: number | null;
  installments_above: number | null;
  fee_mode: FeeMode | null;
}

/** O corpo `_registration`. Sem valor maior que zero, meios, parcelas e taxa vão nulos. */
export type EnrollmentPayload = Omit<EnrollmentSettings, "methods" | "prices"> & {
  methods: PaymentMethod[] | null;
  prices: { amount: number; until: string | null }[];
};

/** O que a `registration_config` diz ao formulário. */
export interface EnrollmentConfig {
  paymentsReady: boolean;
  settings: EnrollmentSettings | null;
  /** Há inscrição ativa: desligar não as cancela (T5). */
  hasActiveRegistrations: boolean;
}

/** Uma linha da lista de valores, com o valor como texto do campo ("120,00"). */
export interface PriceDraft {
  key: string;
  amount: string;
  until: string;
}

export interface EnrollmentValues {
  /** "Receber inscrições pelo app"; no evento, sempre ligado. */
  isOpen: boolean;
  mode: EnrollmentMode | "";
  gender: Gender | "";
  minAge: string;
  maxAge: string;
  acceptsGuests: boolean;
  capacity: string;
  deadline: string;
  pricing: "free" | "paid";
  /** A lista de "Pago". Fica guardada ao trocar para "Gratuito". */
  prices: PriceDraft[];
  methods: PaymentMethod[];
  maxInstallments: string;
  installmentsAbove: string;
  feeMode: FeeMode | "";
}

export type PriceField = `price_amount_${number}` | `price_until_${number}`;
export type EnrollmentField =
  | "enrollment_mode"
  | "gender"
  | "min_age"
  | "max_age"
  | "accepts_guests"
  | "capacity"
  | "deadline"
  | "prices"
  | PriceField
  | "methods"
  | "max_installments"
  | "installments_above"
  | "fee_mode";

/** Os campos na ordem da tela (o foco vai para o primeiro com erro, P22). */
export const ENROLLMENT_FIELDS: readonly EnrollmentField[] = [
  "enrollment_mode",
  "gender",
  "min_age",
  "max_age",
  "accepts_guests",
  "capacity",
  "deadline",
  "prices",
  ...Array.from({ length: MAX_PRICES }, (_, index): PriceField[] => [`price_amount_${index}`, `price_until_${index}`]).flat(),
  "methods",
  "max_installments",
  "installments_above",
  "fee_mode",
];

/** Os campos de todas as linhas: incluir ou retirar uma muda o índice das outras. */
export const PRICE_FIELDS: readonly EnrollmentField[] = ENROLLMENT_FIELDS.filter((field) => field.startsWith("price"));

export type EnrollmentErrors = Partial<Record<EnrollmentField, string>>;

export const newPrice = (): PriceDraft => ({ key: crypto.randomUUID(), amount: "", until: "" });

/** Nada preenchido (GER-01); "Todos" e "Gratuito" são a ausência de restrição e de cobrança (T6). */
export function emptyEnrollment(kind: RegistrationKind): EnrollmentValues {
  return {
    isOpen: kind === "event",
    mode: "",
    gender: "",
    minAge: "",
    maxAge: "",
    acceptsGuests: false,
    capacity: "",
    deadline: "",
    pricing: "free",
    prices: [newPrice()],
    methods: [],
    maxInstallments: "",
    installmentsAbove: "",
    feeMode: "",
  };
}

const numberText = (value: number | null): string => (value === null ? "" : String(value));

export function enrollmentFromSettings(kind: RegistrationKind, settings: EnrollmentSettings | null): EnrollmentValues {
  const empty = emptyEnrollment(kind);
  if (!settings) return empty;
  const [first] = settings.prices;
  // "Gratuito" é o atalho de um valor único de R$ 0,00 sem data.
  const free = settings.prices.length === 1 && first.amount === 0 && first.until === null;
  return {
    isOpen: kind === "event" || settings.is_open,
    mode: settings.enrollment_mode ?? "",
    gender: settings.gender ?? "",
    minAge: numberText(settings.min_age),
    maxAge: numberText(settings.max_age),
    acceptsGuests: settings.accepts_guests,
    capacity: numberText(settings.capacity),
    deadline: settings.deadline ?? "",
    pricing: free ? "free" : "paid",
    prices: free
      ? empty.prices
      : settings.prices.map(({ amount, until }) => ({ ...newPrice(), amount: formatOffering(amount), until: until ?? "" })),
    methods: settings.methods,
    maxInstallments: numberText(settings.max_installments),
    installmentsAbove: settings.installments_above === null ? "" : formatOffering(settings.installments_above),
    feeMode: settings.fee_mode ?? "",
  };
}

/** A cópia (GER-04): o prazo e os "Até" que já passaram ficam em branco; sem o "hoje" do servidor, todos. */
export function duplicateEnrollment(
  kind: RegistrationKind,
  settings: EnrollmentSettings | null,
  today: string | null,
): EnrollmentValues {
  const values = enrollmentFromSettings(kind, settings);
  const future = (date: string) => (today && date >= today ? date : "");
  return {
    ...values,
    deadline: future(values.deadline),
    prices: values.prices.map((price) => ({ ...price, until: future(price.until) })),
  };
}

/** O que o bloco precisa saber da turma ou do evento para conferir as datas. */
export interface EnrollmentContext {
  kind: RegistrationKind;
  /** O primeiro dia e o último; vazios enquanto a pessoa não os informa. */
  start: string;
  end: string;
  /** O dia do servidor; nulo se ele não respondeu (então "no passado" só é conferido no banco). */
  today: string | null;
  /** As datas "Até" já gravadas, que podem ter passado. */
  savedUntil: readonly string[];
  /** Nulo enquanto não se sabe. */
  paymentsReady: boolean | null;
}

const NO_LIMIT = "9999-12-31";

/** O último dia de inscrição, ou nulo sem as datas da turma ou do evento. */
export function lastDayOf(values: EnrollmentValues, { kind, start, end }: EnrollmentContext): string | null {
  if (!isCompleteIsoDate(start) || (kind === "class" && !isCompleteIsoDate(end))) return null;
  return registrationLastDay(kind, isCompleteIsoDate(values.deadline) ? values.deadline : null, start, end);
}

/** A lista que vai para o servidor; um valor em branco fica nulo. */
function priceList(values: EnrollmentValues): { amount: number | null; until: string | null }[] {
  if (values.pricing === "free") return [{ amount: 0, until: null }];
  return values.prices.map(({ amount, until }) => ({ amount: offeringValue(amount), until: until || null }));
}

/** Algum valor maior que zero: só então há meios, parcelas e taxa (T6). */
export function chargesAnything(values: EnrollmentValues): boolean {
  return priceList(values).some(({ amount }) => (amount ?? 0) > 0);
}

const intIn = (text: string, min: number, max: number): boolean => {
  const value = Number(text);
  return /^\d+$/.test(text) && value >= min && value <= max;
};

function validatePrices(values: EnrollmentValues, context: EnrollmentContext): EnrollmentErrors {
  const errors: EnrollmentErrors = {};
  if (values.pricing === "free") return errors;
  const prices = priceList(values);
  prices.forEach(({ amount }, index) => {
    if (amount === null || amount > MAX_AMOUNT) errors[`price_amount_${index}`] = ENROLLMENT_TEXTS.errors.amount;
  });
  // As datas à parte: um valor em branco não esconde a data errada de outra linha.
  const problem = pricesProblem(
    prices.map(({ until }) => ({ amount: 0, until })),
    lastDayOf(values, context) ?? NO_LIMIT,
    context.today ?? "",
    context.savedUntil,
  );
  if (problem) errors[problem.index < prices.length ? `price_until_${problem.index}` : "prices"] = problem.message;
  if (chargesAnything(values) && context.paymentsReady === false) errors.prices = ENROLLMENT_TEXTS.paymentsNotReady;
  return errors;
}

function validateCharge(values: EnrollmentValues): EnrollmentErrors {
  const texts = ENROLLMENT_TEXTS.errors;
  const errors: EnrollmentErrors = {};
  if (!chargesAnything(values)) return errors;
  if (values.methods.length === 0) errors.methods = texts.methods;
  if (!values.feeMode) errors.fee_mode = texts.feeMode;
  if (!values.methods.includes("credit_card")) return errors;
  if (!intIn(values.maxInstallments, 1, 12)) errors.max_installments = texts.maxInstallments;
  else if (Number(values.maxInstallments) > 1) {
    const above = offeringValue(values.installmentsAbove);
    if (above === null || above > MAX_AMOUNT) errors.installments_above = texts.installmentsAbove;
  }
  return errors;
}

export function validateEnrollment(values: EnrollmentValues, context: EnrollmentContext): EnrollmentErrors {
  if (!values.isOpen) return {};
  const texts = ENROLLMENT_TEXTS.errors;
  const { kind, start, end } = context;
  const errors: EnrollmentErrors = {};
  if (kind === "class" && !values.mode) errors.enrollment_mode = texts.mode;
  const minOk = intIn(values.minAge, 0, 120);
  if (values.minAge && !minOk) errors.min_age = texts.age;
  if (values.maxAge && !intIn(values.maxAge, 0, 120)) errors.max_age = texts.age;
  else if (values.maxAge && minOk && Number(values.maxAge) < Number(values.minAge)) errors.max_age = texts.ageOrder;
  if (values.capacity && !intIn(values.capacity, 1, 100_000)) errors.capacity = texts.capacity;
  const limit = kind === "event" ? start : end;
  if (values.deadline && isCompleteIsoDate(limit) && values.deadline > limit) errors.deadline = texts.deadlineTooLate[kind];
  return { ...errors, ...validatePrices(values, context), ...(context.paymentsReady === false ? {} : validateCharge(values)) };
}

const intOrNull = (text: string): number | null => (text === "" ? null : Number(text));

/** O `_registration`. Com a turma desligada, só `is_open`: o resto da configuração fica como estava. */
export function toEnrollmentPayload(values: EnrollmentValues, kind: RegistrationKind): EnrollmentPayload | { is_open: false } {
  if (!values.isOpen) return { is_open: false };
  const charges = chargesAnything(values);
  const card = charges && values.methods.includes("credit_card");
  const maxInstallments = card ? intOrNull(values.maxInstallments) : null;
  return {
    is_open: true,
    enrollment_mode: kind === "class" ? values.mode || null : null,
    gender: values.gender || null,
    min_age: intOrNull(values.minAge),
    max_age: intOrNull(values.maxAge),
    accepts_guests: values.acceptsGuests,
    capacity: intOrNull(values.capacity),
    deadline: values.deadline || null,
    prices: priceList(values).map(({ amount, until }) => ({ amount: amount ?? 0, until })),
    // Na ordem da tela, e não na dos toques: marcar e desmarcar não conta como mudança.
    methods: charges ? METHODS.filter((method) => values.methods.includes(method)) : null,
    max_installments: maxInstallments,
    installments_above: (maxInstallments ?? 0) > 1 ? offeringValue(values.installmentsAbove) : null,
    fee_mode: charges ? values.feeMode || null : null,
  };
}

export type PricePreview =
  | { kind: "price"; price: CurrentPrice }
  /** Sem valor para hoje: quem abre a página vê as inscrições encerradas. */
  | { kind: "closed" };

/** "A pessoa vê hoje:"; nulo enquanto falta algum dado para saber. */
export function previewPrice(values: EnrollmentValues, context: EnrollmentContext): PricePreview | null {
  const lastDay = lastDayOf(values, context);
  const { today } = context;
  if (!today || !lastDay) return null;
  const errors = validatePrices(values, { ...context, paymentsReady: null });
  if (Object.keys(errors).length > 0) return null;
  const prices = priceList(values).map(({ amount, until }) => ({ amount: amount ?? 0, until }));
  const price = currentPrice(prices, today, lastDay);
  return price ? { kind: "price", price } : { kind: "closed" };
}

/** O último dia com valor, quando ele vem antes do prazo (o aviso que não impede salvar, INS-04). */
export function pricesEndEarly(values: EnrollmentValues, context: EnrollmentContext): string | null {
  const lastDay = lastDayOf(values, context);
  if (values.pricing === "free" || !lastDay) return null;
  const until = values.prices[values.prices.length - 1]?.until ?? "";
  return isCompleteIsoDate(until) && until < lastDay ? until : null;
}

/** O campo da tela para a recusa do servidor; nulo se ela não é deste bloco. */
export function enrollmentErrorField(field: string | null, code: string, index: number | null): EnrollmentField | null {
  if (field === "prices" && index !== null && index >= 0 && index < MAX_PRICES && code !== "payments_not_configured") {
    return code === "price_amount_invalid" ? `price_amount_${index}` : `price_until_${index}`;
  }
  return ENROLLMENT_FIELDS.find((known) => known === field) ?? null;
}

// --- Leitura da resposta ---

const numberOrNull = (value: unknown): number | null => (typeof value === "number" ? value : null);
const stringOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);
const oneOf = <T extends string>(value: unknown, options: readonly T[]): T | null =>
  options.find((option) => option === value) ?? null;

function readSettings(value: unknown): EnrollmentSettings | null {
  if (!isJsonObject(value)) return null;
  const prices = Array.isArray(value.prices) ? value.prices.filter(isJsonObject) : [];
  const methods: unknown[] = Array.isArray(value.methods) ? value.methods : [];
  return {
    is_open: value.is_open === true,
    enrollment_mode: oneOf<EnrollmentMode>(value.enrollment_mode, ["automatic", "approval"]),
    gender: oneOf<Gender>(value.gender, ["M", "F"]),
    min_age: numberOrNull(value.min_age),
    max_age: numberOrNull(value.max_age),
    accepts_guests: value.accepts_guests === true,
    capacity: numberOrNull(value.capacity),
    deadline: stringOrNull(value.deadline),
    prices: prices.map((price) => ({ amount: numberOrNull(price.amount) ?? 0, until: stringOrNull(price.until) })),
    methods: METHODS.filter((method) => methods.includes(method)),
    max_installments: numberOrNull(value.max_installments),
    installments_above: numberOrNull(value.installments_above),
    fee_mode: oneOf<FeeMode>(value.fee_mode, ["add", "absorb"]),
  };
}

/** Lê a resposta da `registration_config`. */
export function readEnrollmentConfig(value: unknown): EnrollmentConfig {
  const data = isJsonObject(value) ? value : {};
  return {
    paymentsReady: data.payments_ready === true,
    settings: readSettings(data.settings),
    hasActiveRegistrations: (numberOrNull(data.active_registrations) ?? 0) > 0,
  };
}

/** As datas "Até" gravadas. */
export const savedUntilDates = (settings: EnrollmentSettings | null): string[] =>
  (settings?.prices ?? []).flatMap(({ until }) => (until ? [until] : []));
