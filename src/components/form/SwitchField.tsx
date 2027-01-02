import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FieldHint } from "@/components/members/FormFieldParts";
import { describedBy } from "@/lib/a11y";

interface SwitchFieldProps {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Liga e desliga, com o rótulo na área do toque. */
export function SwitchField({ id, label, hint, checked, onChange }: SwitchFieldProps) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Label htmlFor={id} className="flex min-h-11 flex-1 cursor-pointer items-center">
          {label}
        </Label>
        <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={describedBy(hint && `${id}-hint`)} />
      </div>
      {hint && <FieldHint id={`${id}-hint`}>{hint}</FieldHint>}
    </div>
  );
}
