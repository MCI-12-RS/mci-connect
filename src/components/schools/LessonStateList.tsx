import { LessonStateBadge } from "@/components/schools/SchoolBadges";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import type { ClassLessonRow, LessonState } from "@/lib/schools/fields";
import { lessonStates } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface LessonStateListProps {
  lessons: readonly ClassLessonRow[];
  states: readonly (LessonState | null)[] | null;
  /** O texto da justificativa pelo id da aula: só gestor e professor; o aluno não o vê. */
  justifications?: ReadonlyMap<string, string>;
}

/** A presença de um aluno em cada aula (T8 e T10). */
export function LessonStateList({ lessons, states, justifications }: LessonStateListProps) {
  const shown = lessonStates(lessons.length, states);
  return (
    <ol className="divide-y">
      {lessons.map((lesson, index) => {
        const justification = lesson.id ? justifications?.get(lesson.id) : undefined;
        const waiting = shown[index] === "not_recorded" && lesson.attendance_open === false;
        return (
          <li key={lesson.id} className="flex gap-3 py-3 text-sm">
            <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{lesson.position}</span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 break-words">
                  {lesson.title || SCHOOLS_TEXTS.class.lessonLabel(lesson.position ?? index + 1)}
                  {lesson.lesson_date && (
                    <span className="ml-2 whitespace-nowrap text-muted-foreground">{formatIsoDateBr(lesson.lesson_date)}</span>
                  )}
                </span>
                <LessonStateBadge state={shown[index]} />
              </div>
              {waiting && <p className="text-muted-foreground">{SCHOOLS_TEXTS.class.notHappened}</p>}
              {justification && <p className="break-words text-muted-foreground">{justification}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
