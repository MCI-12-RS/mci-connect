import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/members/FormFieldParts";
import { describedBy } from "@/lib/a11y";
import { isHexColor } from "@/lib/schools/school-form";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.schoolForm;

interface ColorFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hintId: string;
}

/**
 * Uma cor da escola (T3, ESC-37): a amostra abre o seletor nativo e anda junto com o código. Sem
 * cor, a amostra é tracejada (o seletor nativo não tem valor vazio, e ela nunca aparece preta), e
 * nada é gravado até a pessoa escolher.
 */
export function ColorField({ id, label, value, onChange, error, hintId }: ColorFieldProps) {
  const color = isHexColor(value) ? value.trim() : null;
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "relative h-11 w-11 shrink-0 overflow-hidden rounded-md border-2 focus-within:ring-2 focus-within:ring-ring md:h-10 md:w-10",
            color ? "border-border" : "border-dashed border-muted-foreground",
          )}
          style={color ? { backgroundColor: color } : undefined}
          data-testid={`${id}-swatch`}
        >
          <input
            type="color"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label={TEXTS.pickColor(label)}
            value={color ?? "#ffffff"}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={TEXTS.colorPlaceholder}
          maxLength={7}
          autoComplete="off"
          spellCheck={false}
          className={cn("h-11 md:h-10", error && "border-destructive")}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(error && `${id}-error`, hintId)}
        />
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 md:h-10 md:w-10"
            aria-label={TEXTS.clearColor(label)}
            onClick={() => {
              onChange("");
              document.getElementById(id)?.focus();
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
