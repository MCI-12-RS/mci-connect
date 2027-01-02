import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FIELD_BLOCK } from "@/components/cells/cell-form-ui";
import { fieldA11yProps } from "@/lib/a11y";
import { cn } from "@/lib/utils";

interface RadioChoiceProps<T extends string> {
  /** O id do grupo; a primeira opção recebe o foco do erro. */
  id: string;
  label: string;
  options: readonly { value: T; label: string }[];
  /** Vazio: nada escolhido. */
  value: T | "";
  onChange: (value: T) => void;
  error?: string;
  hint?: string;
}

/** Uma escolha única com opções de 44 px lado a lado. Vazia, nenhuma vem marcada (GER-01). */
export function RadioChoice<T extends string>({ id, label, options, value, onChange, error, hint }: RadioChoiceProps<T>) {
  return (
    <div className={FIELD_BLOCK}>
      <p id={`${id}-label`} className="text-sm font-medium leading-none">
        {label}
      </p>
      <RadioGroup
        value={value}
        onValueChange={(raw) => {
          const next = options.find((option) => option.value === raw);
          if (next) onChange(next.value);
        }}
        aria-labelledby={`${id}-label`}
        {...fieldA11yProps(id, { error, hint })}
        className="flex flex-wrap gap-2"
      >
        {options.map((option, index) => (
          <Label
            key={option.value}
            htmlFor={index === 0 ? id : `${id}-${option.value}`}
            className={cn(
              "flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 font-normal",
              value === option.value && "border-primary",
              error && "border-destructive",
            )}
          >
            <RadioGroupItem id={index === 0 ? id : `${id}-${option.value}`} value={option.value} />
            {option.label}
          </Label>
        ))}
      </RadioGroup>
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
}
