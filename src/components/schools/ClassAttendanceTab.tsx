import type { ClassDetailRow, ClassLessonRow } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

export interface ClassAttendanceTabProps {
  schoolClass: ClassDetailRow;
  lessons: readonly ClassLessonRow[] | undefined;
  /** A aula pedida na URL (`lesson=N`); `null`: a aula padrão. */
  lesson: number | null;
  onLessonChange: (position: number) => void;
}

/**
 * Encaixe da Chamada (T9, tarefa 5): a aba, a rota (`?tab=attendance&lesson=N`), as aulas e o aviso
 * de turma encerrada já chegam prontos; aqui entra a tela da chamada.
 */
export function ClassAttendanceTab(_props: ClassAttendanceTabProps) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{SCHOOLS_TEXTS.class.attendancePending}</p>;
}
