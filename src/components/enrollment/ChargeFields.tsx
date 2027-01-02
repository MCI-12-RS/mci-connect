import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import type { EnrollmentPartProps } from "@/components/enrollment/PriceListFields";
import { CurrencyInput } from "@/components/form/CurrencyInput";
import { RadioChoice } from "@/components/form/RadioChoice";
import { FieldMessages } from "@/components/members/FieldMessages";
import { fieldA11yProps } from "@/lib/a11y";
import type { FeeMode, PaymentMethod } from "@/lib/enrollment/config";
import { ENROLLMENT_TEXTS as TEXTS } from "@/lib/enrollment/texts";
import { cn } from "@/lib/utils";

const INPUT = "h-11 md:h-10";
const METHODS: readonly PaymentMethod[] = ["pix", "credit_card"];
const FEE_MODES: readonly { value: FeeMode; label: string }[] = [
  { value: "add", label: TEXTS.feeModes.add },
  { value: "absorb", label: TEXTS.feeModes.absorb },
];
const INSTALLMENTS = Array.from({ length: 12 }, (_, index) => index + 1);

/** Meios, parcelas e taxa (T6): só com algum valor maior que zero, e sem nada marcado antes. */
export function ChargeFields({ values, errors, fieldId, onChange }: Omit<EnrollmentPartProps, "context">) {
  const methodsId = fieldId("methods");
  const maxId = fieldId("max_installments");
  const aboveId = fieldId("installments_above");
  const toggle = (method: PaymentMethod, checked: boolean) =>
    onChange({ methods: checked ? [...values.methods, method] : values.methods.filter((item) => item !== method) }, "methods");
  return (
    <div className="space-y-4">
      <div className={FIELD_BLOCK} role="group" aria-labelledby={`${methodsId}-label`}>
        <p id={`${methodsId}-label`} className="text-sm font-medium leading-none">
          {TEXTS.methods}
        </p>
        <div className="flex flex-wrap gap-2">
          {METHODS.map((method, index) => {
            const id = index === 0 ? methodsId : `${methodsId}-${method}`;
            return (
              <Label
                key={method}
                htmlFor={id}
                className={cn(
                  "flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 font-normal",
                  invalidBorder(!!errors.methods),
                )}
              >
                <Checkbox
                  id={id}
                  className="h-5 w-5"
                  checked={values.methods.includes(method)}
                  onCheckedChange={(checked) => toggle(method, checked === true)}
                  {...fieldA11yProps(methodsId, { error: errors.methods })}
                />
                {TEXTS.methodOptions[method]}
              </Label>
            );
          })}
        </div>
        <FieldMessages id={methodsId} error={errors.methods} />
      </div>

      {values.methods.includes("credit_card") && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className={FIELD_BLOCK}>
            <Label htmlFor={maxId}>{TEXTS.maxInstallments}</Label>
            <Select value={values.maxInstallments} onValueChange={(maxInstallments) => onChange({ maxInstallments }, "max_installments")}>
              <SelectTrigger
                id={maxId}
                className={cn(INPUT, invalidBorder(!!errors.max_installments))}
                {...fieldA11yProps(maxId, { error: errors.max_installments })}
              >
                <SelectValue placeholder={TEXTS.maxInstallmentsPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {INSTALLMENTS.map((count) => (
                  <SelectItem key={count} value={String(count)}>
                    {TEXTS.installments(count)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldMessages id={maxId} error={errors.max_installments} />
          </div>
          {Number(values.maxInstallments) > 1 && (
            <div className={FIELD_BLOCK}>
              <Label htmlFor={aboveId}>{TEXTS.installmentsAbove}</Label>
              <CurrencyInput
                id={aboveId}
                value={values.installmentsAbove}
                onValueChange={(installmentsAbove) => onChange({ installmentsAbove }, "installments_above")}
                className={cn(INPUT, invalidBorder(!!errors.installments_above))}
                {...fieldA11yProps(aboveId, { error: errors.installments_above })}
              />
              <FieldMessages id={aboveId} error={errors.installments_above} />
            </div>
          )}
        </div>
      )}

      <RadioChoice
        id={fieldId("fee_mode")}
        label={TEXTS.feeMode}
        options={FEE_MODES}
        value={values.feeMode}
        onChange={(feeMode) => onChange({ feeMode }, "fee_mode")}
        error={errors.fee_mode}
      />
    </div>
  );
}
