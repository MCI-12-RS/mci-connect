import { useId, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/form/FormDialog";
import { ReceiptPrefixField } from "@/components/form/ReceiptPrefixField";
import { ImageField } from "@/components/images/ImageField";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FieldHint } from "@/components/members/FormFieldParts";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import { ColorField } from "@/components/schools/ColorField";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { LessonListEditor } from "@/components/schools/LessonListEditor";
import { SchoolMultiSelect } from "@/components/schools/SchoolSelect";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useImageUpload } from "@/hooks/use-image-upload";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useSaveSchool } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import type { SchoolDetailRow } from "@/lib/schools/fields";
import {
  emptySchoolForm,
  SCHOOL_FORM_FIELDS,
  sameSchoolContent,
  schoolFormFromRow,
  toSaveSchoolArgs,
  validateSchoolForm,
  type SchoolFormField,
} from "@/lib/schools/school-form";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.schoolForm;
const COLOR_HINT_ID = "school-colors-hint";
const fieldId = (field: SchoolFormField) => `school-${field}`;

interface SchoolFormProps {
  /** A escola em edição; `null`: "Nova escola". */
  school: SchoolDetailRow | null;
  onClose: () => void;
  /** Depois de criar, a tela abre a escola nova. */
  onCreated?: (schoolId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O formulário da escola (T3): uma gravação só, pela `save_school`. Nada vem preenchido na criação (GER-01). */
export function SchoolForm({ school, onClose, onCreated, onCloseAutoFocus }: SchoolFormProps) {
  const formId = `${useId()}-school`;
  const { toast } = useToast();
  const [opening] = useState(() =>
    school ? schoolFormFromRow(school, () => crypto.randomUUID()) : emptySchoolForm(() => crypto.randomUUID()),
  );
  const form = useDraftForm({ opening, validate: validateSchoolForm, fields: SCHOOL_FORM_FIELDS, fieldId });
  const { values, errors, update } = form;
  const image = useImageUpload("school", (imagePath) => update({ imagePath }, "image_path"));
  const save = useSaveSchool();
  const result = useSchoolFormResult({
    form: { fields: SCHOOL_FORM_FIELDS, showServerError: form.showServerError },
    onClose,
    busy: save.isPending,
  });
  const schoolId = school?.id ?? null;
  const isDirty = () => !sameSchoolContent(toSaveSchoolArgs(schoolId, opening), toSaveSchoolArgs(schoolId, values));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || image.isSending) return;
    result.reset();
    if (!form.check()) return;
    if (school && !isDirty()) {
      toast({ title: SCHOOLS_TEXTS.unchanged });
      onClose();
      return;
    }
    result.settle(await save.send(toSaveSchoolArgs(schoolId, values)), (savedId) => {
      toast({ title: school ? TEXTS.saved : TEXTS.created });
      onClose();
      if (!school) onCreated?.(savedId);
    });
  };

  return (
    <FormDialog
      title={school ? TEXTS.editTitle : TEXTS.createTitle}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit,
        busyLabel: SCHOOLS_TEXTS.saving,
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
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.requiredNote}</p>

        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("name")}>{TEXTS.name}</Label>
          <Input
            id={fieldId("name")}
            value={values.name}
            onChange={(event) => update({ name: event.target.value }, "name")}
            placeholder={TEXTS.namePlaceholder}
            maxLength={120}
            autoComplete="off"
            aria-required="true"
            className={`h-11 md:h-10 ${invalidBorder(!!errors.name) ?? ""}`}
            {...fieldA11yProps(fieldId("name"), { error: errors.name })}
          />
          <FieldMessages id={fieldId("name")} error={errors.name} />
        </div>

        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("description")}>{TEXTS.description}</Label>
          <Textarea
            id={fieldId("description")}
            value={values.description}
            onChange={(event) => update({ description: event.target.value }, "description")}
            maxLength={2000}
            className="min-h-24 text-base md:text-sm"
            {...fieldA11yProps(fieldId("description"), { error: errors.description })}
          />
          <FieldMessages id={fieldId("description")} error={errors.description} />
        </div>

        <ImageField
          id={fieldId("image_path")}
          label={TEXTS.image}
          path={values.imagePath}
          upload={image}
          onRemove={() => update({ imagePath: "" }, "image_path")}
          error={errors.image_path}
        />

        <div className="space-y-2">
          <div className="grid gap-4 md:grid-cols-2">
            <ColorField
              id={fieldId("primary_color")}
              label={TEXTS.primaryColor}
              value={values.primaryColor}
              onChange={(primaryColor) => update({ primaryColor }, "primary_color")}
              error={errors.primary_color}
              hintId={COLOR_HINT_ID}
            />
            <ColorField
              id={fieldId("secondary_color")}
              label={TEXTS.secondaryColor}
              value={values.secondaryColor}
              onChange={(secondaryColor) => update({ secondaryColor }, "secondary_color")}
              error={errors.secondary_color}
              hintId={COLOR_HINT_ID}
            />
          </div>
          <FieldHint id={COLOR_HINT_ID}>{TEXTS.colorHint}</FieldHint>
        </div>

        <ReceiptPrefixField
          id={fieldId("receipt_prefix")}
          value={values.receiptPrefix}
          onChange={(receiptPrefix) => update({ receiptPrefix }, "receipt_prefix")}
          error={errors.receipt_prefix}
        />

        <LessonListEditor
          firstId={fieldId("lessons")}
          lessons={values.lessons}
          onChange={(lessons) => update({ lessons }, "lessons")}
          error={errors.lessons}
          isEditing={!!school}
        />

        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("prerequisites")}>{TEXTS.prerequisites}</Label>
          <SchoolMultiSelect
            inputId={fieldId("prerequisites")}
            value={values.prerequisites}
            onChange={(prerequisites) => update({ prerequisites }, "prerequisites")}
            excludeId={schoolId}
            placeholder={TEXTS.prerequisitesPlaceholder}
            {...fieldA11yProps(fieldId("prerequisites"), { error: errors.prerequisites })}
          />
          <FieldMessages id={fieldId("prerequisites")} error={errors.prerequisites} />
        </div>
      </form>
    </FormDialog>
  );
}
