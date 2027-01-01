import { useId, useState, type FormEvent } from "react";
import { Info } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { FIELD_BLOCK, invalidBorder, LEGEND } from "@/components/cells/cell-form-ui";
import { FormDialog } from "@/components/form/FormDialog";
import { TimeInput } from "@/components/form/TimeInput";
import LongAlertDialogContent, { DIALOG_FOOTER_BUTTON } from "@/components/LongAlertDialogContent";
import { FieldMessages } from "@/components/members/FieldMessages";
import { ReadOnlyValue } from "@/components/members/FormFieldParts";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { SchoolSelect } from "@/components/schools/SchoolSelect";
import { TeacherSelect } from "@/components/schools/TeacherSelect";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useSaveClass } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import { WEEKDAY_OPTIONS } from "@/lib/cells/weekdays";
import {
  CLASS_FORM_FIELDS,
  classFormFromRow,
  emptyClassForm,
  sameClassContent,
  toSaveClassArgs,
  validateClassForm,
  type ClassFormField,
  type ClassFormValues,
  type ClassSchoolRef,
} from "@/lib/schools/class-form";
import type { ClassDetailRow } from "@/lib/schools/fields";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.classForm;
/** O Radix não aceita valor vazio: "Não informado" no Dia da semana. */
const NO_DAY = "none";
const INPUT = "h-11 md:h-10";
const fieldId = (field: ClassFormField) => `class-${field}`;

export type ClassFormMode =
  /** "Nova turma", com a escola já escolhida quando aberta pela página dela. */
  | { kind: "create"; school: ClassSchoolRef | null }
  /** "Duplicar" (GER-04): o formulário de criação preenchido; nada é gravado antes de "Criar turma". */
  | { kind: "duplicate"; sourceName: string; values: ClassFormValues; notice: string | null }
  | { kind: "edit"; schoolClass: ClassDetailRow };

const TITLES = { create: TEXTS.createTitle, duplicate: TEXTS.duplicateTitle, edit: TEXTS.editTitle } as const;

function openingValues(mode: ClassFormMode): ClassFormValues {
  if (mode.kind === "edit") return classFormFromRow(mode.schoolClass);
  return mode.kind === "duplicate" ? mode.values : emptyClassForm(mode.school);
}

interface ClassFormProps {
  mode: ClassFormMode;
  onClose: () => void;
  /** Depois de criar: a tela abre a turma nova, na aba Turma. */
  onCreated?: (classId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O formulário da turma (T5): criar, duplicar e editar, numa gravação só, pela `save_school_class`. */
export function ClassForm({ mode, onClose, onCreated, onCloseAutoFocus }: ClassFormProps) {
  const formId = `${useId()}-class`;
  const { toast } = useToast();
  const editing = mode.kind === "edit" ? mode.schoolClass : null;
  const classId = editing?.id ?? null;
  const schoolLocked = editing?.school_locked === true;
  const [opening] = useState(() => openingValues(mode));
  const form = useDraftForm({ opening, validate: validateClassForm, fields: CLASS_FORM_FIELDS, fieldId });
  const { values, errors, update } = form;
  // A escola escolhida na edição espera a confirmação: ela substitui as aulas da turma (ESC-08).
  const [schoolChange, setSchoolChange] = useState<ClassSchoolRef | null>(null);

  const save = useSaveClass();
  const result = useSchoolFormResult({
    form: { fields: CLASS_FORM_FIELDS, showServerError: form.showServerError },
    onClose,
    busy: save.isPending,
  });
  const isDirty = () => !sameClassContent(toSaveClassArgs(classId, opening), toSaveClassArgs(classId, values));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    result.reset();
    if (!form.check()) return;
    if (editing && !isDirty()) {
      toast({ title: SCHOOLS_TEXTS.unchanged });
      onClose();
      return;
    }
    const response = await save.send(toSaveClassArgs(classId, values));
    if (response.kind === "refused" && response.refusal.code === "school_locked") {
      // Alguém entrou na turma com o formulário aberto: a escola vira só leitura, então volta a gravada,
      // e a recusa vai para o topo.
      update({ school: opening.school }, "school_id");
      result.settle({ kind: "refused", refusal: { ...response.refusal, field: null } }, () => undefined);
      return;
    }
    result.settle(response, (savedId) => {
      toast({ title: editing ? TEXTS.saved : TEXTS.created });
      onClose();
      if (!editing) onCreated?.(savedId);
    });
  };

  const pickSchool = (school: ClassSchoolRef | null) => {
    if (!school || school.id === values.school?.id) return;
    // Voltar para a escola gravada não perde nada: as aulas só mudam ao salvar.
    if (editing && school.id !== opening.school?.id) setSchoolChange(school);
    else update({ school }, "school_id");
  };
  const lessonsCount = values.school?.lessonsCount ?? null;

  return (
    <FormDialog
      title={TITLES[mode.kind]}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: editing ? TEXTS.save : TEXTS.create,
        busyLabel: editing ? SCHOOLS_TEXTS.saving : TEXTS.creating,
        busy: save.isPending,
        disabled: false,
        errorCount: form.errorCount,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty,
      }}
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-6">
        <FormTopAlert message={result.topMessage} />
        {mode.kind === "duplicate" && (
          <Alert role="note">
            <Info className="h-4 w-4" aria-hidden="true" />
            <AlertDescription className="space-y-1">
              <p className="break-words">{TEXTS.copyOf(mode.sourceName)}</p>
              {mode.notice && <p>{mode.notice}</p>}
            </AlertDescription>
          </Alert>
        )}
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.requiredNote}</p>

        <fieldset className="min-w-0">
          <legend className={LEGEND}>{TEXTS.groups.class}</legend>
          <div className="grid gap-4 md:grid-cols-2">
            {schoolLocked ? (
              <div className="md:col-span-2">
                <ReadOnlyValue label={SCHOOLS_TEXTS.classes.school} value={values.school?.name} note={TEXTS.schoolLocked} />
              </div>
            ) : (
              <div className={cn(FIELD_BLOCK, "md:col-span-2")}>
                <Label htmlFor={fieldId("school_id")}>{TEXTS.school}</Label>
                <SchoolSelect
                  inputId={fieldId("school_id")}
                  activeOnly
                  value={values.school}
                  onChange={(school) =>
                    pickSchool(
                      school?.id ? { id: school.id, name: school.name ?? "", lessonsCount: school.lessons_count } : null,
                    )
                  }
                  placeholder={TEXTS.schoolPlaceholder}
                  noResultsLabel={TEXTS.noSchools}
                  aria-required
                  {...fieldA11yProps(fieldId("school_id"), { error: errors.school_id })}
                />
                <FieldMessages id={fieldId("school_id")} error={errors.school_id} />
              </div>
            )}

            <div className={cn(FIELD_BLOCK, "md:col-span-2")}>
              <Label htmlFor={fieldId("name")}>{TEXTS.name}</Label>
              <Input
                id={fieldId("name")}
                value={values.name}
                onChange={(event) => update({ name: event.target.value }, "name")}
                placeholder={TEXTS.namePlaceholder}
                maxLength={60}
                autoComplete="off"
                aria-required="true"
                className={cn(INPUT, invalidBorder(!!errors.name))}
                {...fieldA11yProps(fieldId("name"), { error: errors.name })}
              />
              <FieldMessages id={fieldId("name")} error={errors.name} />
            </div>

            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("start_date")}>{TEXTS.startDate}</Label>
              <Input
                id={fieldId("start_date")}
                type="date"
                value={values.startDate}
                onChange={(event) => update({ startDate: event.target.value }, "start_date")}
                aria-required="true"
                className={cn(INPUT, invalidBorder(!!errors.start_date))}
                {...fieldA11yProps(fieldId("start_date"), { error: errors.start_date })}
              />
              <FieldMessages id={fieldId("start_date")} error={errors.start_date} />
            </div>
            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("end_date")}>{TEXTS.endDate}</Label>
              <Input
                id={fieldId("end_date")}
                type="date"
                min={values.startDate || undefined}
                value={values.endDate}
                onChange={(event) => update({ endDate: event.target.value }, "end_date")}
                aria-required="true"
                className={cn(INPUT, invalidBorder(!!errors.end_date))}
                {...fieldA11yProps(fieldId("end_date"), { error: errors.end_date })}
              />
              <FieldMessages id={fieldId("end_date")} error={errors.end_date} />
            </div>

            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("meeting_day")}>{TEXTS.meetingDay}</Label>
              <Select
                value={values.meetingDay || NO_DAY}
                onValueChange={(day) => update({ meetingDay: day === NO_DAY ? "" : day }, "meeting_day")}
              >
                <SelectTrigger
                  id={fieldId("meeting_day")}
                  className={cn(INPUT, invalidBorder(!!errors.meeting_day))}
                  {...fieldA11yProps(fieldId("meeting_day"), { error: errors.meeting_day })}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_DAY}>{SCHOOLS_TEXTS.notInformed}</SelectItem>
                  {WEEKDAY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldMessages id={fieldId("meeting_day")} error={errors.meeting_day} />
            </div>
            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("meeting_time")}>{TEXTS.meetingTime}</Label>
              <TimeInput
                id={fieldId("meeting_time")}
                value={values.meetingTime}
                onValueChange={(meetingTime) => update({ meetingTime }, "meeting_time")}
                placeholder={TEXTS.meetingTimePlaceholder}
                className={cn(INPUT, invalidBorder(!!errors.meeting_time))}
                {...fieldA11yProps(fieldId("meeting_time"), { error: errors.meeting_time })}
              />
              <FieldMessages id={fieldId("meeting_time")} error={errors.meeting_time} />
            </div>

            <div className={cn(FIELD_BLOCK, "md:col-span-2")}>
              <Label htmlFor={fieldId("location")}>{TEXTS.location}</Label>
              <Input
                id={fieldId("location")}
                value={values.location}
                onChange={(event) => update({ location: event.target.value }, "location")}
                placeholder={TEXTS.locationPlaceholder}
                maxLength={200}
                autoComplete="off"
                className={cn(INPUT, invalidBorder(!!errors.location))}
                {...fieldA11yProps(fieldId("location"), { error: errors.location })}
              />
              <FieldMessages id={fieldId("location")} error={errors.location} />
            </div>
          </div>
        </fieldset>

        <Separator />

        <fieldset className="min-w-0">
          <legend className={LEGEND}>{TEXTS.groups.teachers}</legend>
          <div className="space-y-4">
            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("teacher_ids")}>{TEXTS.teachers}</Label>
              <TeacherSelect
                inputId={fieldId("teacher_ids")}
                classId={classId}
                value={values.teachers}
                onChange={(teachers) => update({ teachers }, "teacher_ids")}
                {...fieldA11yProps(fieldId("teacher_ids"), { error: errors.teacher_ids })}
              />
              <FieldMessages id={fieldId("teacher_ids")} error={errors.teacher_ids} />
            </div>
            <div className={FIELD_BLOCK}>
              <Label htmlFor={fieldId("materials")}>{TEXTS.materials}</Label>
              <Textarea
                id={fieldId("materials")}
                value={values.materials}
                onChange={(event) => update({ materials: event.target.value }, "materials")}
                maxLength={5000}
                className="min-h-28 text-base md:text-sm"
                {...fieldA11yProps(fieldId("materials"), { error: errors.materials, hint: TEXTS.materialsHint })}
              />
              <FieldMessages id={fieldId("materials")} error={errors.materials} hint={TEXTS.materialsHint} />
            </div>
          </div>
        </fieldset>

        {!editing && (
          <div role="status">
            {values.school && lessonsCount !== null && (
              <Alert role="note">
                <Info className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{TEXTS.lessonsNotice(lessonsCount, values.school.name)}</AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </form>

      <AlertDialog open={!!schoolChange} onOpenChange={(open) => !open && setSchoolChange(null)}>
        <LongAlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById(fieldId("school_id"))?.focus();
          }}
        >
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle>{TEXTS.changeSchool.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {schoolChange && TEXTS.changeSchool.description(schoolChange.lessonsCount ?? 0, schoolChange.name)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className={cn(DIALOG_FOOTER_BUTTON, "mt-0")}>{TEXTS.changeSchool.keep}</AlertDialogCancel>
            <AlertDialogAction
              className={DIALOG_FOOTER_BUTTON}
              onClick={() => schoolChange && update({ school: schoolChange }, "school_id")}
            >
              {TEXTS.changeSchool.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </LongAlertDialogContent>
      </AlertDialog>
    </FormDialog>
  );
}
