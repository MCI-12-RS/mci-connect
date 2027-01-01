// As aulas do formulário da escola (T3) e da edição das aulas da turma (T7). Sem React.

import { isCompleteIsoDate } from "@/lib/dates/sao-paulo";
import type { ClassLessonRow } from "./fields";
import { SCHOOLS_TEXTS as TEXTS } from "./texts";

export const MAX_LESSONS = 100;
export const LESSON_TITLE_MAX = 200;

/** Uma aula do formulário: a chave não muda ao mover, para o campo não perder o foco. */
export interface LessonDraft {
  key: string;
  title: string;
}

/** Inclui `count` aulas sem título no fim, até o limite. */
export function addLessons(lessons: readonly LessonDraft[], count: number, newKey: () => string): LessonDraft[] {
  const room = Math.max(0, Math.min(count, MAX_LESSONS - lessons.length));
  return [...lessons, ...Array.from({ length: room }, () => ({ key: newKey(), title: "" }))];
}

/** Move a aula uma posição; nas pontas, nada muda. */
export function moveLesson(lessons: readonly LessonDraft[], index: number, direction: -1 | 1): LessonDraft[] {
  const target = index + direction;
  if (target < 0 || target >= lessons.length) return [...lessons];
  const next = [...lessons];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Retira a aula; a última fica. */
export function removeLesson(lessons: readonly LessonDraft[], index: number): LessonDraft[] {
  return lessons.length <= 1 ? [...lessons] : lessons.filter((_, position) => position !== index);
}

/** A quantidade de "Adicionar várias": um inteiro de 1 até o que ainda cabe; senão `null`. */
export function readLessonQuantity(raw: string, current: number): number | null {
  const text = raw.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const quantity = Number(text);
  return quantity >= 1 && quantity <= MAX_LESSONS - current ? quantity : null;
}

// --- Aulas da turma ---

/** Uma aula da turma em edição. */
export interface ClassLessonDraft {
  id: string;
  position: number;
  title: string;
  /** "aaaa-mm-dd" ou vazio. */
  date: string;
  hasAttendance: boolean;
}

export function classLessonDrafts(lessons: readonly ClassLessonRow[]): ClassLessonDraft[] {
  return lessons.map((lesson) => ({
    id: lesson.id ?? "",
    position: lesson.position ?? 0,
    title: lesson.title ?? "",
    date: lesson.lesson_date ?? "",
    hasAttendance: lesson.has_attendance === true,
  }));
}

/** O período da turma e o "hoje" do servidor; sem o "hoje", a data futura fica para o servidor. */
export interface LessonDateLimits {
  start: string;
  end: string;
  today: string | null;
}

/** O maior dia que a aula aceita: com chamada, nunca depois de hoje. */
export function lessonMaxDate(draft: Pick<ClassLessonDraft, "hasAttendance">, { end, today }: LessonDateLimits): string {
  return draft.hasAttendance && today && today < end ? today : end;
}

export interface ClassLessonErrors {
  title?: string;
  date?: string;
}

/** Os erros de cada aula, pelo id (T7). */
export function validateClassLessons(
  drafts: readonly ClassLessonDraft[],
  limits: LessonDateLimits,
): Map<string, ClassLessonErrors> {
  const errors = new Map<string, ClassLessonErrors>();
  for (const draft of drafts) {
    const found: ClassLessonErrors = {};
    if (draft.title.trim().length > LESSON_TITLE_MAX) found.title = TEXTS.editLessons.errors.titleTooLong;
    if (draft.date) {
      if (!isCompleteIsoDate(draft.date)) found.date = TEXTS.editLessons.errors.dateInvalid;
      else if (draft.date < limits.start || draft.date > limits.end) found.date = TEXTS.editLessons.errors.outsidePeriod;
    }
    // Sem data, a aula vale pelo início da turma: com chamada, ele também não pode ser futuro.
    if (!found.date && draft.hasAttendance && limits.today && (draft.date || limits.start) > limits.today) {
      found.date = TEXTS.editLessons.errors.futureWithAttendance;
    }
    if (found.title || found.date) errors.set(draft.id, found);
  }
  return errors;
}

/** O corpo da `save_class_lessons`: todas as aulas, com o vazio como nulo. */
export function toClassLessonsPayload(
  drafts: readonly ClassLessonDraft[],
): { id: string; title: string | null; lesson_date: string | null }[] {
  return drafts.map((draft) => ({ id: draft.id, title: draft.title.trim() || null, lesson_date: draft.date || null }));
}

export function classLessonsChanged(opening: readonly ClassLessonDraft[], current: readonly ClassLessonDraft[]): boolean {
  return JSON.stringify(toClassLessonsPayload(opening)) !== JSON.stringify(toClassLessonsPayload(current));
}
