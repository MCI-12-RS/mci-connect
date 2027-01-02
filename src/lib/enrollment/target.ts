// O estado das inscrições de uma turma ou de um evento: o selo, as contagens e o cancelamento em lote
// (INS-03, INS-15). Sem React.

import { isJsonObject } from "@/lib/errors";
import type { CurrentPrice } from "@/lib/registrations/price-rule";

/** O selo do cartão e da página (PAD-EE-B, T2, T11). */
export type TargetState = "open" | "sold_out" | "closed" | "cancelled";

/** O estado a partir do que impede a inscrição (`blocked_code`); nulo: aberta. */
export function targetState(blockedCode: string | null | undefined): TargetState {
  if (!blockedCode) return "open";
  if (blockedCode === "event_cancelled") return "cancelled";
  return blockedCode === "sold_out" ? "sold_out" : "closed";
}

const countOf = (value: unknown): number => (typeof value === "number" ? value : 0);
const numberOrNull = (value: unknown): number | null => (typeof value === "number" ? value : null);
const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** O valor de hoje e o próximo, como as leituras de inscrição o trazem; `null` sem valor em vigor. */
export function readPrice(value: unknown): CurrentPrice | null {
  if (!isJsonObject(value)) return null;
  const amount = numberOrNull(value.amount);
  if (amount === null) return null;
  return { amount, until: textOrNull(value.until), next_amount: numberOrNull(value.next_amount), next_from: textOrNull(value.next_from) };
}

/** As contagens da `registration_target_summary`, para quem cuida da turma ou do evento. */
export interface TargetSummary {
  state: TargetState;
  capacity: number | null;
  occupied: number;
  lastDay: string | null;
  /** O valor de hoje; nulo para o professor, sem configuração ou com a lista vencida. */
  price: CurrentPrice | null;
  /** Há valor maior que zero hoje: é só isto que o professor sabe (ESC-16). */
  isPaid: boolean;
  acceptsGuests: boolean;
  /** Por que ninguém se inscreve agora; nulo com inscrições abertas. */
  blocked: string | null;
  pendingPayment: number;
  confirmed: number;
  awaitingApproval: number;
  pendingEnrollment: number;
  /** O que o cancelamento em lote faz (INS-15). */
  toCancel: number;
  refundDue: number;
  studentsToRemove: number;
  approvedStudents: number;
}

export function readTargetSummary(value: unknown): TargetSummary {
  const data = isJsonObject(value) ? value : {};
  const blocked = isJsonObject(data.blocked) ? data.blocked : {};
  return {
    state: targetState(textOrNull(blocked.code)),
    capacity: numberOrNull(data.capacity),
    occupied: countOf(data.occupied),
    lastDay: textOrNull(data.last_day),
    price: readPrice(data.price),
    isPaid: data.is_paid === true,
    acceptsGuests: data.accepts_guests === true,
    blocked: textOrNull(blocked.message),
    pendingPayment: countOf(data.pending_payment),
    confirmed: countOf(data.confirmed),
    awaitingApproval: countOf(data.awaiting_approval),
    pendingEnrollment: countOf(data.pending_enrollment),
    toCancel: countOf(data.to_cancel),
    refundDue: countOf(data.refund_due),
    studentsToRemove: countOf(data.students_to_remove),
    approvedStudents: countOf(data.approved_students),
  };
}

/** O que os cancelamentos em lote devolvem (INS-15, ESC-31). */
export interface BulkCancelResult {
  cancelled: number;
  /** Pagas: continuam confirmadas até a devolução. */
  paidKept: number;
}

export function readBulkCancel(value: unknown): BulkCancelResult {
  const data = isJsonObject(value) ? value : {};
  return { cancelled: countOf(data.cancelled), paidKept: countOf(data.paid_kept) };
}
