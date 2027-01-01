import { useId, useRef, useState, type FormEvent } from "react";
import { FormDialog } from "@/components/form/FormDialog";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveClassLessons } from "@/hooks/use-school-writes";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import type { ClassDetailRow, ClassLessonRow } from "@/lib/schools/fields";
import {
  classLessonDrafts,
  classLessonsChanged,
  lessonMaxDate,
  LESSON_TITLE_MAX,
  validateClassLessons,
  type ClassLessonDraft,
  type ClassLessonErrors,
} from "@/lib/schools/lessons";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.editLessons;
const titleId = (lessonId: string) => `lesson-${lessonId}-title`;
const dateId = (lessonId: string) => `lesson-${lessonId}-date`;

interface EditLessonsDialogProps {
  schoolClass: ClassDetailRow;
  lessons: readonly ClassLessonRow[];
  today: string | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** "Editar aulas" (T7): o título e a data de cada aula, numa gravação só; nada se inclui nem se retira. */
export function EditLessonsDialog({ schoolClass, lessons, today, onClose, onCloseAutoFocus }: EditLessonsDialogProps) {
  const formId = useId();
  const { toast } = useToast();
  const [opening] = useState(() => classLessonDrafts(lessons));
  const [drafts, setDrafts] = useState(opening);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const formRef = useRef<HTMLFormElement>(null);
  const limits = { start: schoolClass.start_date ?? "", end: schoolClass.end_date ?? "", today };

  const save = useSaveClassLessons();
  const result = useSchoolFormResult({ onClose, busy: save.isPending });

  const local = attempted ? validateClassLessons(drafts, limits) : new Map<string, ClassLessonErrors>();
  const errorsOf = (id: string): ClassLessonErrors => {
    const found = local.get(id) ?? {};
    const server = serverErrors.get(id);
    return server && !found.date ? { ...found, date: server } : found;
  };
  const errorCount = drafts.filter((draft) => errorsOf(draft.id).title || errorsOf(draft.id).date).length;

  const change = (id: string, changes: Partial<Pick<ClassLessonDraft, "title" | "date">>) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...changes } : draft)));
    if (changes.date === undefined) return;
    setServerErrors((current) => new Map([...current].filter(([lessonId]) => lessonId !== id)));
  };
  /** Depois do render: o primeiro campo marcado. */
  const focusFirstError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    result.reset();
    setServerErrors(new Map());
    setAttempted(true);
    if (validateClassLessons(drafts, limits).size > 0) {
      focusFirstError();
      return;
    }
    if (!classLessonsChanged(opening, drafts)) {
      toast({ title: SCHOOLS_TEXTS.unchanged });
      onClose();
      return;
    }
    const response = await save.send({ classId: schoolClass.id ?? "", lessons: drafts });
    if (response.kind === "refused" && response.refusal.items.length > 0) {
      setServerErrors(new Map(response.refusal.items.map((item) => [item.id, item.message])));
      focusFirstError();
      return;
    }
    result.settle(response, () => {
      toast({ title: TEXTS.saved });
      onClose();
    });
  };

  return (
    <FormDialog
      title={TEXTS.title(schoolClass.name ?? "")}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit,
        busyLabel: SCHOOLS_TEXTS.saving,
        busy: save.isPending,
        disabled: false,
        errorCount,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty: () => classLessonsChanged(opening, drafts),
      }}
    >
      <form ref={formRef} id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <FormTopAlert message={result.topMessage} />
        <p className="text-sm text-muted-foreground">
          {TEXTS.periodNote(formatIsoDateBr(limits.start), formatIsoDateBr(limits.end))}
        </p>
        <ol className="divide-y">
          {drafts.map((draft) => {
            const errors = errorsOf(draft.id);
            const hint = draft.hasAttendance ? TEXTS.attendanceHint : undefined;
            return (
              <li key={draft.id} className="space-y-2 py-4 first:pt-0">
                <p className="text-sm font-medium">
                  {TEXTS.lesson(draft.position)}
                  {draft.hasAttendance && <span className="font-normal text-muted-foreground"> · {TEXTS.withAttendance}</span>}
                </p>
                <div className="grid gap-3 md:grid-cols-[1fr_12rem]">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={titleId(draft.id)}>
                      <span aria-hidden="true">{TEXTS.lessonTitle}</span>
                      <span className="sr-only">{TEXTS.titleLabel(draft.position)}</span>
                    </Label>
                    <Input
                      id={titleId(draft.id)}
                      value={draft.title}
                      maxLength={LESSON_TITLE_MAX}
                      autoComplete="off"
                      onChange={(event) => change(draft.id, { title: event.target.value })}
                      className={cn("h-11 md:h-10", errors.title && "border-destructive")}
                      {...fieldA11yProps(titleId(draft.id), { error: errors.title })}
                    />
                    <FieldMessages id={titleId(draft.id)} error={errors.title} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={dateId(draft.id)}>
                      <span aria-hidden="true">{TEXTS.lessonDate}</span>
                      <span className="sr-only">{TEXTS.dateLabel(draft.position)}</span>
                    </Label>
                    <Input
                      id={dateId(draft.id)}
                      type="date"
                      value={draft.date}
                      min={limits.start}
                      max={lessonMaxDate(draft, limits)}
                      onChange={(event) => change(draft.id, { date: event.target.value })}
                      className={cn("h-11 md:h-10", errors.date && "border-destructive")}
                      {...fieldA11yProps(dateId(draft.id), { error: errors.date, hint })}
                    />
                    <FieldMessages id={dateId(draft.id)} error={errors.date} hint={hint} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </form>
    </FormDialog>
  );
}
