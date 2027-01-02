import { useId, useMemo, useState, type FormEvent } from "react";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import { FormDialog } from "@/components/form/FormDialog";
import { FieldMessages } from "@/components/members/FieldMessages";
import { ReadOnlyValue } from "@/components/members/FormFieldParts";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { SchoolSelect } from "@/components/schools/SchoolSelect";
import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useMemberCertifications } from "@/hooks/use-member-schools";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import { usePersonOptions } from "@/hooks/use-person-options";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useGrantCertification } from "@/hooks/use-school-writes";
import type { SchoolOptionRow } from "@/hooks/use-schools";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import {
  CERTIFICATION_MIN_DATE,
  CERTIFICATION_NOTES_MAX,
  GRANT_FIELDS,
  toGrantPersonOption,
  toGrantRequest,
  toGrantSchoolOption,
  validateGrant,
  type GrantField,
  type GrantForm,
  type NamedRef,
} from "@/lib/schools/certifications";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.grantCertification;
const fieldId = (field: GrantField) => `grant-${field}`;
/** O rótulo de um campo travado, sem o asterisco de obrigatório. */
const lockedLabel = (label: string) => label.replace(" *", "");

interface PersonSelectProps {
  schoolId: string | null;
  value: NamedRef | null;
  onChange: (person: NamedRef | null) => void;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** A pessoa que recebe a certificação: qualquer membro da igreja, também o inativo, e quem está Em Consolidação, menos quem concede. */
function PersonSelect({ schoolId, value, onChange, ...props }: PersonSelectProps) {
  const search = useSelectSearch();
  const query = usePersonOptions({ purpose: "certification", search: search.term, schoolId, enabled: search.isMenuOpen });
  const pagination = useOptionsPagination(query, toGrantPersonOption);
  return (
    <PaginatedSelect
      {...props}
      inputId={fieldId("member_id")}
      search={search}
      pagination={pagination}
      value={value ? { value: value.id, label: value.name } : null}
      onChange={(option) => onChange(option ? { id: option.value, name: option.label } : null)}
      placeholder={TEXTS.personPlaceholder}
      noResultsLabel={SCHOOLS_TEXTS.classForm.noPeople}
      aria-required
    />
  );
}

interface GrantCertificationFormProps {
  /** Aberto pelo cadastro: a pessoa travada. */
  person?: NamedRef;
  /** Aberto pela página da escola: a escola travada. */
  school?: NamedRef;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** "Conceder certificação" (T13, ESC-27): grava na hora, pela `grant_certification`. */
export function GrantCertificationForm({ person, school, onClose, onCloseAutoFocus }: GrantCertificationFormProps) {
  const formId = `${useId()}-grant`;
  const { toast } = useToast();
  const today = useServerWeeks().data?.today ?? null;
  const [opening] = useState<GrantForm>({ person: person ?? null, school: school ?? null, completedOn: "", notes: "" });
  const form = useDraftForm<GrantForm, GrantField>({
    opening,
    validate: (values) => validateGrant(values, today),
    fields: GRANT_FIELDS,
    fieldId,
  });
  const { values, errors, update } = form;
  const certifications = useMemberCertifications(values.person?.id ?? null);
  // Memorizada: as opções do seletor são refeitas quando ela muda.
  const schoolOption = useMemo(() => {
    const completed = new Set((certifications.data ?? []).flatMap((row) => (row.school_id ? [row.school_id] : [])));
    return (option: SchoolOptionRow) => toGrantSchoolOption(option, completed);
  }, [certifications.data]);
  const grant = useGrantCertification();
  const result = useSchoolFormResult({
    // Um campo travado não recebe foco: a recusa dele vai para o topo.
    form: {
      fields: GRANT_FIELDS.filter((field) => !(field === "member_id" && person) && !(field === "school_id" && school)),
      showServerError: form.showServerError,
    },
    onClose,
    busy: grant.isPending,
  });
  const isDirty = () =>
    values.person?.id !== opening.person?.id ||
    values.school?.id !== opening.school?.id ||
    values.completedOn !== "" ||
    values.notes.trim() !== "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // O portal não isola os eventos do React: aberto do cadastro, o envio subiria até o formulário do membro.
    event.stopPropagation();
    if (grant.isPending) return;
    result.reset();
    if (!form.check()) return;
    result.settle(await grant.send(toGrantRequest(values)), () => {
      toast({ title: TEXTS.done });
      onClose();
    });
  };

  return (
    <FormDialog
      title={TEXTS.title}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit,
        busyLabel: TEXTS.busy,
        busy: grant.isPending,
        disabled: false,
        errorCount: form.errorCount,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty,
      }}
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-6">
        <FormTopAlert message={result.topMessage} />
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.requiredNote}</p>

        {person ? (
          <ReadOnlyValue label={lockedLabel(TEXTS.person)} value={person.name} />
        ) : (
          <div className={FIELD_BLOCK}>
            <Label htmlFor={fieldId("member_id")}>{TEXTS.person}</Label>
            <PersonSelect
              schoolId={values.school?.id ?? null}
              value={values.person}
              onChange={(chosen) => update({ person: chosen }, "member_id")}
              {...fieldA11yProps(fieldId("member_id"), { error: errors.member_id })}
            />
            <FieldMessages id={fieldId("member_id")} error={errors.member_id} />
          </div>
        )}

        {school ? (
          <ReadOnlyValue label={lockedLabel(TEXTS.school)} value={school.name} />
        ) : (
          <div className={FIELD_BLOCK}>
            <Label htmlFor={fieldId("school_id")}>{TEXTS.school}</Label>
            <SchoolSelect
              inputId={fieldId("school_id")}
              value={values.school}
              onChange={(chosen) => update({ school: chosen ? { id: chosen.id ?? "", name: chosen.name ?? "" } : null }, "school_id")}
              option={schoolOption}
              placeholder={TEXTS.schoolPlaceholder}
              aria-required
              {...fieldA11yProps(fieldId("school_id"), { error: errors.school_id })}
            />
            <FieldMessages id={fieldId("school_id")} error={errors.school_id} />
          </div>
        )}

        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("completed_on")}>{TEXTS.completedOn}</Label>
          <Input
            id={fieldId("completed_on")}
            type="date"
            value={values.completedOn}
            min={CERTIFICATION_MIN_DATE}
            max={today ?? undefined}
            onChange={(event) => update({ completedOn: event.target.value }, "completed_on")}
            aria-required="true"
            className={`h-11 md:h-10 md:max-w-xs ${invalidBorder(!!errors.completed_on) ?? ""}`}
            {...fieldA11yProps(fieldId("completed_on"), { error: errors.completed_on })}
          />
          <FieldMessages id={fieldId("completed_on")} error={errors.completed_on} />
        </div>

        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("notes")}>{TEXTS.notes}</Label>
          <Textarea
            id={fieldId("notes")}
            value={values.notes}
            onChange={(event) => update({ notes: event.target.value }, "notes")}
            maxLength={CERTIFICATION_NOTES_MAX}
            placeholder={TEXTS.notesPlaceholder}
            className="min-h-24 text-base md:text-sm"
            {...fieldA11yProps(fieldId("notes"), { error: errors.notes, hint: TEXTS.notesHint })}
          />
          <FieldMessages id={fieldId("notes")} error={errors.notes} hint={TEXTS.notesHint} />
        </div>
      </form>
    </FormDialog>
  );
}
