// O que cada tela de Escolas e Turmas escreve sobre uma linha (ESC.02, T1 a T10). Sem React.

import { formatMeetingTime } from "@/lib/cells/labels";
import { formatIsoDateBr, parseIsoDate } from "@/lib/dates/sao-paulo";
import { lessonsCountText, SCHOOLS_TEXTS as TEXTS } from "./texts";
import type { ClassLessonRow, LessonState } from "./fields";

/** O gênero de quem a tela conhece ("M" ou "F"); `unknown` fora do escopo: a forma com "(a)". */
export type InflectedGender = "M" | "F" | "unknown";

export function inflectedGender(gender: string | null | undefined): InflectedGender {
  return gender === "M" || gender === "F" ? gender : "unknown";
}

/** "4 aulas · Exige: Pré-Encontro" (T1). */
export function schoolSummary(school: { lessons_count: number | null; prerequisite_names: string[] | null }): string {
  const parts = [lessonsCountText(school.lessons_count ?? 0)];
  if (school.prerequisite_names?.length) parts.push(TEXTS.schools.requires(school.prerequisite_names));
  return parts.join(" · ");
}

/** "01/02 a 30/04/2027"; com anos diferentes, os dois por extenso; um dia só, só ele. */
export function classPeriod(start: string | null, end: string | null): string {
  if (!start || !end) return TEXTS.notInformed;
  const from = parseIsoDate(start);
  const to = parseIsoDate(end);
  if (!from || !to) return TEXTS.notInformed;
  if (start === end) return formatIsoDateBr(start);
  const first = formatIsoDateBr(start);
  return `${from.year === to.year ? first.slice(0, 5) : first} a ${formatIsoDateBr(end)}`;
}

/** "Quarta, 20:00", só um dos dois ou vazio. */
export function classMeeting(schoolClass: { meeting_day: string | null; meeting_time: string | null }): string {
  return [schoolClass.meeting_day ?? "", formatMeetingTime(schoolClass.meeting_time)].filter(Boolean).join(", ");
}

/** A frequência como texto: "70%"; sem dado, "—". */
export function formatRate(rate: number | null | undefined): string {
  return rate === null || rate === undefined ? "—" : `${rate}%`;
}

/** "7 presenças · 2 faltas · 1 não lançada · 70%" (T8). Sem "não lançada" quando não há nenhuma. */
export function attendanceSummary(row: {
  present_count: number | null;
  absent_count: number | null;
  not_recorded_count: number | null;
  attendance_rate: number | null;
}): string {
  const notRecorded = row.not_recorded_count ?? 0;
  return [
    TEXTS.students.presentCount(row.present_count ?? 0),
    TEXTS.students.absentCount(row.absent_count ?? 0),
    ...(notRecorded > 0 ? [TEXTS.students.notRecordedCount(notRecorded)] : []),
    formatRate(row.attendance_rate),
  ].join(" · ");
}

/** O estado de uma aula na aba Turma (T7). */
export type LessonProgress = "recorded" | "not_recorded" | "not_happened" | "no_date";

/**
 * O estado da aula: lançada (com qualquer registro), ainda não aconteceu (a chamada não liberou, pelo
 * servidor), sem data e não lançada.
 */
export function lessonProgress(lesson: Pick<ClassLessonRow, "has_attendance" | "attendance_open" | "lesson_date">): LessonProgress {
  if (lesson.has_attendance) return "recorded";
  if (!lesson.lesson_date) return "no_date";
  return lesson.attendance_open ? "not_recorded" : "not_happened";
}

export function lessonProgressText(lesson: ClassLessonRow, students: number): string {
  switch (lessonProgress(lesson)) {
    case "recorded":
      return TEXTS.class.recorded(lesson.recorded_count ?? 0, students);
    case "no_date":
      return TEXTS.class.noDate;
    case "not_happened":
      return TEXTS.class.notHappened;
    default:
      return TEXTS.class.notRecorded;
  }
}

/** O estado da aula na Chamada (T9): a sem data já liberada conta como não lançada. */
export function attendanceLessonText(lesson: ClassLessonRow, students: number): string {
  if (lesson.has_attendance) return TEXTS.class.recorded(lesson.recorded_count ?? 0, students);
  if (lesson.attendance_open === false) return TEXTS.attendance.notHappenedUntil(formatIsoDateBr(lesson.opens_on ?? ""));
  return TEXTS.class.notRecorded;
}

/** A presença de um aluno numa aula; sem registro, "não lançada". */
export type ShownLessonState = LessonState | "not_recorded";

/** O estado do aluno em cada aula, na ordem das aulas (T8 e T10). */
export function lessonStates(lessonCount: number, states: readonly (LessonState | null)[] | null): ShownLessonState[] {
  return Array.from({ length: lessonCount }, (_, index) => states?.[index] ?? "not_recorded");
}

export const lessonTitle = (lesson: ClassLessonRow): string => lesson.title || TEXTS.class.lessonLabel(lesson.position ?? 1);

export const lessonDate = (lesson: ClassLessonRow): string =>
  lesson.lesson_date ? formatIsoDateBr(lesson.lesson_date) : TEXTS.class.noDate;
