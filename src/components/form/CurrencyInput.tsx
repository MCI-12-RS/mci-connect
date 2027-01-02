import { forwardRef, type ClipboardEvent, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/input";
import { maskTypedOffering, readPastedOffering } from "@/lib/cell-reports/offering";
import { cn } from "@/lib/utils";

interface CurrencyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  /** O texto mostrado ("1.234,56"), ou vazio. */
  value: string;
  onValueChange: (value: string) => void;
}

/**
 * Um valor em reais (E2.11, P101; T6 de Escolas e Eventos): os dígitos entram pelos centavos, com o
 * teclado numérico e "R$" fixo; o colado é lido como número pt-BR. Vazio não é zero.
 */
export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(({ value, onValueChange, className, ...props }, ref) => {
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const read = readPastedOffering(event.clipboardData.getData("text"));
    event.preventDefault();
    if (read !== null) onValueChange(read);
  };
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        R$
      </span>
      <Input
        ref={ref}
        autoComplete="off"
        placeholder="0,00"
        {...props}
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(event) => onValueChange(maskTypedOffering(event.target.value))}
        onPaste={onPaste}
        className={cn("pl-10", className)}
      />
    </div>
  );
});
CurrencyInput.displayName = "CurrencyInput";
