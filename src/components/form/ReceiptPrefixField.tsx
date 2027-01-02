import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_BLOCK, invalidBorder } from "@/components/cells/cell-form-ui";
import { FieldMessages } from "@/components/members/FieldMessages";
import { fieldA11yProps } from "@/lib/a11y";
import { RECEIPT_PREFIX_TEXTS as TEXTS } from "@/lib/enrollment/receipt-prefix";
import { cn } from "@/lib/utils";

interface ReceiptPrefixFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

/** "Prefixo do comprovante" da escola e do evento (T3, T12). */
export function ReceiptPrefixField({ id, value, onChange, error }: ReceiptPrefixFieldProps) {
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{TEXTS.label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        maxLength={5}
        autoComplete="off"
        autoCapitalize="characters"
        className={cn("h-11 max-w-40 md:h-10", invalidBorder(!!error))}
        {...fieldA11yProps(id, { error, hint: TEXTS.hint })}
      />
      <FieldMessages id={id} error={error} hint={TEXTS.hint} />
    </div>
  );
}
