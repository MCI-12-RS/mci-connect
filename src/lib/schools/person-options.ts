// Quem pode ser escolhido como professor ou aluno (P5), pela `person_options`. Sem React.

import type { Database } from "@/integrations/supabase/types";
import type { SelectOption } from "@/lib/selectors";
import { SCHOOLS_TEXTS as TEXTS } from "./texts";

/** A linha da RPC. O gerador de tipos não marca as turmas citadas, que vêm nulas. */
export type PersonOptionRow = Database["public"]["Functions"]["person_options"]["Returns"][number];

/** Por que a pessoa não pode ser matriculada; `null` se pode. */
export function enrollBlockReason(person: PersonOptionRow): string | null {
  if (person.already_in_class) return TEXTS.enroll.alreadyInClass;
  if (person.teacher_of_class) return TEXTS.enroll.teacherOfClass;
  if (person.registration_status === "pending_payment") return TEXTS.enroll.pendingPayment;
  if (person.in_progress_class_name) return TEXTS.enroll.inProgress(person.in_progress_class_name);
  if (person.registered_elsewhere) return TEXTS.enroll.registeredElsewhere;
  if (person.missing_prerequisites?.length) return TEXTS.enroll.missing(person.missing_prerequisites);
  return null;
}

/** O que ajuda a decidir, sem impedir: a última reprovação nesta escola. */
export function enrollNote(person: PersonOptionRow): string | null {
  return person.last_failed_class_name ? TEXTS.enroll.lastFailed(person.last_failed_class_name) : null;
}

/** A opção do seletor de professores: o aluno da turma aparece desabilitado. */
export function toTeacherOption(person: PersonOptionRow): SelectOption {
  const option: SelectOption = { value: person.member_id, label: person.name };
  return person.already_in_class ? { ...option, disabledReason: TEXTS.classForm.studentOfClass } : option;
}
