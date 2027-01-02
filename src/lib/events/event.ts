// As leituras de Eventos (T11 e T12): o que a lista e a página mostram. Sem React.

import type { Database } from "@/integrations/supabase/types";
import { formatSpDateTime } from "@/lib/dates/sao-paulo";
import { readEnrollmentConfig, type EnrollmentConfig } from "@/lib/enrollment/config";
import { targetState, type TargetState } from "@/lib/enrollment/target";
import { isJsonObject } from "@/lib/errors";

export const EVENTS_PATH = "/church-events";
export const eventPath = (id: string): string => `${EVENTS_PATH}/${id}`;

/** A lista é fixa em 12 por página (T11): 2 ou 3 colunas sempre cheias. */
export const EVENTS_PAGE_SIZE = 12;

type EventListResult = Database["public"]["Functions"]["church_events_list"]["Returns"][number];

/** A linha da `church_events_list`. O gerador de tipos não marca as colunas que vêm nulas. */
export type EventListRow = Pick<EventListResult, "id" | "title" | "starts_at" | "is_cancelled" | "total_count"> & {
  [Key in "ends_at" | "location" | "image_path" | "blocked_code" | "amount"]: EventListResult[Key] | null;
};

/** O selo do cartão: cancelado vence o resto. */
export const eventState = (row: Pick<EventListRow, "is_cancelled" | "blocked_code">): TargetState =>
  row.is_cancelled ? "cancelled" : targetState(row.blocked_code);

/** "10/03/2027 19:00", "10/03/2027, das 19:00 às 22:00" ou "12/03 a 14/03/2027" (T11), em Brasília. */
export function eventPeriod(startsAt: string, endsAt: string | null, { detailed = false } = {}): string {
  const start = formatSpDateTime(startsAt);
  if (!start) return "";
  const end = formatSpDateTime(endsAt);
  if (!end) return `${start.date} ${start.time}`;
  if (start.date === end.date) {
    return detailed ? `${start.date}, das ${start.time} às ${end.time}` : `${start.date} ${start.time}`;
  }
  if (detailed) return `${start.date} ${start.time} a ${end.date} ${end.time}`;
  const sameYear = start.date.slice(6) === end.date.slice(6);
  return `${sameYear ? start.date.slice(0, 5) : start.date} a ${end.date}`;
}

/** A página do evento (`registration_page`), com o que a T12 mostra. */
export interface EventPage {
  id: string;
  title: string;
  description: string;
  imagePath: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  state: TargetState;
  isManager: boolean;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function readEventPage(value: unknown): EventPage {
  const data = isJsonObject(value) ? value : {};
  const blocked = isJsonObject(data.blocked) ? data.blocked : {};
  const viewer = isJsonObject(data.viewer) ? data.viewer : {};
  return {
    id: text(data.id),
    title: text(data.name),
    description: text(data.description),
    imagePath: text(data.image_path) || null,
    startsAt: text(data.starts_at),
    endsAt: text(data.ends_at) || null,
    location: text(data.location) || null,
    state: targetState(text(blocked.code)),
    isManager: viewer.role === "manager",
  };
}

/** O que o formulário precisa além da página: as datas em Brasília, o prefixo e as inscrições. */
export interface EventConfig extends EnrollmentConfig {
  receiptPrefix: string;
  hasStarted: boolean;
  /** "AAAA-MM-DDTHH:MM:SS", sem fuso. */
  startsAtLocal: string;
  endsAtLocal: string;
}

export function readEventConfig(value: unknown): EventConfig {
  const data = isJsonObject(value) ? value : {};
  return {
    ...readEnrollmentConfig(value),
    receiptPrefix: text(data.receipt_prefix),
    hasStarted: data.has_started === true,
    startsAtLocal: text(data.starts_at_local),
    endsAtLocal: text(data.ends_at_local),
  };
}
