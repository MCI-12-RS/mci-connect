import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import { CurrencyInput } from "@/components/form/CurrencyInput";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FieldHint } from "@/components/members/FormFieldParts";
import { describedBy, fieldA11yProps } from "@/lib/a11y";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import {
  newPrice,
  PRICE_FIELDS,
  pricesEndEarly,
  previewPrice,
  type EnrollmentContext,
  type EnrollmentErrors,
  type EnrollmentField,
  type EnrollmentValues,
  type PriceDraft,
} from "@/lib/enrollment/config";
import { amountText, ENROLLMENT_TEXTS as TEXTS } from "@/lib/enrollment/texts";
import { MAX_PRICES } from "@/lib/registrations/price-rule";
import { cn } from "@/lib/utils";

const INPUT = "h-11 md:h-10";

/** "10/04": a prévia não repete o ano. */
const shortDate = (date: string): string => formatIsoDateBr(date).slice(0, 5);

/** O que a página pública diz hoje (INS-04), sem salvar. */
function PricePreviewLine({ values, context }: { values: EnrollmentValues; context: EnrollmentContext }) {
  const preview = previewPrice(values, context);
  if (!preview) return null;
  let text: string = TEXTS.closedToday;
  if (preview.kind === "price") {
    const { amount, until, next_amount } = preview.price;
    text = TEXTS.currentPrice(amountText(amount), until && shortDate(until), next_amount === null ? null : amountText(next_amount));
  }
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">{TEXTS.preview}</span> <span className="font-medium">{text}</span>
    </p>
  );
}

export interface EnrollmentPartProps {
  values: EnrollmentValues;
  errors: EnrollmentErrors;
  context: EnrollmentContext;
  fieldId: (field: EnrollmentField) => string;
  onChange: (changes: Partial<EnrollmentValues>, field: EnrollmentField | readonly EnrollmentField[]) => void;
}

/** A lista de valores por data de "Pago" (T6, INS-04): de 1 a 10, com o erro na própria linha. */
export function PriceListFields({ values, errors, context, fieldId, onChange }: EnrollmentPartProps) {
  const { prices } = values;
  const listId = fieldId("prices");
  const untilHintId = `${listId}-until-hint`;
  const endsEarly = pricesEndEarly(values, context);

  const change = (index: number, changes: Partial<PriceDraft>, field: EnrollmentField) =>
    onChange({ prices: prices.map((price, i) => (i === index ? { ...price, ...changes } : price)) }, [field, "prices"]);
  const add = () => {
    onChange({ prices: [...prices, newPrice()] }, "prices");
    // O campo novo só existe depois do render.
    requestAnimationFrame(() => document.getElementById(fieldId(`price_amount_${prices.length}`))?.focus());
  };
  const remove = (index: number) => {
    // Os erros são por posição: a lista inteira é conferida de novo.
    onChange({ prices: prices.filter((_, i) => i !== index) }, PRICE_FIELDS);
    requestAnimationFrame(() => document.getElementById(fieldId(`price_amount_${Math.max(0, index - 1)}`))?.focus());
  };

  return (
    <div className="space-y-4">
      {context.paymentsReady === false && (
        // A recusa de salvar com valor traz o foco para cá (UX-EE-13).
        <Alert
          id={listId}
          tabIndex={-1}
          role={errors.prices ? "alert" : "note"}
          variant={errors.prices ? "destructive" : "default"}
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="text-foreground">{TEXTS.paymentsNotReady}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-3" role="group" aria-label={TEXTS.prices}>
        {prices.map((price, index) => {
          const amountField: EnrollmentField = `price_amount_${index}`;
          const untilField: EnrollmentField = `price_until_${index}`;
          const saved = price.until !== "" && context.savedUntil.includes(price.until);
          const past = saved && !!context.today && price.until < context.today ? TEXTS.alreadyPast : undefined;
          const untilProps = fieldA11yProps(fieldId(untilField), { error: errors[untilField], hint: past });
          return (
            <fieldset key={price.key} className="min-w-0 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">{TEXTS.priceGroup(index + 1)}</legend>
              <div className="flex flex-wrap items-start gap-3">
                <div className={cn(FIELD_BLOCK, "min-w-32 flex-1")}>
                  <Label htmlFor={fieldId(amountField)}>{TEXTS.amount}</Label>
                  <CurrencyInput
                    id={fieldId(amountField)}
                    value={price.amount}
                    onValueChange={(amount) => change(index, { amount }, amountField)}
                    className={cn(INPUT, invalidBorder(!!errors[amountField]))}
                    {...fieldA11yProps(fieldId(amountField), { error: errors[amountField] })}
                  />
                  <FieldMessages id={fieldId(amountField)} error={errors[amountField]} />
                </div>
                <div className={cn(FIELD_BLOCK, "min-w-36 flex-1")}>
                  <Label htmlFor={fieldId(untilField)}>{TEXTS.until}</Label>
                  <Input
                    id={fieldId(untilField)}
                    type="date"
                    value={price.until}
                    onChange={(event) => change(index, { until: event.target.value }, untilField)}
                    className={cn(INPUT, invalidBorder(!!errors[untilField]))}
                    {...untilProps}
                    aria-describedby={describedBy(untilProps["aria-describedby"], untilHintId)}
                  />
                  <FieldMessages id={fieldId(untilField)} error={errors[untilField]} hint={past} />
                </div>
                {prices.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 shrink-0 self-start sm:mt-5"
                    aria-label={TEXTS.removePrice(index + 1)}
                    onClick={() => remove(index)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </fieldset>
          );
        })}
        <FieldHint id={untilHintId}>{TEXTS.untilHint}</FieldHint>
        {context.paymentsReady !== false && errors.prices && (
          <div id={listId} tabIndex={-1} className="focus:outline-none">
            <FieldMessages id={listId} error={errors.prices} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" className="h-11 md:h-10" disabled={prices.length >= MAX_PRICES} onClick={add}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {TEXTS.addPrice}
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {TEXTS.priceCount(prices.length, MAX_PRICES)}
          </span>
        </div>
      </div>
      <PricePreviewLine values={values} context={context} />
      {endsEarly && (
        <Alert role="status">
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{TEXTS.endsEarly(formatIsoDateBr(endsEarly))}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
