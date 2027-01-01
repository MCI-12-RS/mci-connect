// A aba Alunos (T8): filtro, busca, seleção em lote e a consequência de mudar a situação. Sem React.

import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { normalizeSearch } from "@/lib/search";
import type { EnrollmentRow, EnrollmentStatus } from "./fields";
import type { StudentFilter } from "./filters";
import { SCHOOLS_TEXTS as TEXTS } from "./texts";

/** Acima disto, aparece a busca local. */
export const STUDENT_SEARCH_THRESHOLD = 15;
/** Quantos alunos a tela desenha por vez. */
export const STUDENT_BLOCK_SIZE = 50;
export const REASON_MAX = 500;
/** Quantos nomes a confirmação do lote lista. */
export const BULK_NAMES_SHOWN = 10;

export type StudentCounts = Record<StudentFilter, number>;

export function countStudents(students: readonly EnrollmentRow[]): StudentCounts {
  const counts: StudentCounts = { all: students.length, in_progress: 0, approved: 0, failed: 0 };
  for (const student of students) if (student.status) counts[student.status] += 1;
  return counts;
}

/** Os alunos do filtro e da busca (todas as palavras, sem acento), na ordem em que vieram. */
export function filterStudents(students: readonly EnrollmentRow[], filter: StudentFilter, search: string): EnrollmentRow[] {
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean);
  return students.filter((student) => {
    if (filter !== "all" && student.status !== filter) return false;
    const name = normalizeSearch(student.member_name ?? "");
    return words.every((word) => name.includes(word));
  });
}

/** A própria linha nunca entra na seleção (ESC-20). */
export const isSelectable = (student: EnrollmentRow): boolean => student.is_self !== true;

/** Os ids em andamento que podem ser escolhidos. */
export function inProgressIds(students: readonly EnrollmentRow[]): string[] {
  return students.flatMap((student) =>
    student.status === "in_progress" && isSelectable(student) && student.id ? [student.id] : [],
  );
}

/** Todos com situação definida, com pelo menos um aluno: a turma já pode ser encerrada. */
export function allStatusesDefined(students: readonly EnrollmentRow[]): boolean {
  return students.length > 0 && students.every((student) => student.status !== "in_progress");
}

export type CertificationEffect = "grant" | "keep" | "lose" | "move" | null;

/** O que a mudança de situação faz com a certificação (T8). Sem mudança, nada. */
export function certificationEffect(student: EnrollmentRow, next: EnrollmentStatus): CertificationEffect {
  if (student.status === next) return null;
  if (next === "approved") return student.member_certified_on ? "keep" : "grant";
  if (student.status !== "approved" || !student.is_certification_source) return null;
  return student.fallback_class_name ? "move" : "lose";
}

/** O aviso antes de salvar. Sem o "hoje" do servidor, o aviso de concessão espera. */
export function consequenceText(student: EnrollmentRow, next: EnrollmentStatus, today: string | null): string | null {
  const name = student.member_name ?? "";
  const school = student.school_name ?? "";
  switch (certificationEffect(student, next)) {
    case "grant":
      return today ? TEXTS.setStatus.willCertify(name, school, formatIsoDateBr(today)) : null;
    case "keep":
      return TEXTS.setStatus.alreadyCertified(name, school, formatIsoDateBr(student.member_certified_on ?? ""));
    case "lose":
      return TEXTS.setStatus.losesCertification(name, school);
    case "move":
      return TEXTS.setStatus.movesCertification(
        school,
        student.fallback_class_name ?? "",
        formatIsoDateBr(student.fallback_approved_on ?? ""),
      );
    default:
      return null;
  }
}

/** Os avisos do lote: quantos ganham e quantos perdem a certificação. */
export function bulkConsequences(students: readonly EnrollmentRow[], next: EnrollmentStatus, today: string | null): string[] {
  const effects = students.map((student) => certificationEffect(student, next));
  const school = students[0]?.school_name ?? "";
  const granted = effects.filter((effect) => effect === "grant").length;
  const lost = effects.filter((effect) => effect === "lose").length;
  const lines: string[] = [];
  if (granted > 0 && today) lines.push(TEXTS.bulkStatus.newCertifications(granted, school, formatIsoDateBr(today)));
  if (lost > 0) lines.push(TEXTS.bulkStatus.lostCertifications(lost, school));
  return lines;
}
