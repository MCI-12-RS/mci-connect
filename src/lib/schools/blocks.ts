// Os bloqueios que a tela já conhece antes de chamar o servidor (T16). Sem React. Os códigos são os
// das RPCs: a recusa do servidor usa o mesmo diálogo.

import type { ClassDetailRow, SchoolDetailRow } from "./fields";
import { SCHOOLS_TEXTS } from "./texts";

export interface DeletionBlock {
  code: string;
  message: string;
}

/** Por que a escola não pode ser excluída: turmas, dependentes e certificações, nessa ordem (ESC-32). */
export function schoolDeletionBlock(school: SchoolDetailRow): DeletionBlock | null {
  const texts = SCHOOLS_TEXTS.deleteSchool;
  if ((school.open_classes_count ?? 0) + (school.closed_classes_count ?? 0) > 0) {
    return { code: "school_has_classes", message: texts.hasClasses };
  }
  if (school.required_by_names?.length) {
    return { code: "school_is_prerequisite", message: texts.isPrerequisite(school.required_by_names) };
  }
  if ((school.certifications_count ?? 0) > 0) {
    return { code: "school_has_certifications", message: texts.hasCertifications };
  }
  return null;
}

/** Por que a turma não pode ser excluída: encerrada ou com aprovados. */
export function classDeletionBlock(schoolClass: ClassDetailRow): DeletionBlock | null {
  const texts = SCHOOLS_TEXTS.deleteClass;
  if (schoolClass.is_closed) return { code: "class_closed", message: texts.closed };
  if ((schoolClass.approved_count ?? 0) > 0) return { code: "class_has_approved", message: texts.hasApproved };
  return null;
}
