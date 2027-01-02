import { forwardRef } from "react";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/form/CurrencyInput";
import { FieldError, FieldHint } from "@/components/members/FormFieldParts";
import { describedBy } from "@/lib/a11y";
import { OFFERING_TEXTS, REPORT_FORM_TEXTS } from "@/lib/cell-reports/texts";

interface OfferingInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}

/**
 * A oferta em reais (E2.11, P101, UXD-9): os dígitos entram pelos centavos,
 * com o teclado numérico e "R$" fixo; o colado é lido como número pt-BR. Vazio
 * não é zero.
 */
export const OfferingInput = forwardRef<HTMLInputElement, OfferingInputProps>(({ value, onChange, error, disabled }, ref) => {
  return (
    <div className="min-w-0 space-y-2 md:w-1/2">
      <Label htmlFor="report-offering">
        {OFFERING_TEXTS.label}
        {REPORT_FORM_TEXTS.required}
      </Label>
      <FieldHint id="report-offering-hint">{OFFERING_TEXTS.hint}</FieldHint>
      <CurrencyInput
        id="report-offering"
        ref={ref}
        enterKeyHint="next"
        placeholder={OFFERING_TEXTS.placeholder}
        value={value}
        onValueChange={onChange}
        required
        disabled={disabled}
        className={error && "border-destructive"}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(error && "report-offering-error", "report-offering-hint")}
      />
      {error && <FieldError id="report-offering-error">{error}</FieldError>}
    </div>
  );
});
OfferingInput.displayName = "OfferingInput";
