// As "Escolas do membro" (T13; ESC-24 a ESC-27 e ESC-30): o que cada pessoa vê e faz, e o formulário de
// conceder uma certificação. Sem React.

import { IN_CONSOLIDATION_LABEL } from "@/lib/consolidation/texts";
import { formatIsoDateBr, isCompleteIsoDate } from "@/lib/dates/sao-paulo";
import type { SelectOption } from "@/lib/selectors";
import type { CertificationRow, MemberClassRow } from "./fields";
import type { PersonOptionRow } from "./person-options";
import { SCHOOLS_TEXTS } from "./texts";

const TEXTS = SCHOOLS_TEXTS.grantCertification;

/** Quem abre o painel: o gestor de escolas e, no próprio cadastro, a própria pessoa. */
export interface MemberSchoolsViewer {
  isManager: boolean;
  isSelf: boolean;
}

/** O gestor concede e revoga, menos no próprio cadastro (ESC-27). */
export const canChangeCertifications = ({ isManager, isSelf }: MemberSchoolsViewer): boolean => isManager && !isSelf;

/** Só a concedida manualmente é revogada; a da turma muda pela situação do aluno. */
export const canRevoke = (viewer: MemberSchoolsViewer, certification: CertificationRow): boolean =>
  canChangeCertifications(viewer) && certification.source === "manual";

export type MemberClassesSection = { kind: "own" | "in_progress"; rows: MemberClassRow[] };

/**
 * A seção das turmas: no próprio cadastro, todas ("Minhas turmas"); no de outra pessoa, as em
 * andamento, sempre para o gestor e, para os demais, só quando há alguma que a pessoa vê.
 */
export function memberClassesSection({ isManager, isSelf }: MemberSchoolsViewer, rows: readonly MemberClassRow[]): MemberClassesSection | null {
  if (isSelf) return { kind: "own", rows: [...rows] };
  const inProgress = rows.filter((row) => row.status === "in_progress");
  return isManager || inProgress.length > 0 ? { kind: "in_progress", rows: inProgress } : null;
}

/** A consequência de revogar: a certificação sai ou passa a vir da turma em que a pessoa foi aprovada. */
export function revokeConsequence(certification: CertificationRow): string {
  const { revoke_fallback_class_name: className, revoke_fallback_approved_on: approvedOn } = certification;
  return className
    ? SCHOOLS_TEXTS.revokeCertification.fallback(className, formatIsoDateBr(approvedOn ?? ""))
    : SCHOOLS_TEXTS.revokeCertification.line;
}

// --- Conceder ---

export const CERTIFICATION_MIN_DATE = "1900-01-01";
export const CERTIFICATION_NOTES_MAX = 1000;

export interface NamedRef {
  id: string;
  name: string;
}

export interface GrantForm {
  person: NamedRef | null;
  school: NamedRef | null;
  completedOn: string;
  notes: string;
}

/** Os campos, com os nomes da `grant_certification`, na ordem da tela. */
export const GRANT_FIELDS = ["member_id", "school_id", "completed_on", "notes"] as const;
export type GrantField = (typeof GRANT_FIELDS)[number];

/** Todos os erros de uma vez (P22). Sem o "hoje" do servidor, a data futura fica para ele. */
export function validateGrant(form: GrantForm, today: string | null): Partial<Record<GrantField, string>> {
  const errors: Partial<Record<GrantField, string>> = {};
  if (!form.person) errors.member_id = TEXTS.errors.person;
  if (!form.school) errors.school_id = TEXTS.errors.school;
  if (!isCompleteIsoDate(form.completedOn)) errors.completed_on = TEXTS.errors.completedOn;
  else if (form.completedOn < CERTIFICATION_MIN_DATE) errors.completed_on = TEXTS.errors.tooOld;
  else if (today && form.completedOn > today) errors.completed_on = TEXTS.errors.future;
  if (form.notes.trim().length > CERTIFICATION_NOTES_MAX) errors.notes = TEXTS.errors.notesTooLong;
  return errors;
}

export interface GrantRequest {
  memberId: string;
  schoolId: string;
  completedOn: string;
  notes: string | null;
}

export const toGrantRequest = (form: GrantForm): GrantRequest => ({
  memberId: form.person?.id ?? "",
  schoolId: form.school?.id ?? "",
  completedOn: form.completedOn,
  notes: form.notes.trim() || null,
});

/** A escola como opção: a já concluída aparece desabilitada, e a inativa, identificada. */
export function toGrantSchoolOption(
  school: { id: string | null; name: string | null; is_active: boolean | null },
  completed: ReadonlySet<string>,
): SelectOption {
  const id = school.id ?? "";
  const label = school.is_active === false ? `${school.name ?? ""} (${TEXTS.inactiveSchool})` : (school.name ?? "");
  return completed.has(id) ? { value: id, label, disabledReason: TEXTS.alreadyCertified } : { value: id, label };
}

/** A pessoa como opção: quem está Em Consolidação, identificado (GER-07), e quem já concluiu a escola, desabilitado. */
export function toGrantPersonOption(person: PersonOptionRow): SelectOption {
  const option: SelectOption = {
    value: person.member_id,
    label: person.name,
    ...(person.in_consolidation ? { description: IN_CONSOLIDATION_LABEL } : {}),
  };
  return person.already_certified ? { ...option, disabledReason: TEXTS.alreadyCertified } : option;
}
