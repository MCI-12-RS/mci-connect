// O formulário da pessoa da inscrição (T14): "Primeira vez", "Outra pessoa" e "Meus dados". O banco repete
// todas as regras; aqui é só o retorno rápido. Sem React.

import { formatIsoDateBr, parseIsoDate } from "@/lib/dates/sao-paulo";
import { birthDateProblem } from "@/lib/members/birth-date";
import { isPlaceholderEmail, isValidCpf, isValidEmail, normalizeDigits, normalizeMobile } from "@/lib/members/identifiers";
import { isValidPersonName, normalizePersonName } from "@/lib/members/name";
import { MEMBER_RULE_TEXTS as RULES } from "@/lib/members/texts";
import { REGISTRATION_TEXTS as TEXTS } from "./texts";

export interface PickedOption {
  id: string;
  label: string;
}

export interface PersonFormValues {
  name: string;
  /** "" enquanto não escolhido. */
  gender: string;
  birth_date: string;
  cpf: string;
  mobile_whatsapp: string;
  email: string;
  phone: string;
  zip_code: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  ministry: PickedOption | null;
  guest: boolean;
  has_cell: boolean;
  cell: PickedOption | null;
  authorized: boolean;
}

export const EMPTY_PERSON: PersonFormValues = {
  name: "",
  gender: "",
  birth_date: "",
  cpf: "",
  mobile_whatsapp: "",
  email: "",
  phone: "",
  zip_code: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
  ministry: null,
  guest: false,
  has_cell: false,
  cell: null,
  authorized: false,
};

/** Os campos que mostram erro, na ordem da tela. */
export const PERSON_FIELDS = [
  "name",
  "gender",
  "birth_date",
  "cpf",
  "mobile_whatsapp",
  "email",
  "phone",
  "ministry",
  "cell",
  "address",
  "authorized",
] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];
export type PersonErrors = Partial<Record<PersonField, string>>;

/**
 * - `first_time`: sem login, CPF e data já vieram da identificação; celular obrigatório.
 * - `other`: com login, CPF e data obrigatórios, ministério ou Convidado e a autorização.
 * - `own`: o próprio cadastro, só com os dados pessoais.
 */
export type PersonFormMode = "first_time" | "other" | "own";

export interface PersonRules {
  mode: PersonFormMode;
  today: string;
  /** `other`: o CPF já tem cadastro; ministério e célula não valem para ele. */
  existingPerson?: boolean;
  /** `own`: o que está gravado; o que não mudou não é recusado pelo formato (P24). */
  stored?: PersonFormValues;
}

const ADDRESS_FIELDS = ["zip_code", "street", "number", "complement", "neighborhood", "city", "state"] as const;
export type AddressField = (typeof ADDRESS_FIELDS)[number];

export function cpfProblem(cpf: string): string | null {
  const digits = normalizeDigits(cpf);
  if (!digits) return TEXTS.identify.cpfRequired;
  return isValidCpf(digits) ? null : TEXTS.identify.cpfInvalid;
}

export function birthDateError(birthDate: string, today: string): string | null {
  if (!parseIsoDate(birthDate)) return TEXTS.identify.birthDateRequired;
  const problem = birthDateProblem(birthDate, today);
  if (problem === "birth_date_future") return RULES.birthDateFuture;
  return problem === "birth_date_too_old" ? RULES.birthDateTooOld : null;
}

function mobileError(mobile: string, required: boolean): string | null {
  if (mobile.trim() === "") return required ? TEXTS.person.mobileRequired : null;
  return normalizeMobile(mobile) === null ? RULES.mobileInvalid : null;
}

function emailError(email: string): string | null {
  if (email.trim() === "") return null;
  if (isPlaceholderEmail(email)) return RULES.emailPlaceholder;
  return isValidEmail(email) ? null : RULES.emailInvalid;
}

/** Todos os erros de uma vez (P22). */
export function validatePerson(values: PersonFormValues, { mode, today, existingPerson = false, stored }: PersonRules): PersonErrors {
  const errors: PersonErrors = {};
  const set = (field: PersonField, error: string | null) => {
    if (error) errors[field] = error;
  };
  const unchanged = (field: "mobile_whatsapp" | "email") => mode === "own" && stored?.[field] === values[field];

  if (!isValidPersonName(values.name)) set("name", RULES.nameInvalid);
  if (values.gender !== "M" && values.gender !== "F") set("gender", RULES.genderRequired);
  if (mode !== "first_time") {
    set("birth_date", birthDateError(values.birth_date, today));
    set("cpf", cpfProblem(values.cpf));
  }
  if (!unchanged("mobile_whatsapp")) set("mobile_whatsapp", mobileError(values.mobile_whatsapp, mode === "first_time"));
  if (!unchanged("email")) set("email", emailError(values.email));
  if (mode === "own") return errors;

  if (!existingPerson) {
    if (mode === "other" && !values.ministry && !values.guest) set("ministry", TEXTS.person.ministryRequired);
    if (values.has_cell && !values.guest && !values.cell) {
      set("cell", values.ministry ? TEXTS.person.cellRequired : TEXTS.person.cellNeedsMinistry);
    }
  }
  if (mode === "other" && !values.authorized) set("authorized", TEXTS.person.authorizationRequired);
  return errors;
}

/** Trocar o ministério limpa a célula (INS-12). */
export const withMinistry = (values: PersonFormValues, ministry: PickedOption | null): Partial<PersonFormValues> => ({
  ministry,
  cell: ministry?.id === values.ministry?.id ? values.cell : null,
});

/** O que o interruptor desligado deixa de enviar (P20): o valor volta se ele for ligado de novo. */
export function droppedChoiceText(values: PersonFormValues): string | null {
  if (values.guest) return values.ministry ? TEXTS.person.ministryRemoved : null;
  return !values.has_cell && values.cell ? TEXTS.person.cellRemoved : null;
}

/** A pessoa como a `registration_submit` a recebe; o que está vazio não vai. */
export type PersonPayload = Record<string, string | boolean>;

export function personPayload(values: PersonFormValues, { existingPerson = false }: { existingPerson?: boolean } = {}): PersonPayload {
  const payload: PersonPayload = {
    name: normalizePersonName(values.name) ?? "",
    gender: values.gender,
    birth_date: values.birth_date,
    cpf: normalizeDigits(values.cpf) ?? "",
  };
  const optional = (key: string, value: string | null) => {
    if (value) payload[key] = value;
  };
  optional("mobile_whatsapp", values.mobile_whatsapp.trim());
  optional("email", values.email.trim());
  for (const field of ADDRESS_FIELDS) optional(field, values[field].trim());
  if (existingPerson) return payload;
  if (values.guest) payload.declared_guest = true;
  else {
    optional("ministry_g12_id", values.ministry?.id ?? null);
    if (values.has_cell) optional("cell_id", values.cell?.id ?? null);
  }
  return payload;
}

/** O nome do campo no banco para o da tela. */
const SERVER_FIELDS: Readonly<Record<string, PersonField>> = {
  name: "name",
  gender: "gender",
  birth_date: "birth_date",
  cpf: "cpf",
  mobile_whatsapp: "mobile_whatsapp",
  email: "email",
  phone: "phone",
  ministry_g12_id: "ministry",
  declared_guest: "ministry",
  cell_id: "cell",
  consent_version: "authorized",
};

/** Os campos da tela de uma recusa do servidor, sem repetir. */
export function refusedPersonFields(fields: readonly string[]): PersonField[] {
  return [...new Set(fields.flatMap((field) => SERVER_FIELDS[field] ?? []))];
}

const IN_USE_TEXTS: Partial<Record<PersonField, string>> = {
  mobile_whatsapp: TEXTS.person.mobileInUse,
  email: TEXTS.person.emailInUse,
};

/** A mensagem de um campo recusado: com celular e e-mail repetidos juntos, cada um com a sua (INS-26). */
export function refusalMessage(refusal: { code: string; message: string }, field: PersonField, count: number): string {
  return refusal.code === "value_in_use" && count > 1 ? (IN_USE_TEXTS[field] ?? refusal.message) : refusal.message;
}

/** Algo nos "Mais dados (opcional)": o bloco abre sozinho quando tem erro ou valor. */
export const hasOptionalData = (values: PersonFormValues): boolean =>
  [values.mobile_whatsapp, values.email, ...ADDRESS_FIELDS.map((field) => values[field])].some((value) => value.trim() !== "");

const genderLabel = (gender: string): string => (gender === "M" ? TEXTS.person.male : gender === "F" ? TEXTS.person.female : "");

/** As linhas da Revisão, sem as vazias: só o que vai ser enviado. */
export function reviewRows(values: PersonFormValues, { existingPerson = false }: { existingPerson?: boolean } = {}): { label: string; value: string }[] {
  const P = TEXTS.person;
  const street = [values.street, values.number, values.complement].map((part) => part.trim()).filter(Boolean).join(", ");
  const city = [values.city, values.state].map((part) => part.trim()).filter(Boolean).join("/");
  const ministry = values.guest ? TEXTS.review.guest : (values.ministry?.label ?? "");
  return [
    { label: P.otherName, value: normalizePersonName(values.name) ?? "" },
    { label: TEXTS.identify.birthDate, value: values.birth_date ? formatIsoDateBr(values.birth_date) : "" },
    { label: P.gender, value: genderLabel(values.gender) },
    { label: TEXTS.identify.cpf, value: values.cpf },
    { label: P.mobile, value: values.mobile_whatsapp.trim() },
    { label: P.email, value: values.email.trim() },
    { label: P.phone, value: values.phone.trim() },
    { label: P.ministry, value: existingPerson ? "" : ministry },
    { label: P.cell, value: existingPerson || values.guest || !values.has_cell ? "" : (values.cell?.label ?? "") },
    { label: P.address, value: [street, values.neighborhood.trim(), city, values.zip_code.trim()].filter(Boolean).join(" · ") },
  ].filter((row) => row.value !== "");
}
