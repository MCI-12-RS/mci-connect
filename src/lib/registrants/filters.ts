// Os filtros da aba Inscritos na URL (T17; P50): `registration`, `step` e `cell`, ao lado de `q`, `page` e
// `size`. Os nomes não repetem os das outras abas da turma (`status`, `lesson`, `view`). Sem React.

import type { FilterChip } from "@/lib/filters/chips";
import { isUuid, oneOf, readListParam, setParam, writeList } from "@/lib/filters/url";
import { REGISTRATION_STATUSES } from "@/lib/registration/paths";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { EnrollmentStep, RegistrationKind, RegistrationStatus } from "@/lib/registration/types";
import { REGISTRANTS_TEXTS } from "./texts";

const TEXTS = REGISTRANTS_TEXTS.filters;

/** A aba Inscritos na URL (`tab`), na turma e no evento. */
export const REGISTRATIONS_TAB = "registrations";

export interface RegistrantFilters {
  statuses: readonly RegistrationStatus[];
  /** Só na turma. */
  steps: readonly EnrollmentStep[];
  /** A célula informada na inscrição; só o gestor filtra por ela. */
  cellId: string | null;
}

export const NO_REGISTRANT_FILTERS: RegistrantFilters = { statuses: [], steps: [], cellId: null };

const STEPS: readonly EnrollmentStep[] = ["awaiting_approval", "pending", "enrolled"];
const isStatus = oneOf<RegistrationStatus>(REGISTRATION_STATUSES);
const isStep = oneOf<EnrollmentStep>(STEPS);

export const ENROLLMENT_STEP_OPTIONS = STEPS.map((value) => ({ value, label: REGISTRATION_TEXTS.badges[value] }));

const PARAMS = { statuses: "registration", steps: "step", cell: "cell" } as const;

/** Os filtros da URL; os inválidos e os que não valem para quem olha não são aplicados. */
export function readRegistrantFilters(
  params: URLSearchParams,
  { kind, isManager }: { kind: RegistrationKind; isManager: boolean },
): RegistrantFilters {
  const cell = params.get(PARAMS.cell) ?? "";
  return {
    statuses: readListParam(params, PARAMS.statuses, isStatus, REGISTRATION_STATUSES),
    steps: kind === "class" ? readListParam(params, PARAMS.steps, isStep, STEPS) : [],
    cellId: isManager && isUuid(cell) ? cell : null,
  };
}

/** Grava os filtros e volta para a página 1. */
export function writeRegistrantFilters(params: URLSearchParams, { statuses, steps, cellId }: RegistrantFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  setParam(next, PARAMS.statuses, writeList(statuses));
  setParam(next, PARAMS.steps, writeList(steps));
  setParam(next, PARAMS.cell, cellId);
  next.delete("page");
  return next;
}

/** Ao sair da aba, o que é dela sai da URL. */
export function clearRegistrantParams(params: URLSearchParams): URLSearchParams {
  const next = writeRegistrantFilters(params, NO_REGISTRANT_FILTERS);
  next.delete("q");
  next.delete("size");
  return next;
}

/** A aba Inscritos com estes filtros, sem o que a busca anterior deixou. */
export function openRegistrations(params: URLSearchParams, filters: RegistrantFilters = NO_REGISTRANT_FILTERS): URLSearchParams {
  const next = writeRegistrantFilters(clearRegistrantParams(params), filters);
  next.set("tab", REGISTRATIONS_TAB);
  return next;
}

/** Quantos filtros estão em uso (P50: filtros, e não valores). */
export const countRegistrantFilters = ({ statuses, steps, cellId }: RegistrantFilters): number =>
  [statuses.length > 0, steps.length > 0, cellId !== null].filter(Boolean).length;

/** Um chip por valor; a chave diz o que tirar. */
export function registrantFilterChips(filters: RegistrantFilters, cellLabel: string | null): FilterChip<string>[] {
  const { badges } = REGISTRATION_TEXTS;
  return [
    ...filters.statuses.map((value) => ({ key: value, text: TEXTS.statusChip(badges[value]) })),
    ...filters.steps.map((value) => ({ key: value, text: TEXTS.stepChip(badges[value]) })),
    ...(filters.cellId ? [{ key: PARAMS.cell, text: TEXTS.cellChip(cellLabel ?? TEXTS.unknownCell) }] : []),
  ];
}

export const withoutRegistrantChip = (filters: RegistrantFilters, key: string): RegistrantFilters => ({
  statuses: filters.statuses.filter((value) => value !== key),
  steps: filters.steps.filter((value) => value !== key),
  cellId: key === PARAMS.cell ? null : filters.cellId,
});

interface PendingCounts {
  registrations_pending_payment_count: number | null;
  registrations_awaiting_approval_count: number | null;
  registrations_pending_enrollment_count: number | null;
}

/**
 * As inscrições que impedem encerrar a turma. Os filtros se somam, então com pagamento e matrícula
 * pendentes ao mesmo tempo não há um só que mostre as duas: a aba abre sem filtro.
 */
export function pendingRegistrationFilters(counts: PendingCounts): RegistrantFilters {
  const payment = (counts.registrations_pending_payment_count ?? 0) > 0;
  const enrollment = (counts.registrations_awaiting_approval_count ?? 0) + (counts.registrations_pending_enrollment_count ?? 0) > 0;
  if (payment === enrollment) return NO_REGISTRANT_FILTERS;
  return payment
    ? { ...NO_REGISTRANT_FILTERS, statuses: ["pending_payment"] }
    : { ...NO_REGISTRANT_FILTERS, steps: ["awaiting_approval", "pending"] };
}

/** As que ainda valem: são elas que impedem excluir a turma (ESC-31). */
export const ACTIVE_FILTERS: RegistrantFilters = { ...NO_REGISTRANT_FILTERS, statuses: ["pending_payment", "confirmed"] };

/** No evento cancelado, as que continuam confirmadas são as pagas que esperam a devolução (EVT-06). */
export const REFUND_DUE_FILTERS: RegistrantFilters = { ...NO_REGISTRANT_FILTERS, statuses: ["confirmed"] };
