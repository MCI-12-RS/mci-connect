import type { ClassLessonRow, EnrollmentRow } from "@/lib/schools/fields";
import { formatRate, lessonStates } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.attendance;
const GRID = TEXTS.grid;

interface AttendanceGridProps {
  lessons: readonly ClassLessonRow[];
  students: readonly EnrollmentRow[];
  /** Abre a chamada da aula, com o foco no aluno quando a pessoa tocou na célula dele. */
  onOpenLesson: (position: number, enrollmentId: string | null) => void;
}

const CELL = "border-b border-r p-0 text-center";
const OPEN_BUTTON =
  "flex h-11 w-full min-w-11 items-center justify-center text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const TOTAL = "border-b px-3 text-center tabular-nums";

/** A grade de presenças da turma, só para consulta (T9, `view=grid`): a rolagem é por dentro do cartão. */
export function AttendanceGrid({ lessons, students, onOpenLesson }: AttendanceGridProps) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{GRID.legend}</p>
      <div role="region" aria-label={GRID.label} tabIndex={0} className="max-h-[70vh] overflow-auto rounded-lg border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{GRID.caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-20 min-w-44 border-b border-r bg-card px-3 text-left font-medium text-muted-foreground">
                {TEXTS.columns.student}
              </th>
              {lessons.map((lesson, index) => {
                const position = lesson.position ?? index + 1;
                return (
                  <th key={lesson.id} scope="col" className={cn(CELL, "sticky top-0 z-10 bg-card font-medium")}>
                    <button
                      type="button"
                      className={OPEN_BUTTON}
                      aria-label={GRID.openLesson(position)}
                      title={lesson.title || undefined}
                      onClick={() => onOpenLesson(position, null)}
                    >
                      {position}
                    </button>
                  </th>
                );
              })}
              {[GRID.columns.present, GRID.columns.absent, GRID.columns.rate].map((label) => (
                <th key={label} scope="col" className="sticky top-0 z-10 border-b bg-card px-3 font-medium text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((student) => {
              const name = student.member_name ?? "";
              return (
                <tr key={student.id}>
                  <th scope="row" className="sticky left-0 z-10 min-w-44 max-w-64 break-words border-b border-r bg-card px-3 py-2 text-left font-medium">
                    {name}
                  </th>
                  {lessonStates(lessons.length, student.lesson_states).map((state, index) => {
                    const position = lessons[index].position ?? index + 1;
                    return (
                      <td key={lessons[index].id} className={CELL}>
                        <button
                          type="button"
                          className={OPEN_BUTTON}
                          aria-label={GRID.cell(name, position, SCHOOLS_TEXTS.badges.attendance[state])}
                          onClick={() => onOpenLesson(position, student.id)}
                        >
                          {GRID.letters[state]}
                        </button>
                      </td>
                    );
                  })}
                  <td className={TOTAL}>{student.present_count ?? 0}</td>
                  <td className={TOTAL}>{student.absent_count ?? 0}</td>
                  <td className={TOTAL}>{formatRate(student.attendance_rate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
