// As leituras de Eventos (T11 e T12): o que a lista e a página mostram. Sem React.

import type { Database } from "@/integrations/supabase/types";
import { readEnrollmentConfig, type EnrollmentConfig } from "@/lib/enrollment/config";
import { targetState, type TargetState } from "@/lib/enrollment/target";
import { isJsonObject } from "@/lib/errors";
import { pageState } from "@/lib/registration/labels";
import type { RegistrationPage } from "@/lib/registration/types";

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

/** O evento, como as ações do gestor o usam (editar, duplicar, cancelar e excluir). */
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

export function toEventPage(page: RegistrationPage): EventPage {
  const { details } = page;
  return {
    id: page.id,
    title: page.name,
    description: details?.description ?? "",
    imagePath: details?.image_path ?? null,
    startsAt: details?.starts_at ?? "",
    endsAt: details?.ends_at ?? null,
    location: details?.location ?? null,
    state: pageState(page),
    isManager: page.viewer_role === "manager",
  };
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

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
