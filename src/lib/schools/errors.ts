// A falha de uma gravação de Escolas, Turmas e Eventos (ESC.02, INS.03): a recusa da regra com o campo e os itens do
// lote, a falta de permissão, o registro que sumiu e a queda de conexão. Sem React.

import { gateCode, isJsonObject, isPermissionDenied, parseAppError, type GateCode } from "@/lib/errors";

/** Uma linha recusada de um lote (`batch_refused`). */
export interface RefusedItem {
  id: string;
  name: string;
  code: string;
  message: string;
}

export interface SchoolRefusal {
  code: string;
  message: string;
  field: string | null;
  /** A linha da lista de valores (T6); nula nas outras recusas. */
  index: number | null;
  items: RefusedItem[];
  /** As turmas e os eventos que impedem a ação (`classes`). */
  names: string[];
}

export type SchoolWriteFailure =
  | { kind: "gate"; code: GateCode }
  | { kind: "forbidden" }
  /** O registro não existe, foi excluído ou saiu do que a pessoa vê. */
  | { kind: "gone"; message: string }
  | { kind: "refused"; refusal: SchoolRefusal }
  /** Sem resposta ou falha técnica: nada certo sobre a gravação. */
  | { kind: "connection" };

export type SchoolWriteResult<T = void> = { kind: "done"; value: T } | SchoolWriteFailure;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function readItems(value: unknown): RefusedItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isJsonObject).map((item) => ({
    id: text(item.id),
    name: text(item.name),
    code: text(item.code),
    message: text(item.message),
  }));
}

/** Lê a recusa de uma regra; `null` para qualquer outro erro. */
export function parseSchoolRefusal(error: unknown): SchoolRefusal | null {
  const appError = parseAppError(error);
  if (!appError) return null;
  const { field, index, items, classes } = appError.detail;
  return {
    code: appError.code,
    message: appError.message,
    field: text(field) || null,
    index: typeof index === "number" ? index : null,
    items: readItems(items),
    names: Array.isArray(classes) ? classes.map(text).filter(Boolean) : [],
  };
}

/** A certificação revogada, a inscrição que sumiu e a pessoa que saiu de Em Consolidação (excluída ou já concluída). */
const GONE_CODES: ReadonlySet<string> = new Set([
  "certification_not_found",
  "event_not_found",
  "registration_not_found",
  "consolidation_person_not_found",
  "consolidation_already_concluded",
]);

/**
 * O registro aberto sumiu. A `school_not_found` só vale na gravação da própria escola: na turma ela
 * vem com o campo `school_id` e é um erro do formulário.
 */
function isGone(refusal: SchoolRefusal): boolean {
  if (GONE_CODES.has(refusal.code)) return true;
  if (refusal.code === "class_not_found" || refusal.code === "enrollment_not_found") return refusal.items.length === 0;
  return refusal.code === "school_not_found" && refusal.field !== "school_id";
}

export function classifySchoolError(error: unknown): SchoolWriteFailure {
  const gate = gateCode(error);
  if (gate) return { kind: "gate", code: gate };
  if (isPermissionDenied(error)) return { kind: "forbidden" };
  const refusal = parseSchoolRefusal(error);
  if (!refusal) return { kind: "connection" };
  return isGone(refusal) ? { kind: "gone", message: refusal.message } : { kind: "refused", refusal };
}

/** Alguém mudou a presença entre a leitura da aula e o envio da chamada: nada foi gravado. */
export const isAttendanceChanged = (failure: SchoolWriteFailure): boolean =>
  failure.kind === "refused" && failure.refusal.code === "attendance_changed";

/** A recusa por campo, só nos campos que o formulário conhece; senão, a mensagem vai para o topo. */
export function refusalField<Field extends string>(refusal: SchoolRefusal, fields: readonly Field[]): Field | null {
  return fields.find((field) => field === refusal.field) ?? null;
}
