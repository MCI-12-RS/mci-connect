// O contrato da inscrição (INS.02, DT-EE-18 e DT-EE-19): os JSONs da Edge Function `registration-public`
// e das RPCs `registration_*`, lidos com conferência. Sem React.

import { isJsonObject, type JsonObject } from "@/lib/errors";
import type { RegistrationKind } from "@/lib/registrations/price-rule";

export type { RegistrationKind };

export type RegistrationStatus = "pending_payment" | "confirmed" | "expired" | "cancelled";
export type EnrollmentStep = "awaiting_approval" | "pending" | "enrolled";
export type RegistrationMadeBy = "organization" | "other" | "self";
export type ReceiptMethod = "free" | "exempt" | "pix" | "credit_card";
export type TargetState = "open" | "off" | "closed" | "cancelled";

export interface RegistrationReason {
  code: string;
  message: string;
}

/** A inscrição de alguém nesta turma ou evento (INS-27). */
export interface RegistrationSituation {
  id: string;
  status: RegistrationStatus;
  amount: number;
  expires_at: string | null;
  enrollment_step: EnrollmentStep | null;
  made_by: RegistrationMadeBy | null;
  receipt_number: string | null;
  receipt_method: ReceiptMethod | null;
}

export interface PagePrice {
  amount: number;
  until: string | null;
  next_amount: number | null;
  next_from: string | null;
}

/** O que só aparece enquanto a turma ou o evento se divulga (INS-24). */
export interface TargetDetails {
  description: string | null;
  image_path: string | null;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  meeting_day: string | null;
  meeting_time: string | null;
  location: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  teacher_names: string[];
  prerequisite_names: string[];
  gender: "M" | "F" | null;
  min_age: number | null;
  max_age: number | null;
  accepts_guests: boolean;
  last_day: string | null;
  /** Nulo: sem limite. */
  seats_left: number | null;
  price: PagePrice | null;
  enrollment_mode: "automatic" | "approval" | null;
}

export type RequiredSelfField = "name" | "birth_date" | "cpf";

/** A situação de quem está logado (`registration_page`). */
export interface SelfSituation {
  registration: RegistrationSituation | null;
  /** A matrícula na turma, inclusive a direta (sem inscrição). */
  enrollment_id: string | null;
  blocked: RegistrationReason | null;
  missing: RequiredSelfField[];
}

export interface RegistrationPage {
  kind: RegistrationKind;
  id: string;
  name: string;
  school_name: string | null;
  state: TargetState;
  today: string;
  /** O que impede qualquer pessoa (cancelado, prazo, vagas). */
  blocked: RegistrationReason | null;
  /** Nulo: só o nome (inscrições desligadas ou turma encerrada). */
  details: TargetDetails | null;
  /** Nulo sem login. */
  self: SelfSituation | null;
}

export interface Receipt {
  registration_id: string;
  number: string;
  amount: number;
  method: ReceiptMethod;
  issued_at: string;
  person_name: string;
  status: RegistrationStatus | null;
  enrollment_step: EnrollmentStep | null;
  kind: RegistrationKind;
  target_id: string;
  name: string;
  school_name: string | null;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  location: string | null;
}

export interface CoupleOption {
  g12_id: string;
  name: string;
}

export interface CellOption {
  cell_id: string;
  leader_name: string;
  meeting_day: string | null;
  neighborhood: string | null;
}

const text = (from: JsonObject, key: string): string | null => {
  const value = from[key];
  return typeof value === "string" && value !== "" ? value : null;
};
const number = (from: JsonObject, key: string): number | null => {
  const value = from[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
const texts = (from: JsonObject, key: string): string[] => {
  const value = from[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
};
const choice = <T extends string>(from: JsonObject, key: string, options: readonly T[]): T | null =>
  options.find((option) => option === from[key]) ?? null;

const KINDS = ["class", "event"] as const;
const STATUSES = ["pending_payment", "confirmed", "expired", "cancelled"] as const;
const STEPS = ["awaiting_approval", "pending", "enrolled"] as const;
const METHODS = ["free", "exempt", "pix", "credit_card"] as const;

export function parseReason(value: unknown): RegistrationReason | null {
  if (!isJsonObject(value)) return null;
  const code = text(value, "code");
  const message = text(value, "message");
  return code && message ? { code, message } : null;
}

export function parseSituation(value: unknown): RegistrationSituation | null {
  if (!isJsonObject(value)) return null;
  const id = text(value, "id");
  const status = choice(value, "status", STATUSES);
  if (!id || !status) return null;
  return {
    id,
    status,
    amount: number(value, "amount") ?? 0,
    expires_at: text(value, "expires_at"),
    enrollment_step: choice(value, "enrollment_step", STEPS),
    made_by: choice(value, "made_by", ["organization", "other", "self"]),
    receipt_number: text(value, "receipt_number"),
    receipt_method: choice(value, "receipt_method", METHODS),
  };
}

function parsePrice(value: unknown): PagePrice | null {
  if (!isJsonObject(value)) return null;
  const amount = number(value, "amount");
  if (amount === null) return null;
  return { amount, until: text(value, "until"), next_amount: number(value, "next_amount"), next_from: text(value, "next_from") };
}

function parseDetails(page: JsonObject): TargetDetails {
  return {
    description: text(page, "description"),
    image_path: text(page, "image_path"),
    start_date: text(page, "start_date"),
    end_date: text(page, "end_date"),
    starts_at: text(page, "starts_at"),
    ends_at: text(page, "ends_at"),
    meeting_day: text(page, "meeting_day"),
    meeting_time: text(page, "meeting_time"),
    location: text(page, "location"),
    primary_color: text(page, "primary_color"),
    secondary_color: text(page, "secondary_color"),
    teacher_names: texts(page, "teacher_names"),
    prerequisite_names: texts(page, "prerequisite_names"),
    gender: choice(page, "gender", ["M", "F"]),
    min_age: number(page, "min_age"),
    max_age: number(page, "max_age"),
    accepts_guests: page.accepts_guests === true,
    last_day: text(page, "last_day"),
    seats_left: number(page, "seats_left"),
    price: parsePrice(page.price),
    enrollment_mode: choice(page, "enrollment_mode", ["automatic", "approval"]),
  };
}

const REQUIRED_SELF_FIELDS = ["name", "birth_date", "cpf"] as const;

function parseSelf(value: unknown): SelfSituation | null {
  if (!isJsonObject(value)) return null;
  const missing = texts(value, "missing");
  return {
    registration: parseSituation(value.registration),
    enrollment_id: text(value, "enrollment_id"),
    blocked: parseReason(value.blocked),
    missing: REQUIRED_SELF_FIELDS.filter((field) => missing.includes(field)),
  };
}

/** A página da turma ou do evento; `null` fora do contrato. */
export function parseRegistrationPage(value: unknown): RegistrationPage | null {
  if (!isJsonObject(value)) return null;
  const kind = choice(value, "kind", KINDS);
  const id = text(value, "id");
  const name = text(value, "name");
  const state = choice(value, "state", ["open", "off", "closed", "cancelled"]);
  const today = text(value, "today");
  if (!kind || !id || !name || !state || !today) return null;
  return {
    kind,
    id,
    name,
    school_name: text(value, "school_name"),
    state,
    today,
    blocked: parseReason(value.blocked),
    details: value.details === true ? parseDetails(value) : null,
    self: parseSelf(value.self),
  };
}

export function parseReceipt(value: unknown): Receipt | null {
  if (!isJsonObject(value)) return null;
  const registration_id = text(value, "registration_id");
  const receiptNumber = text(value, "number");
  const method = choice(value, "method", METHODS);
  const issued_at = text(value, "issued_at");
  const kind = choice(value, "kind", KINDS);
  const target_id = text(value, "target_id");
  const name = text(value, "name");
  if (!registration_id || !receiptNumber || !method || !issued_at || !kind || !target_id || !name) return null;
  return {
    registration_id,
    number: receiptNumber,
    amount: number(value, "amount") ?? 0,
    method,
    issued_at,
    person_name: text(value, "person_name") ?? "",
    status: choice(value, "status", STATUSES),
    enrollment_step: choice(value, "enrollment_step", STEPS),
    kind,
    target_id,
    name,
    school_name: text(value, "school_name"),
    start_date: text(value, "start_date"),
    end_date: text(value, "end_date"),
    starts_at: text(value, "starts_at"),
    ends_at: text(value, "ends_at"),
    location: text(value, "location"),
  };
}

const parseList = <T>(value: unknown, read: (row: JsonObject) => T | null): T[] =>
  Array.isArray(value) ? value.flatMap((row) => (isJsonObject(row) ? (read(row) ?? []) : [])) : [];

export const parseCouples = (value: unknown): CoupleOption[] =>
  parseList(value, (row) => {
    const g12_id = text(row, "g12_id");
    const name = text(row, "name");
    return g12_id && name ? { g12_id, name } : null;
  });

export const parseCells = (value: unknown): CellOption[] =>
  parseList(value, (row) => {
    const cell_id = text(row, "cell_id");
    const leader_name = text(row, "leader_name");
    return cell_id && leader_name
      ? { cell_id, leader_name, meeting_day: text(row, "meeting_day"), neighborhood: text(row, "neighborhood") }
      : null;
  });
