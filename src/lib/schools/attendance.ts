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

/** As presenças gravadas, pelo id da matrícula. */
export type AttendanceMarks = Readonly<Record<string, AttendanceMark>>;

/** Uma marcação não salva. */
export interface DraftMark extends AttendanceMark {
  /** O que estava gravado quando a pessoa marcou: se o servidor tiver outra coisa no envio, alguém mudou antes. */
  replaced: AttendanceMark;
  /** Veio de "Marcar todos", que só vale para quem ainda não tem presença. */
  bulk?: boolean;
}

/** As marcações não salvas, pelo id da matrícula. */
export type AttendanceDraft = Readonly<Record<string, DraftMark>>;

const NOT_RECORDED: AttendanceMark = { status: null, justification: "" };

export function savedMarks(rows: readonly LessonAttendanceRow[]): AttendanceMarks {
  return Object.fromEntries(
    rows.flatMap((row): [string, AttendanceMark][] =>
      row.enrollment_id ? [[row.enrollment_id, { status: row.status, justification: row.justification ?? "" }]] : [],
    ),
  );
}

/**
 * O que a tela mostra para o aluno: a marcação não salva ou, sem ela, a gravada. A marcação desfeita não
 * esconde a gravada, que não volta a "Não lançada" (ESC-14).
 */
export function shownMark(draft: AttendanceDraft, saved: AttendanceMarks, enrollmentId: string): AttendanceMark {
  const mark = draft[enrollmentId];
  const recorded = saved[enrollmentId];
  return (mark && !mark.status && recorded?.status ? recorded : mark) ?? recorded ?? NOT_RECORDED;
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

/** Põe a marcação no rascunho. O valor substituído é o gravado que a pessoa viu antes da primeira mudança. */
function withMark(draft: AttendanceDraft, saved: AttendanceMarks, id: string, mark: AttendanceMark, bulk = false): AttendanceDraft {
  const recorded = saved[id] ?? NOT_RECORDED;
  const current = draft[id];
  const replaced = current?.status && !sameMark(current, recorded) ? current.replaced : recorded;
  const { status, justification } = mark;
  return { ...draft, [id]: { status, justification, replaced, ...(bulk ? { bulk } : {}) } };
}

/**
 * O toque numa opção: marca, troca ou, na opção já marcada, desfaz. Uma presença gravada muda entre as
 * três, mas nunca volta a "Não lançada" (ESC-14).
 */
export function toggleMark(draft: AttendanceDraft, saved: AttendanceMarks, enrollmentId: string, option: AttendanceStatus): AttendanceDraft {
  const current = shownMark(draft, saved, enrollmentId);
  if (current.status !== option) return withMark(draft, saved, enrollmentId, { ...current, status: option });
  if (saved[enrollmentId]?.status) return draft;
  return withMark(draft, saved, enrollmentId, { ...current, status: null });
}

export function writeJustification(draft: AttendanceDraft, saved: AttendanceMarks, enrollmentId: string, justification: string): AttendanceDraft {
  return withMark(draft, saved, enrollmentId, { ...shownMark(draft, saved, enrollmentId), justification });
}

/** O aluno cuja presença a pessoa lança: nunca a própria (ESC-15). */
const isMarkable = (student: EnrollmentRow): student is EnrollmentRow & { id: string } => !!student.id && student.is_self !== true;

/** "Marcar todos como presentes": só quem está sem marcação, gravada ou não, e nunca a própria linha. */
export function markAllPresent(draft: AttendanceDraft, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceDraft {
  return students.filter(isMarkable).reduce((next, { id }) => {
    const current = shownMark(draft, saved, id);
    return current.status ? next : withMark(next, saved, id, { ...current, status: "present" }, true);
  }, draft);
}

export type AttendanceCounts = Record<AttendanceStatus | "not_recorded", number>;

export function countMarks(draft: AttendanceDraft, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceCounts {
  const counts: AttendanceCounts = { present: 0, absent: 0, makeup: 0, not_recorded: 0 };
  for (const student of students) counts[shownMark(draft, saved, student.id ?? "").status ?? "not_recorded"] += 1;
  return counts;
}

/** Uma linha da `save_attendance`. */
export type AttendanceEntry = { enrollment_id: string; status: AttendanceStatus; justification: string | null };

function toEntry(id: string, status: AttendanceStatus, justification: string): AttendanceEntry {
  return { enrollment_id: id, status, justification: status === "absent" ? justification.trim() || null : null };
}

/** Só os alunos que mudaram e continuam na turma (UX-EE-30). */
export function changedEntries(draft: AttendanceDraft, saved: AttendanceMarks, students: readonly EnrollmentRow[]): AttendanceEntry[] {
  return students.filter(isMarkable).flatMap(({ id }): AttendanceEntry[] => {
    const mark = draft[id];
    if (!mark?.status || sameMark(mark, saved[id] ?? NOT_RECORDED)) return [];
    return [toEntry(id, mark.status, mark.justification)];
  });
}

const sameAsEntry = (mark: AttendanceMark, entry: AttendanceEntry): boolean =>
  sameMark(mark, { status: entry.status, justification: entry.justification ?? "" });

/**
 * O servidor já tem o que foi enviado sem resposta? Vale o último envio de cada aluno. Sem nada enviado,
 * não há o que confirmar.
 */
export function hasArrived(saved: AttendanceMarks, unanswered: readonly AttendanceEntry[]): boolean {
  const last = new Map(unanswered.map((entry) => [entry.enrollment_id, entry]));
  return last.size > 0 && [...last.values()].every((entry) => sameAsEntry(saved[entry.enrollment_id] ?? NOT_RECORDED, entry));
}

/**
 * O rascunho sem as marcações que voltaram ao que estava gravado. A de um aluno de um envio sem resposta
 * fica: o servidor pode ter gravado o envio.
 */
export function withoutReverted(draft: AttendanceDraft, unanswered: readonly AttendanceEntry[]): AttendanceDraft {
  const uncertain = new Set(unanswered.map((entry) => entry.enrollment_id));
  // O texto cru: com `trim`, o espaço que a pessoa acabou de digitar desfaria a marcação.
  const reverted = ({ status, justification, replaced }: DraftMark) => status === replaced.status && justification === replaced.justification;
  return Object.fromEntries(
    Object.entries(draft).filter(([id, mark]) => !mark.status || uncertain.has(id) || !reverted(mark)),
  );
}

export interface AttendancePlan {
  /** O que vai na gravação. */
  entries: AttendanceEntry[];
  /** Alunos que outra pessoa lançou ou mudou depois da marcação: nada é enviado antes de conferir. */
  conflicts: string[];
  /** Marcações desfeitas que um envio sem resposta já tinha gravado: não voltam a "Não lançada" (ESC-14). */
  alreadyRecorded: string[];
}

/**
 * Compara o rascunho com o que o servidor acabou de devolver. Só vai a marcação cujo valor gravado ainda
 * é o que ela substituiu, ou o de um envio desta tela que ficou sem resposta.
 */
export function planSave(
  draft: AttendanceDraft,
  saved: AttendanceMarks,
  students: readonly EnrollmentRow[],
  unanswered: readonly AttendanceEntry[],
): AttendancePlan {
  const isOwn = (id: string) => unanswered.some((entry) => entry.enrollment_id === id && sameAsEntry(saved[id] ?? NOT_RECORDED, entry));
  const changed = changedEntries(draft, saved, students);
  const conflicts = changed
    .map((entry) => entry.enrollment_id)
    .filter((id) => !isOwn(id) && !sameMark(draft[id].replaced, saved[id] ?? NOT_RECORDED));
  const alreadyRecorded = students
    .filter(isMarkable)
    .map(({ id }) => id)
    .filter((id) => draft[id] && !draft[id].status && !!saved[id]?.status && isOwn(id));
  return { entries: changed, conflicts, alreadyRecorded };
}

/**
 * O rascunho depois de a pessoa ver o que o servidor tem: dali em diante, é isso que as marcações
 * substituem. As desfeitas e as de "Marcar todos" cedem à presença gravada.
 */
export function rebaseDraft(draft: AttendanceDraft, saved: AttendanceMarks, ids: readonly string[] = Object.keys(draft)): AttendanceDraft {
  const reviewed = new Set(ids);
  return Object.fromEntries(
    Object.entries(draft).flatMap(([id, mark]): [string, DraftMark][] => {
      if (!reviewed.has(id)) return [[id, mark]];
      const recorded = saved[id] ?? NOT_RECORDED;
      if (sameMark(mark, recorded) || (recorded.status && (!mark.status || mark.bulk))) return [];
      return [[id, { ...mark, replaced: recorded }]];
    }),
  );
}

/** Uma linha do envio: a presença nova e a que a tela tinha lido. O servidor recusa a chamada se ela já for outra. */
export type AttendanceSaveEntry = AttendanceEntry & { expected: { status: AttendanceStatus | null; justification: string | null } };

export function withExpected(entries: readonly AttendanceEntry[], saved: AttendanceMarks): AttendanceSaveEntry[] {
  return entries.map((entry) => {
    const { status, justification } = saved[entry.enrollment_id] ?? NOT_RECORDED;
    return { ...entry, expected: { status, justification: status === "absent" ? justification || null : null } };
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
