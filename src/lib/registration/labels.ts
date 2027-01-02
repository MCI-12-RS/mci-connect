// O que as telas de inscrição escrevem sobre uma turma, um evento ou uma inscrição (T2P, T14, T16). Sem React.

import { weekdayInSentence } from "@/lib/cells/weekdays";
import { formatSpDateTime } from "@/lib/dates/sao-paulo";
import { shortDate } from "@/lib/enrollment/price";
import { targetState, type TargetState } from "@/lib/enrollment/target";
import { eventPeriod } from "@/lib/events/period";
import { formatCurrency, formatList } from "@/lib/format";
import { classMeeting, classPeriod } from "@/lib/schools/labels";
import { REGISTRATION_TEXTS as TEXTS } from "./texts";
import type { CellOption, Receipt, RegistrationKind, RegistrationPage, RegistrationSituation, SelfSituation, TargetDetails } from "./types";

const PAGE = TEXTS.page;

/** Quando acontece: o período da turma ou o início e o término do evento. */
export function targetPeriod(
  target: { start_date: string | null; end_date: string | null; starts_at: string | null; ends_at: string | null },
  kind: RegistrationKind,
): string {
  if (kind === "event") return eventPeriod(target.starts_at, target.ends_at, { detailed: true });
  return target.start_date && target.end_date ? classPeriod(target.start_date, target.end_date) : "";
}

/** O `h1`: a escola, na turma, ou o evento. */
export const pageTitle = (page: Pick<RegistrationPage, "kind" | "name" | "school_name">): string =>
  page.kind === "class" && page.school_name ? page.school_name : page.name;

/** "Universidade da Vida · 2027.1" ou o nome do evento. */
export const targetFullName = (target: { kind: RegistrationKind; name: string; school_name: string | null }): string =>
  target.kind === "class" && target.school_name ? `${target.school_name} · ${target.name}` : target.name;

/** "Quarta, 20:00 · Sala 3"; no evento, só o local. */
export function whereAndWhen(details: TargetDetails): string {
  return [classMeeting(details), details.location ?? ""].filter(Boolean).join(" · ");
}

/** "Homens e mulheres · 14+ anos" e "Só para membros da igreja". */
export function audienceLines(details: TargetDetails): string[] {
  const { min_age: min, max_age: max } = details;
  const gender = details.gender === "M" ? PAGE.men : details.gender === "F" ? PAGE.women : PAGE.bothGenders;
  const age = min !== null && max !== null ? PAGE.ageRange(min, max) : min !== null ? PAGE.minAge(min) : max !== null ? PAGE.maxAge(max) : PAGE.allAges;
  return [`${gender} · ${age}`, ...(details.accepts_guests ? [] : [PAGE.membersOnly])];
}

/** "7 vagas · inscrições até 10/05"; sem limite de vagas, só o prazo. */
export function seatsLine(details: TargetDetails, today: string): string {
  const line = [
    details.seats_left === null ? "" : PAGE.seats(details.seats_left),
    details.last_day ? PAGE.until(shortDate(details.last_day, today)) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** O estado que o selo mostra. */
export function pageState(page: Pick<RegistrationPage, "state" | "blocked">): TargetState {
  if (page.state === "cancelled") return "cancelled";
  if (page.blocked) return targetState(page.blocked.code);
  return page.state === "open" ? "open" : "closed";
}

const CLOSED_TEXTS: Record<TargetState, string | null> = {
  open: null,
  sold_out: PAGE.soldOut,
  closed: PAGE.closed,
  cancelled: PAGE.cancelled,
};

/** Por que ninguém se inscreve agora, ou `null` com inscrições abertas. */
export const closedText = (page: Pick<RegistrationPage, "state" | "blocked">): string | null => CLOSED_TEXTS[pageState(page)];

export const teachersLine = (details: TargetDetails): string | null =>
  details.teacher_names.length > 0 ? PAGE.teachers(details.teacher_names.join(", ")) : null;

export const prerequisitesLine = (details: TargetDetails): string | null =>
  details.prerequisite_names.length > 0 ? PAGE.prerequisites(formatList(details.prerequisite_names)) : null;

/** "Carlos Lima · quarta · Centro" (INS-12): líder, dia e bairro, e nada mais. */
export const cellOptionLabel = (cell: CellOption): string =>
  [cell.leader_name, cell.meeting_day ? weekdayInSentence(cell.meeting_day) : "", cell.neighborhood ?? ""].filter(Boolean).join(" · ");

/** A inscrição que ocupa a vaga: a expirada e a cancelada deixam inscrever de novo. */
export const isActiveRegistration = (registration: RegistrationSituation | null): registration is RegistrationSituation =>
  registration?.status === "pending_payment" || registration?.status === "confirmed";

/** O que aparece no lugar de "Inscrever-me", com login (T2P). */
export type SelfAction = "register" | "situation" | "class" | "blocked";

export function selfAction(self: SelfSituation, kind: RegistrationKind, canEditOwnData: boolean): SelfAction {
  if (isActiveRegistration(self.registration)) return "situation";
  if (kind === "class" && self.enrollment_id) return "class";
  return selfProblem(self, canEditOwnData) ? "blocked" : "register";
}

/** O que impede a própria inscrição. Cadastro incompleto não impede quem pode completá-lo no passo seguinte. */
export function selfProblem(self: SelfSituation, canEditOwnData: boolean): string | null {
  if (!self.blocked || (self.blocked.code === "person_incomplete" && canEditOwnData)) return null;
  return self.blocked.message;
}

/** "Pague até 10/04/2027 às 18:30". */
export function payUntilText(expiresAt: string | null): string | null {
  const when = formatSpDateTime(expiresAt);
  return when ? TEXTS.situation.payUntil(`${when.date} às ${when.time}`) : null;
}

export function madeByText(madeBy: RegistrationSituation["made_by"]): string | null {
  if (madeBy === "organization") return TEXTS.situation.madeByOrganization;
  return madeBy === "other" ? TEXTS.situation.madeByOther : null;
}

/** As linhas do comprovante, iguais na tela e no PDF (PAD-EE-E). */
export function receiptLines(receipt: Receipt, personName: string = receipt.person_name): { label: string; value: string }[] {
  const R = TEXTS.receipt;
  const issued = formatSpDateTime(receipt.issued_at);
  const period = targetPeriod(receipt, receipt.kind);
  const target =
    receipt.kind === "class"
      ? [{ label: R.class, value: receipt.name }, { label: R.school, value: receipt.school_name ?? "" }]
      : [{ label: R.event, value: receipt.name }];
  return [
    ...target,
    { label: R.when, value: [period, receipt.location ?? ""].filter(Boolean).join(" · ") },
    { label: R.person, value: personName },
    { label: R.amount, value: formatCurrency(receipt.amount) },
    { label: R.method, value: R.methods[receipt.method] },
    { label: R.issuedAt, value: issued ? `${issued.date} às ${issued.time}` : "" },
  ].filter((line) => line.value !== "");
}
