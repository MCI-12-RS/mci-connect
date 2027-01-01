import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Info, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { DiscardChangesDialog } from "@/components/form/DiscardChangesDialog";
import { RecordSheet } from "@/components/RecordSheet";
import { LessonStateList } from "@/components/schools/LessonStateList";
import { EnrollmentStatusBadge, InactiveStudentBadge } from "@/components/schools/SchoolBadges";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { useStudentJustifications } from "@/hooks/use-school-classes";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useSetEnrollmentStatus } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { formatSpDate } from "@/lib/dates/sao-paulo";
import { consequenceText, REASON_MAX } from "@/lib/schools/enrollments";
import type { ClassLessonRow, EnrollmentRow, EnrollmentStatus } from "@/lib/schools/fields";
import { formatRate } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.student;
const STATUS = SCHOOLS_TEXTS.setStatus;
const COLUMNS = SCHOOLS_TEXTS.students.columns;
const STATUS_OPTIONS: readonly EnrollmentStatus[] = ["in_progress", "approved", "failed"];
const FOOTER_BUTTON = "h-auto min-h-11 flex-1 whitespace-normal md:min-h-10";

export type StudentSheetMode = "view" | "status";

interface StudentSheetProps {
  student: EnrollmentRow;
  mode: StudentSheetMode;
  onModeChange: (mode: StudentSheetMode) => void;
  lessons: readonly ClassLessonRow[] | undefined;
  lessonsFailed: boolean;
  onRetryLessons: () => void;
  today: string | null;
  /** Gestor, turma aberta e outra pessoa: "Definir situação" e "Remover da turma". */
  canChange: boolean;
  onRemove: (opener: HTMLElement) => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** Os quatro números do aluno: a frequência é neutra, sem cor nem destaque (só informa). */
function StudentNumbers({ student }: { student: EnrollmentRow }) {
  const numbers = [
    { label: COLUMNS.present, value: student.present_count ?? 0 },
    { label: COLUMNS.absent, value: student.absent_count ?? 0 },
    { label: COLUMNS.notRecorded, value: student.not_recorded_count ?? 0 },
    { label: COLUMNS.rate, value: formatRate(student.attendance_rate) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {numbers.map(({ label, value }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse rounded-md border p-2 text-center">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** O aluno (T8, P92): o resumo, a situação com quem a alterou, e a presença em cada aula. */
export function StudentSheet({
  student,
  mode,
  onModeChange,
  lessons,
  lessonsFailed,
  onRetryLessons,
  today,
  canChange,
  onRemove,
  onClose,
  onCloseAutoFocus,
}: StudentSheetProps) {
  const formId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { toast } = useToast();
  const [status, setStatus] = useState<EnrollmentStatus | null>(student.status);
  const [reason, setReason] = useState(student.status_reason ?? "");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const justifications = useStudentJustifications(student.id);
  const write = useSetEnrollmentStatus();
  const action = useSchoolAction(onClose);
  const changing = mode === "status" && canChange;
  const dirty = changing && (status !== student.status || reason.trim() !== (student.status_reason ?? ""));

  /** O motivo gravado é da situação gravada: sai quando ela muda e volta com ela. O texto novo fica. */
  const pickStatus = (next: EnrollmentStatus | null) => {
    const saved = student.status_reason ?? "";
    setStatus(next);
    if (next === student.status) setReason((current) => current || saved);
    else setReason((current) => (current === saved ? "" : current));
  };
  /** Parte da situação de agora: outra pessoa pode tê-la mudado com a ficha aberta. */
  const startChange = () => {
    setStatus(student.status);
    setReason(student.status_reason ?? "");
    onModeChange("status");
  };

  // A troca de modo muda o conteúdo inteiro: o foco volta ao título.
  const shownMode = useRef(mode);
  useEffect(() => {
    if (shownMode.current === mode) return;
    shownMode.current = mode;
    titleRef.current?.focus();
  }, [mode]);

  const requestClose = () => {
    if (write.isPending) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (write.isPending || !status) return;
    if (!dirty) {
      toast({ title: SCHOOLS_TEXTS.unchanged });
      onClose();
      return;
    }
    action.setError(null);
    action.handle(
      await write.send({ classId: student.class_id ?? "", enrollmentIds: [student.id ?? ""], status, reason }),
      {
        onDone: () => {
          toast({ title: STATUS.done });
          onClose();
        },
      },
    );
  };

  const consequence = status ? consequenceText(student, status, today) : null;
  const changedOn = formatSpDate(student.status_changed_at);

  // As `key` separam os botões dos dois modos: sem elas, o React reaproveitaria o elemento de "Definir
  // situação" como o de envio ainda durante o clique, e o navegador enviaria o formulário.
  let footer = null;
  if (changing) {
    footer = (
      <div key="status" className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className={FOOTER_BUTTON} disabled={write.isPending} onClick={requestClose}>
          {SCHOOLS_TEXTS.cancel}
        </Button>
        <Button type="submit" form={formId} className={FOOTER_BUTTON} disabled={write.isPending}>
          {write.isPending && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {write.isPending ? SCHOOLS_TEXTS.saving : STATUS.submit}
        </Button>
      </div>
    );
  } else if (canChange) {
    footer = (
      <div key="view" className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className={FOOTER_BUTTON} onClick={(event) => onRemove(event.currentTarget)}>
          {SCHOOLS_TEXTS.students.remove}
        </Button>
        <Button type="button" className={FOOTER_BUTTON} onClick={startChange}>
          {SCHOOLS_TEXTS.students.setStatus}
        </Button>
      </div>
    );
  }

  return (
    <>
      <RecordSheet
        ref={titleRef}
        open
        onClose={requestClose}
        onCloseAutoFocus={onCloseAutoFocus}
        title={student.member_name ?? ""}
        description={
          <p className="mb-4 break-words text-sm text-muted-foreground">
            {TEXTS.classLine(student.school_name ?? "", student.class_name ?? "")}
          </p>
        }
        closeLabel={TEXTS.close}
        footer={footer}
      >
        {changing ? (
          <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
            <StudentNumbers student={student} />
            <fieldset className="min-w-0">
              <legend id={`${formId}-legend`} className="mb-2 text-sm font-medium">
                {STATUS.status}
              </legend>
              <RadioGroup
                aria-labelledby={`${formId}-legend`}
                value={status ?? ""}
                onValueChange={(raw) => pickStatus(STATUS_OPTIONS.find((option) => option === raw) ?? null)}
                className="gap-2"
              >
                {STATUS_OPTIONS.map((option) => (
                  <Label
                    key={option}
                    htmlFor={`${formId}-${option}`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 font-normal"
                  >
                    <RadioGroupItem id={`${formId}-${option}`} value={option} />
                    {SCHOOLS_TEXTS.badges.status[option].unknown}
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
            <div role="status">
              {consequence && (
                <Alert role="note">
                  <Info className="h-4 w-4" aria-hidden="true" />
                  <AlertDescription>{consequence}</AlertDescription>
                </Alert>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${formId}-reason`}>{STATUS.reason}</Label>
              <Textarea
                id={`${formId}-reason`}
                value={reason}
                maxLength={REASON_MAX}
                placeholder={STATUS.reasonPlaceholder}
                onChange={(event) => setReason(event.target.value)}
                className="text-base md:text-sm"
              />
            </div>
            {action.error && (
              <Alert variant="destructive" role="alert">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="whitespace-pre-line text-foreground">{action.error}</AlertDescription>
              </Alert>
            )}
          </form>
        ) : (
          <div className="space-y-6">
            <StudentNumbers student={student} />
            <section aria-labelledby={`${formId}-status`} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={`${formId}-status`} className="font-sans text-sm font-medium">
                  {TEXTS.status}
                </h3>
                <EnrollmentStatusBadge status={student.status} gender={student.member_gender} />
                {student.member_is_active === false && <InactiveStudentBadge gender={student.member_gender} />}
              </div>
              {changedOn && (
                <p className="text-sm text-muted-foreground">{TEXTS.changedBy(student.status_changed_by_name, changedOn)}</p>
              )}
              {student.status_reason && (
                <p className="break-words text-sm">{SCHOOLS_TEXTS.students.reason(student.status_reason)}</p>
              )}
              {student.is_self && <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.students.selfNote}</p>}
            </section>
            <section aria-labelledby={`${formId}-attendance`}>
              <h3 id={`${formId}-attendance`} className="font-sans text-sm font-medium">
                {TEXTS.attendance}
              </h3>
              {lessonsFailed || justifications.isError ? (
                <div className="pt-2">
                  <LoadFailed
                    what={TEXTS.attendanceWhat}
                    onRetry={() => {
                      if (lessonsFailed) onRetryLessons();
                      if (justifications.isError) void justifications.refetch();
                    }}
                  />
                </div>
              ) : !lessons || justifications.isPending ? (
                <div className="pt-2">
                  <LoadingBlocks count={4} className="h-8 w-full" />
                </div>
              ) : (
                <LessonStateList lessons={lessons} states={student.lesson_states} justifications={justifications.data} />
              )}
            </section>
          </div>
        )}
      </RecordSheet>
      <DiscardChangesDialog open={confirmDiscard} onOpenChange={setConfirmDiscard} onDiscard={onClose} />
    </>
  );
}
