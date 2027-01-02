import { useId, useState, type FormEvent } from "react";
import { Info } from "lucide-react";
import { FIELD_BLOCK, invalidBorder, LEGEND } from "@/components/cells/cell-form-ui";
import { EnrollmentConfigFields } from "@/components/enrollment/EnrollmentConfigFields";
import { FormDialog } from "@/components/form/FormDialog";
import { ReceiptPrefixField } from "@/components/form/ReceiptPrefixField";
import { TimeInput } from "@/components/form/TimeInput";
import { ImageField } from "@/components/images/ImageField";
import { FieldMessages } from "@/components/members/FieldMessages";
import { ReadOnlyValue } from "@/components/members/FormFieldParts";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useEventConfig } from "@/hooks/use-church-events";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useSaveEvent } from "@/hooks/use-event-writes";
import { useImageUpload } from "@/hooks/use-image-upload";
import { useOpeningRead } from "@/hooks/use-opening-read";
import { useRegistrationPage } from "@/hooks/use-registration-page";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { enrollmentErrorField, savedUntilDates } from "@/lib/enrollment/config";
import { RECEIPT_PREFIX_TEXTS } from "@/lib/enrollment/receipt-prefix";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import { toEventPage, type EventConfig } from "@/lib/events/event";
import {
  duplicateEvent,
  emptyEventForm,
  EVENT_FORM_FIELDS,
  eventEnrollmentContext,
  eventFormFromPage,
  sameEventContent,
  toSaveEventArgs,
  validateEventForm,
  type EventFormField,
  type EventFormValues,
} from "@/lib/events/event-form";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = EVENT_TEXTS.form;
const INPUT = "h-11 md:h-10";
const fieldId = (field: EventFormField) => `church-event-${field}`;

export type EventFormMode = { kind: "create" } | { kind: "edit" | "duplicate"; eventId: string };

const TITLES: Record<EventFormMode["kind"], string> = {
  create: TEXTS.createTitle,
  edit: TEXTS.editTitle,
  duplicate: TEXTS.duplicateTitle,
};

interface EventFormProps {
  mode: EventFormMode;
  onClose: () => void;
  /** Criado (também na duplicação): abre a página dele. */
  onCreated?: (eventId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

interface Opening {
  values: EventFormValues;
  /** Nula enquanto não se sabe se já dá para cobrar (na criação). */
  config: EventConfig | null;
}

/**
 * O formulário do evento (T12): criar, editar e duplicar. Nos dois últimos, abre depois de ler o que
 * está gravado; aberto, não volta a carregar, para não perder o que a pessoa digitou.
 */
export function EventForm(props: EventFormProps) {
  const { mode, onClose, onCloseAutoFocus } = props;
  const sourceId = mode.kind === "create" ? null : mode.eventId;
  const pageQuery = useRegistrationPage(sourceId ? { kind: "event", id: sourceId } : null, { withSession: true, fresh: true });
  const source = useOpeningRead(pageQuery);
  const config = useEventConfig(sourceId);
  const weeks = useServerWeeks();
  const [opening, setOpening] = useState<Opening | null>(() =>
    mode.kind === "create" ? { values: emptyEventForm(), config: null } : null,
  );
  if (!opening && mode.kind !== "create" && source.state === "ready" && config.data && !weeks.isPending) {
    const event = toEventPage(source.data);
    setOpening({
      config: config.data,
      values:
        mode.kind === "edit"
          ? eventFormFromPage(event, config.data)
          : duplicateEvent(event, config.data, weeks.data?.today ?? null),
    });
  }
  if (!opening) {
    return (
      <FormDialog title={TITLES[mode.kind]} texts={SCHOOL_DIALOG_TEXTS} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}>
        {config.isError || source.state === "failed" ? (
          <LoadFailed
            what={EVENT_TEXTS.page.what}
            onRetry={() => {
              if (config.isError) void config.refetch();
              if (source.state === "failed") void pageQuery.refetch();
            }}
          />
        ) : (
          <LoadingBlocks count={4} className="h-11 w-full" />
        )}
      </FormDialog>
    );
  }
  return (
    <EventFields
      {...props}
      opening={opening.values}
      config={opening.config ?? config.data ?? null}
      today={weeks.data?.today ?? null}
    />
  );
}

interface EventFieldsProps extends EventFormProps {
  opening: EventFormValues;
  config: EventConfig | null;
  today: string | null;
}

/** Os campos do evento, numa gravação só, pela `save_church_event`. */
function EventFields({ mode, opening, config, today, onClose, onCreated, onCloseAutoFocus }: EventFieldsProps) {
  const formId = `${useId()}-event`;
  const { toast } = useToast();
  const eventId = mode.kind === "edit" ? mode.eventId : null;
  const started = mode.kind === "edit" && config?.hasStarted === true;
  const facts = {
    today,
    hasStarted: started,
    // A cópia é um evento novo: nela, toda data passada precisa mudar.
    savedUntil: mode.kind === "edit" ? savedUntilDates(config?.settings ?? null) : [],
    paymentsReady: config?.paymentsReady ?? null,
  };
  const form = useDraftForm({
    opening,
    validate: (next: EventFormValues) => validateEventForm(next, facts),
    fields: EVENT_FORM_FIELDS,
    fieldId,
  });
  const { values, errors, update } = form;
  const image = useImageUpload("event", (imagePath) => update({ imagePath }, "image_path"));
  const save = useSaveEvent();
  const result = useSchoolFormResult({
    form: {
      fields: EVENT_FORM_FIELDS,
      showServerError: form.showServerError,
      fieldOf: ({ field, code, index }) => enrollmentErrorField(field, code, index),
    },
    onClose,
    busy: save.isPending,
  });
  const isDirty = () => !sameEventContent(toSaveEventArgs(eventId, opening, started), toSaveEventArgs(eventId, values, started));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || image.isSending) return;
    result.reset();
    if (!form.check()) return;
    if (eventId && !isDirty()) {
      toast({ title: SCHOOLS_TEXTS.unchanged });
      onClose();
      return;
    }
    result.settle(await save.send(toSaveEventArgs(eventId, values, started)), (savedId) => {
      toast({ title: eventId ? TEXTS.saved : TEXTS.created });
      onClose();
      if (!eventId) onCreated?.(savedId);
    });
  };

  const textInput = (field: "title" | "location", required: boolean, maxLength: number) => (
    <div className={cn(FIELD_BLOCK, "md:col-span-2")}>
      <Label htmlFor={fieldId(field)}>{TEXTS[field]}</Label>
      <Input
        id={fieldId(field)}
        value={values[field]}
        onChange={(event) => update({ [field]: event.target.value }, field)}
        maxLength={maxLength}
        autoComplete="off"
        aria-required={required || undefined}
        className={cn(INPUT, invalidBorder(!!errors[field]))}
        {...fieldA11yProps(fieldId(field), { error: errors[field] })}
      />
      <FieldMessages id={fieldId(field)} error={errors[field]} />
    </div>
  );
  const dateInput = (field: "starts_at" | "ends_at", key: "startDate" | "endDate", required: boolean) => (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={fieldId(field)}>{TEXTS[key]}</Label>
      <Input
        id={fieldId(field)}
        type="date"
        value={values[key]}
        onChange={(event) => update({ [key]: event.target.value }, field)}
        aria-required={required || undefined}
        className={cn(INPUT, invalidBorder(!!errors[field]))}
        {...fieldA11yProps(fieldId(field), { error: errors[field] })}
      />
      <FieldMessages id={fieldId(field)} error={errors[field]} />
    </div>
  );
  // A recusa do servidor sobre o início ou o término fica na data: mudar o horário também a tira.
  const timeInput = (field: "start_time" | "end_time", key: "startTime" | "endTime", required: boolean) => (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={fieldId(field)}>{TEXTS[key]}</Label>
      <TimeInput
        id={fieldId(field)}
        value={values[key]}
        onValueChange={(time) => update({ [key]: time }, [field, field === "start_time" ? "starts_at" : "ends_at"])}
        placeholder={TEXTS.timePlaceholder}
        aria-required={required || undefined}
        className={cn(INPUT, invalidBorder(!!errors[field]))}
        {...fieldA11yProps(fieldId(field), { error: errors[field] })}
      />
      <FieldMessages id={fieldId(field)} error={errors[field]} />
    </div>
  );

  return (
    <FormDialog
      title={TITLES[mode.kind]}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: eventId ? TEXTS.save : TEXTS.create,
        busyLabel: eventId ? SCHOOLS_TEXTS.saving : TEXTS.creating,
        busy: save.isPending,
        disabled: image.isSending,
        errorCount: form.errorCount,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty,
      }}
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-6">
        <FormTopAlert message={result.topMessage} />
        {(mode.kind === "duplicate" || started) && (
          <Alert role="note">
            <Info className="h-4 w-4" aria-hidden="true" />
            <AlertDescription className="break-words">
              {mode.kind === "duplicate" ? TEXTS.copyOf(opening.title) : TEXTS.started}
            </AlertDescription>
          </Alert>
        )}
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.requiredNote}</p>

        <div className="grid gap-4 md:grid-cols-2">
          {textInput("title", true, 120)}
          {started ? (
            <>
              <ReadOnlyValue label={TEXTS.start} value={`${formatIsoDateBr(values.startDate)} ${values.startTime}`} />
              <ReadOnlyValue label={TEXTS.location} value={values.location || SCHOOLS_TEXTS.notInformed} />
            </>
          ) : (
            <>
              {dateInput("starts_at", "startDate", true)}
              {timeInput("start_time", "startTime", true)}
            </>
          )}
          {dateInput("ends_at", "endDate", false)}
          {timeInput("end_time", "endTime", false)}
          {!started && textInput("location", false, 200)}
          <div className={cn(FIELD_BLOCK, "md:col-span-2")}>
            <Label htmlFor={fieldId("description")}>{TEXTS.description}</Label>
            <Textarea
              id={fieldId("description")}
              value={values.description}
              onChange={(event) => update({ description: event.target.value }, "description")}
              rows={5}
              maxLength={5000}
              aria-required="true"
              className={cn("text-base md:text-sm", invalidBorder(!!errors.description))}
              {...fieldA11yProps(fieldId("description"), { error: errors.description })}
            />
            <FieldMessages id={fieldId("description")} error={errors.description} />
          </div>
        </div>

        <ImageField
          id={fieldId("image_path")}
          label={TEXTS.image}
          path={values.imagePath}
          upload={image}
          onRemove={() => update({ imagePath: "" }, "image_path")}
          error={errors.image_path}
        />

        {started ? (
          <ReadOnlyValue label={RECEIPT_PREFIX_TEXTS.label} value={values.receiptPrefix || SCHOOLS_TEXTS.notInformed} />
        ) : (
          <>
            <ReceiptPrefixField
              id={fieldId("receipt_prefix")}
              value={values.receiptPrefix}
              onChange={(receiptPrefix) => update({ receiptPrefix }, "receipt_prefix")}
              error={errors.receipt_prefix}
            />
            <Separator />
            <fieldset className="min-w-0">
              <legend className={LEGEND}>{ENROLLMENT_TEXTS.eventGroup}</legend>
              <EnrollmentConfigFields
                values={values.enrollment}
                errors={errors}
                context={eventEnrollmentContext(values, facts)}
                fieldId={fieldId}
                onChange={(changes, field) => update({ enrollment: { ...values.enrollment, ...changes } }, field)}
                isEditing={mode.kind === "edit"}
              />
            </fieldset>
          </>
        )}
      </form>
    </FormDialog>
  );
}
