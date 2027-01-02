import { Lock, Pencil } from "lucide-react";
import { DetailSection } from "@/components/cells/detail/DetailSection";
import { Field } from "@/components/schools/ClassInfoField";
import { ClassRegistrationSummary } from "@/components/schools/ClassRegistrationSummary";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import type { ClassDetailRow, ClassLessonRow } from "@/lib/schools/fields";
import { classMeeting, classPeriod, lessonProgressText } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.class;

/** Os dados da turma (T7 e T10): período, dia e horário, local e professores. */
export function ClassFacts({ schoolClass }: { schoolClass: ClassDetailRow }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <Field label={TEXTS.period}>{classPeriod(schoolClass.start_date, schoolClass.end_date)}</Field>
      <Field label={TEXTS.meeting}>{classMeeting(schoolClass)}</Field>
      <Field label={TEXTS.location}>{schoolClass.location}</Field>
      <Field label={TEXTS.teachers}>{schoolClass.teacher_names?.join(", ")}</Field>
    </dl>
  );
}

/** O material, como texto: os endereços não viram link (T5). */
export function ClassMaterials({ materials }: { materials: string | null }) {
  return materials ? (
    <p className="whitespace-pre-wrap break-words text-sm">{materials}</p>
  ) : (
    <p className="text-sm text-muted-foreground">{TEXTS.noMaterials}</p>
  );
}

interface ClassInfoTabProps {
  schoolClass: ClassDetailRow;
  lessons: readonly ClassLessonRow[] | undefined;
  lessonsFailed: boolean;
  onRetryLessons: () => void;
  /** Quantos alunos a turma tem, para "Lançada · 18 de 18"; `null` enquanto carrega. */
  studentsCount: number | null;
  /** Gestor com a turma aberta. */
  canEdit: boolean;
  onEditLessons: (opener: HTMLElement) => void;
  onCloseClass: (opener: HTMLElement) => void;
  /** A aula abre a Chamada nela (T9). */
  onOpenLesson: (position: number) => void;
}

/** A aba Turma (T7): dados, material e aulas. */
export function ClassInfoTab({
  schoolClass,
  lessons,
  lessonsFailed,
  onRetryLessons,
  studentsCount,
  canEdit,
  onEditLessons,
  onCloseClass,
  onOpenLesson,
}: ClassInfoTabProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-6">
          <DetailSection title={TEXTS.details} className="border-t-0 pt-0 md:border-t md:pt-6">
            <ClassFacts schoolClass={schoolClass} />
          </DetailSection>
          <DetailSection title={TEXTS.materials}>
            <ClassMaterials materials={schoolClass.materials} />
          </DetailSection>
          {schoolClass.viewer_role === "manager" && schoolClass.has_registrations && (
            <ClassRegistrationSummary classId={schoolClass.id ?? ""} />
          )}
        </div>
        <DetailSection title={TEXTS.lessons(schoolClass.lessons_count ?? 0)}>
          {lessonsFailed && !lessons ? (
            <LoadFailed what={TEXTS.lessonsWhat} onRetry={onRetryLessons} />
          ) : !lessons ? (
            <LoadingBlocks count={4} className="h-11 w-full" />
          ) : (
            <>
              <ol className="divide-y">
                {lessons.map((lesson) => {
                  const position = lesson.position ?? 0;
                  return (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        className="flex min-h-12 w-full items-center gap-3 rounded-sm py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => onOpenLesson(position)}
                      >
                        <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{position}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-medium">{lesson.title || TEXTS.lessonLabel(position)}</span>
                          <span className="block text-muted-foreground">
                            {lesson.lesson_date && `${formatIsoDateBr(lesson.lesson_date)} · `}
                            {lessonProgressText(lesson, studentsCount ?? lesson.recorded_count ?? 0)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              {canEdit && (
                <Button type="button" variant="outline" className="h-11 w-full sm:w-auto md:h-10" onClick={(event) => onEditLessons(event.currentTarget)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  {TEXTS.editLessons}
                </Button>
              )}
            </>
          )}
        </DetailSection>
      </div>
      {canEdit && (
        <Button type="button" variant="outline" className="h-11 w-full sm:w-auto md:h-10" onClick={(event) => onCloseClass(event.currentTarget)}>
          <Lock className="h-4 w-4" aria-hidden="true" />
          {TEXTS.closeClass}
        </Button>
      )}
    </div>
  );
}
