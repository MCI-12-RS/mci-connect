import { Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import { ChargeFields } from "@/components/enrollment/ChargeFields";
import { PriceListFields, type EnrollmentPartProps } from "@/components/enrollment/PriceListFields";
import { RadioChoice } from "@/components/form/RadioChoice";
import { SwitchField } from "@/components/form/SwitchField";
import { FieldMessages } from "@/components/members/FieldMessages";
import { fieldA11yProps } from "@/lib/a11y";
import { chargesAnything, PRICE_FIELDS, type EnrollmentField, type EnrollmentValues, type Gender } from "@/lib/enrollment/config";
import { ENROLLMENT_TEXTS as TEXTS } from "@/lib/enrollment/texts";
import { cn } from "@/lib/utils";

const INPUT = "h-11 md:h-10";
const ALL = "all";
const GENDERS: readonly { value: Gender | typeof ALL; label: string }[] = [
  { value: ALL, label: TEXTS.genders.all },
  { value: "M", label: TEXTS.genders.M },
  { value: "F", label: TEXTS.genders.F },
];
const PRICING: readonly { value: EnrollmentValues["pricing"]; label: string }[] = [
  { value: "free", label: TEXTS.pricingOptions.free },
  { value: "paid", label: TEXTS.pricingOptions.paid },
];

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  error?: string;
  onChange: (value: string) => void;
}

/** Um número inteiro opcional: só dígitos, com o teclado numérico. */
function NumberField({ id, label, value, maxLength, error, onChange }: NumberFieldProps) {
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
        className={cn(INPUT, invalidBorder(!!error))}
        {...fieldA11yProps(id, { error, hint: TEXTS.noLimit })}
      />
      <FieldMessages id={id} error={error} hint={TEXTS.noLimit} />
    </div>
  );
}

interface EnrollmentConfigFieldsProps extends EnrollmentPartProps {
  /** Já há configuração gravada: as mudanças valem para as próximas inscrições. */
  isEditing: boolean;
}

/** O bloco "Inscrição" (T6, PAD-EE-A; INS-01, INS-04), o mesmo na turma e no evento. */
export function EnrollmentConfigFields({ isEditing, ...part }: EnrollmentConfigFieldsProps) {
  const { values, errors, context, fieldId, onChange } = part;
  const text = (field: EnrollmentField, change: (value: string) => Partial<EnrollmentValues>) => ({
    id: fieldId(field),
    error: errors[field],
    onChange: (value: string) => onChange(change(value), field),
  });
  const deadlineId = fieldId("deadline");
  const deadlineHint = TEXTS.deadlineHint[context.kind];
  return (
    <div className="space-y-4">
      {isEditing && (
        <Alert role="note">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{TEXTS.changesNotice}</AlertDescription>
        </Alert>
      )}
      <h3 className="font-sans text-sm font-semibold">{TEXTS.who}</h3>
      <RadioChoice
        id={fieldId("gender")}
        label={TEXTS.gender}
        options={GENDERS}
        value={values.gender || ALL}
        onChange={(gender) => onChange({ gender: gender === ALL ? "" : gender }, "gender")}
        error={errors.gender}
      />
      <div className="grid grid-cols-2 gap-4">
        <NumberField label={TEXTS.minAge} value={values.minAge} maxLength={3} {...text("min_age", (minAge) => ({ minAge }))} />
        <NumberField label={TEXTS.maxAge} value={values.maxAge} maxLength={3} {...text("max_age", (maxAge) => ({ maxAge }))} />
      </div>
      <SwitchField
        id={fieldId("accepts_guests")}
        label={TEXTS.acceptsGuests}
        hint={TEXTS.acceptsGuestsHint}
        checked={values.acceptsGuests}
        onChange={(acceptsGuests) => onChange({ acceptsGuests }, "accepts_guests")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={TEXTS.capacity} value={values.capacity} maxLength={6} {...text("capacity", (capacity) => ({ capacity }))} />
        <div className={FIELD_BLOCK}>
          <Label htmlFor={deadlineId}>{TEXTS.deadline}</Label>
          <Input
            id={deadlineId}
            type="date"
            value={values.deadline}
            onChange={(event) => onChange({ deadline: event.target.value }, "deadline")}
            className={cn(INPUT, invalidBorder(!!errors.deadline))}
            {...fieldA11yProps(deadlineId, { error: errors.deadline, hint: deadlineHint })}
          />
          <FieldMessages id={deadlineId} error={errors.deadline} hint={deadlineHint} />
        </div>
      </div>
      <RadioChoice
        id={`${fieldId("prices")}-mode`}
        label={TEXTS.pricing}
        options={PRICING}
        value={values.pricing}
        onChange={(pricing) => onChange({ pricing }, PRICE_FIELDS)}
      />
      {values.pricing === "paid" && <PriceListFields {...part} />}
      {chargesAnything(values) && <ChargeFields values={values} errors={errors} fieldId={fieldId} onChange={onChange} />}
    </div>
  );
}
