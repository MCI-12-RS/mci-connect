// O formulário do evento (T12): valores, conferência e o corpo da `save_church_event`. Sem React. A
// regra vale no banco; aqui ela só dá o retorno na hora.

import type { Database } from "@/integrations/supabase/types";
import { formatIsoDateBr, formatSpDateTime, isCompleteIsoDate } from "@/lib/dates/sao-paulo";
import {
  duplicateEnrollment,
  emptyEnrollment,
  ENROLLMENT_FIELDS,
  enrollmentFromSettings,
  toEnrollmentPayload,
  validateEnrollment,
  type EnrollmentContext,
  type EnrollmentField,
  type EnrollmentValues,
} from "@/lib/enrollment/config";
import { receiptPrefixError } from "@/lib/enrollment/receipt-prefix";
import { isValidHhmm, toHhmm } from "@/lib/time/hhmm";
import type { EventConfig, EventListRow, EventPage } from "./event";
import { EVENT_TEXTS } from "./texts";

const TEXTS = EVENT_TEXTS.form.errors;

export type SaveEventArgs = Database["public"]["Functions"]["save_church_event"]["Args"];

export interface EventFormValues {
  title: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  description: string;
  /** O caminho da imagem (EVT-04); vazio: sem imagem. */
  imagePath: string;
  receiptPrefix: string;
  enrollment: EnrollmentValues;
}

const EVENT_FIELDS = [
  "title",
  "starts_at",
  "start_time",
  "ends_at",
  "end_time",
  "location",
  "description",
  "image_path",
  "receipt_prefix",
] as const;
export type EventFormField = (typeof EVENT_FIELDS)[number] | EnrollmentField;
export const EVENT_FORM_FIELDS: readonly EventFormField[] = [...EVENT_FIELDS, ...ENROLLMENT_FIELDS];
export type EventFormErrors = Partial<Record<EventFormField, string>>;

export function emptyEventForm(): EventFormValues {
  return {
    title: "",
    startDate: "",
    startTime: "",
    endDate: "",
    endTime: "",
    location: "",
    description: "",
    imagePath: "",
    receiptPrefix: "",
    enrollment: emptyEnrollment("event"),
  };
}

const splitLocal = (local: string): [string, string] => [local.slice(0, 10), toHhmm(local.slice(11))];

export function eventFormFromPage(page: EventPage, config: EventConfig): EventFormValues {
  const [startDate, startTime] = splitLocal(config.startsAtLocal);
  const [endDate, endTime] = splitLocal(config.endsAtLocal);
  return {
    title: page.title,
    startDate,
    startTime,
    endDate,
    endTime,
    location: page.location ?? "",
    description: page.description,
    imagePath: page.imagePath ?? "",
    receiptPrefix: config.receiptPrefix,
    enrollment: enrollmentFromSettings("event", config.settings),
  };
}

/** A cópia (GER-04): as datas que já passaram ficam em branco, com o horário delas; sem o "hoje", todas. */
export function duplicateEvent(page: EventPage, config: EventConfig, today: string | null): EventFormValues {
  const source = eventFormFromPage(page, config);
  const future = (date: string) => (today && date >= today ? date : "");
  const endDate = future(source.endDate);
  return {
    ...source,
    startDate: future(source.startDate),
    endDate,
    endTime: endDate ? source.endTime : "",
    enrollment: duplicateEnrollment("event", config.settings, today),
  };
}

export interface EventFormFacts extends Pick<EnrollmentContext, "today" | "savedUntil" | "paymentsReady"> {
  /** O evento já começou: só título, descrição, imagem e término mudam (EVT-05). */
  hasStarted: boolean;
}

export const eventEnrollmentContext = (values: EventFormValues, facts: EventFormFacts): EnrollmentContext => ({
  kind: "event",
  start: values.startDate,
  end: values.endDate,
  today: facts.today,
  savedUntil: facts.savedUntil,
  paymentsReady: facts.paymentsReady,
});

function validateEnd(values: EventFormValues): EventFormErrors {
  const { startDate, startTime, endDate, endTime } = values;
  if (!endDate && !endTime) return {};
  const errors: EventFormErrors = {};
  if (!isCompleteIsoDate(endDate)) errors.ends_at = TEXTS.endDate;
  if (!isValidHhmm(endTime)) errors.end_time = TEXTS.endTime;
  if (errors.ends_at || errors.end_time || !isCompleteIsoDate(startDate) || !isValidHhmm(startTime)) return errors;
  return `${endDate}T${endTime}` < `${startDate}T${startTime}` ? { ends_at: TEXTS.endBeforeStart } : errors;
}

export function validateEventForm(values: EventFormValues, facts: EventFormFacts): EventFormErrors {
  const errors: EventFormErrors = {};
  const title = values.title.trim();
  if (!title) errors.title = TEXTS.title;
  else if (title.length > 120) errors.title = TEXTS.titleTooLong;
  const description = values.description.trim();
  if (!description) errors.description = TEXTS.description;
  else if (description.length > 5000) errors.description = TEXTS.descriptionTooLong;
  Object.assign(errors, validateEnd(values));
  if (facts.hasStarted) return errors;

  if (!isCompleteIsoDate(values.startDate)) errors.starts_at = TEXTS.startDate;
  // No mesmo dia, quem confere o horário é o servidor.
  else if (facts.today && values.startDate < facts.today) errors.starts_at = TEXTS.startPast;
  if (!isValidHhmm(values.startTime)) errors.start_time = TEXTS.startTime;
  if (values.location.trim().length > 200) errors.location = TEXTS.locationTooLong;
  const prefixError = receiptPrefixError(values.receiptPrefix);
  if (prefixError) errors.receipt_prefix = prefixError;
  return { ...errors, ...validateEnrollment(values.enrollment, eventEnrollmentContext(values, facts)) };
}

/** O corpo da gravação. Começado o evento, as inscrições vão nulas: o servidor mantém as gravadas. */
export function toSaveEventArgs(id: string | null, values: EventFormValues, hasStarted: boolean): SaveEventArgs {
  return {
    _id: id,
    _title: values.title.trim(),
    _description: values.description.trim(),
    _starts_at: `${values.startDate}T${values.startTime}`,
    _ends_at: values.endDate ? `${values.endDate}T${values.endTime}` : null,
    _location: values.location.trim() || null,
    // Nulo apaga a imagem.
    _image_path: values.imagePath || null,
    _receipt_prefix: values.receiptPrefix.trim().toUpperCase() || null,
    _registration: hasStarted ? null : toEnrollmentPayload(values.enrollment, "event"),
  };
}

/** O mesmo envio, sem contar o id. */
export const sameEventContent = ({ _id: _a, ...a }: SaveEventArgs, { _id: _b, ...b }: SaveEventArgs): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** O evento da lista é o deste envio? A lista não traz descrição nem inscrições, que então não contam. */
export function isCreatedEvent(row: EventListRow, sent: SaveEventArgs): boolean {
  const matches = (instant: string | null, local: string | null) => {
    if (!instant || !local) return !instant && !local;
    const at = formatSpDateTime(instant);
    return at?.date === formatIsoDateBr(local.slice(0, 10)) && at.time === local.slice(11, 16);
  };
  return (
    !row.is_cancelled &&
    row.title === sent._title &&
    matches(row.starts_at, sent._starts_at) &&
    matches(row.ends_at, sent._ends_at) &&
    row.location === sent._location &&
    row.image_path === sent._image_path
  );
}
