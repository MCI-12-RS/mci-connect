// A Chamada (T9; ESC-14 a ESC-18): a aula padrão, as marcações ainda não salvas, os contadores e o que
// vai na gravação. Sem React.

import type { AttendanceStatus, ClassLessonRow, EnrollmentRow, LessonAttendanceRow } from "./fields";
import type { ShownLessonState } from "./labels";

export const JUSTIFICATION_MAX = 500;
export const ATTENDANCE_OPTIONS: readonly AttendanceStatus[] = ["present", "absent", "makeup"];

/**
 * A presença de um aluno na tela. Sem `status`, não lançada. A justificativa fica guardada quando a
 * pessoa troca "Ausente" por outra opção, mas só vale (e só é enviada) com "Ausente".
 */
export interface AttendanceMark {
  status: AttendanceStatus | null;
  justification: string;
}

/** As presenças gravadas ou as marcações não salvas, pelo id da matrícula. */
export type AttendanceMarks = Readonly<Record<string, AttendanceMark>>;

const NOT_RECORDED: AttendanceMark = { status: null, justification: "" };

export function savedMarks(rows: readonly LessonAttendanceRow[]): AttendanceMarks {
  return Object.fromEntries(
    rows.flatMap((row): [string, AttendanceMark][] =>
      row.enrollment_id ? [[row.enrollment_id, { status: row.status, justification: row.justification ?? "" }]] : [],
    ),
  );
}

/** O que a tela mostra para o aluno: a marcação não salva ou, sem ela, a gravada. */
export function shownMark(draft: AttendanceMarks, saved: AttendanceMarks, enrollmentId: string): AttendanceMark {
  return draft[enrollmentId] ?? saved[enrollmentId] ?? NOT_RECORDED;
}

/** O estado que a marcação representa nos badges e na grade. */
export function markState(mark: AttendanceMark): ShownLessonState {
  if (!mark.status) return "not_recorded";
  return mark.status === "absent" && mark.justification.trim() ? "absent_justified" : mark.status;
}

/** Duas marcações gravariam o mesmo. */
function sameMark(a: AttendanceMark, b: AttendanceMark): boolean {
  return a.status === b.status && (a.status !== "absent" || a.justification.trim() === b.justification.trim());
}

/**
 * O toque numa opção: marca, troca ou, na opção já marcada, desfaz. Uma presença gravada muda entre as
 * três, mas nunca volta a "Não lançada" (ESC-14).
 */
export function toggleMark(draft: AttendanceMarks, saved: AttendanceMarks, enrollmentId: string, option: AttendanceStatus): AttendanceMarks {
  const current = shownMark(draft, saved, enrollmentId);
  if (current.status !== option) return { ...draft, [enrollmentId]: { ...current, status: option } };
  if (saved[enrollmentId]?.status) return draft;
  return { ...draft, [enrollmentId]: { ...current, status: null } };
}

export function writeJustification(draft: AttendanceMarks, saved: AttendanceMarks, enrollmentId: string, justification: string): AttendanceMarks {
  return { ...draft, [enrollmentId]: { ...shownMark(draft, saved, enrollmentId), justification } };
}

/** O aluno cuja presença a pessoa lança: nunca a própria (ESC-15). */
const isMarkable = (student: EnrollmentRow): student is EnrollmentRow & { id: string } => !!student.id && student.is_self !== true;

/** "Marcar todos como presentes": só quem está sem marcação, gravada ou não, e nunca a própria linha. */
export function markAllPresent(draft: AttendanceMarks, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceMarks {
  const next: Record<string, AttendanceMark> = { ...draft };
  for (const student of students.filter(isMarkable)) {
    const current = shownMark(draft, saved, student.id);
    if (!current.status) next[student.id] = { ...current, status: "present" };
  }
  return next;
}

export type AttendanceCounts = Record<AttendanceStatus | "not_recorded", number>;

export function countMarks(draft: AttendanceMarks, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceCounts {
  const counts: AttendanceCounts = { present: 0, absent: 0, makeup: 0, not_recorded: 0 };
  for (const student of students) counts[shownMark(draft, saved, student.id ?? "").status ?? "not_recorded"] += 1;
  return counts;
}

/** Uma linha da `save_attendance`. */
export type AttendanceEntry = { enrollment_id: string; status: AttendanceStatus; justification: string | null };

/** Só os alunos que mudaram e continuam na turma (UX-EE-30). */
export function changedEntries(draft: AttendanceMarks, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceEntry[] {
  return students.filter(isMarkable).flatMap(({ id }): AttendanceEntry[] => {
    const mark = draft[id];
    if (!mark?.status || sameMark(mark, saved[id] ?? NOT_RECORDED)) return [];
    return [{ enrollment_id: id, status: mark.status, justification: mark.status === "absent" ? mark.justification.trim() || null : null }];
  });
}

/** O que falta gravar destas linhas: depois de um envio sem resposta, o servidor pode já ter parte delas. */
export function missingEntries(rows: readonly LessonAttendanceRow[], entries: readonly AttendanceEntry[]): AttendanceEntry[] {
  const saved = savedMarks(rows);
  return entries.filter(({ enrollment_id, status, justification }) => {
    const mark = saved[enrollment_id];
    return !mark || !sameMark(mark, { status, justification: justification ?? "" });
  });
}

/** As presenças gravadas depois de enviar estas linhas. */
export function applyEntries(rows: readonly LessonAttendanceRow[], entries: readonly AttendanceEntry[]): LessonAttendanceRow[] {
  const sent = new Set(entries.map((entry) => entry.enrollment_id));
  return [...rows.filter((row) => !row.enrollment_id || !sent.has(row.enrollment_id)), ...entries];
}

/** A última aula com a chamada liberada, na ordem, que atende à condição. */
function findLast(lessons: readonly ClassLessonRow[], test: (lesson: ClassLessonRow) => boolean): ClassLessonRow | undefined {
  return [...lessons].reverse().find(test);
}

/**
 * A aula que a Chamada abre: a de hoje; senão, a primeira liberada com aluno sem presença; senão, a
 * última liberada; sem nenhuma liberada, a primeira. "Hoje" e a liberação são do servidor.
 */
export function defaultLesson(lessons: readonly ClassLessonRow[], today: string | null, students: number): ClassLessonRow | null {
  const open = (lesson: ClassLessonRow) => lesson.attendance_open === true;
  return (
    lessons.find((lesson) => open(lesson) && !!today && lesson.lesson_date === today) ??
    lessons.find((lesson) => open(lesson) && (lesson.recorded_count ?? 0) < students) ??
    findLast(lessons, open) ??
    lessons[0] ??
    null
  );
}
