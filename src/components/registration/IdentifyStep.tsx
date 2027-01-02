import { useId, type FormEvent, type ReactNode } from "react";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FIELD_BLOCK, invalidBorder } from "@/components/members/member-form-ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useSlowPending } from "@/hooks/use-slow-pending";
import { fieldA11yProps } from "@/lib/a11y";
import { applyMask, maskCpf } from "@/lib/masks";
import { birthDateBounds } from "@/lib/members/birth-date";
import { birthDateError, cpfProblem } from "@/lib/registration/person-form";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import { cn } from "@/lib/utils";
import { ActionAlert, FlowStep, SubmitFooter } from "./FlowStep";

const TEXTS = REGISTRATION_TEXTS.identify;

export interface Identity {
  /** Como foi digitado, com a máscara. */
  cpf: string;
  /** "aaaa-mm-dd". */
  birthDate: string;
}

type IdentityField = "cpf" | "birthDate";
const FIELDS: readonly IdentityField[] = ["cpf", "birthDate"];

interface IdentifyStepProps {
  /** "Consultar inscrição": só a consulta, fora dos passos. */
  checkOnly: boolean;
  today: string;
  initial: Identity;
  busy: boolean;
  locked: boolean;
  failure: string | null;
  /** Por que a pessoa voltou para cá (a credencial venceu). */
  notice: string | null;
  onBack: () => void;
  /** Devolve os erros do servidor nos campos. */
  onSubmit: (identity: Identity) => Promise<{ field: IdentityField; message: string } | null>;
  children?: ReactNode;
}

/** "Quem é você?" (T14, INS-25): CPF e nascimento, que nunca vão para a URL nem para o armazenamento. */
export function IdentifyStep({ checkOnly, today, initial, busy, locked, failure, notice, onBack, onSubmit, children }: IdentifyStepProps) {
  const formId = useId();
  const fieldId = (field: IdentityField) => `identify-${field}`;
  const slow = useSlowPending(busy);
  const form = useDraftForm<Identity, IdentityField>({
    opening: initial,
    fields: FIELDS,
    fieldId,
    validate: (values) => {
      const cpf = cpfProblem(values.cpf);
      const birthDate = birthDateError(values.birthDate, today);
      return { ...(cpf ? { cpf } : {}), ...(birthDate ? { birthDate } : {}) };
    },
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || locked || !form.check()) return;
    const refused = await onSubmit(form.values);
    if (refused) form.showServerError(refused.field, refused.message);
  };

  return (
    <FlowStep
      title={checkOnly ? TEXTS.checkTitle : TEXTS.title}
      progress={checkOnly ? undefined : { step: 1, total: 3 }}
      onBack={onBack}
      footer={
        <SubmitFooter
          formId={formId}
          label={REGISTRATION_TEXTS.continue}
          busyLabel={TEXTS.checking}
          busy={busy}
          disabled={locked}
          errorCount={form.errorCount}
          failure={failure}
          slowText={slow ? REGISTRATION_TEXTS.loading : null}
        />
      }
    >
      {notice && <ActionAlert>{notice}</ActionAlert>}
      <p className="text-muted-foreground">{checkOnly ? TEXTS.checkHint : TEXTS.hint}</p>
      <form id={formId} onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("cpf")}>{TEXTS.cpf}</Label>
          <Input
            id={fieldId("cpf")}
            value={form.values.cpf}
            onChange={(event) => {
              const input = event.target;
              const masked = applyMask(input.value, input.selectionStart ?? input.value.length, maskCpf);
              if (masked.value !== input.value) {
                input.value = masked.value;
                input.setSelectionRange(masked.caret, masked.caret);
              }
              form.update({ cpf: masked.value }, "cpf");
            }}
            inputMode="numeric"
            autoComplete="off"
            aria-required
            className={cn("h-11 text-base", invalidBorder(!!form.errors.cpf))}
            {...fieldA11yProps(fieldId("cpf"), { error: form.errors.cpf })}
          />
          <FieldMessages id={fieldId("cpf")} error={form.errors.cpf} />
        </div>
        <div className={FIELD_BLOCK}>
          <Label htmlFor={fieldId("birthDate")}>{TEXTS.birthDate}</Label>
          <Input
            id={fieldId("birthDate")}
            type="date"
            {...birthDateBounds(today)}
            value={form.values.birthDate}
            onChange={(event) => form.update({ birthDate: event.target.value }, "birthDate")}
            autoComplete="bday"
            aria-required
            className={cn("h-11 text-base", invalidBorder(!!form.errors.birthDate))}
            {...fieldA11yProps(fieldId("birthDate"), { error: form.errors.birthDate })}
          />
          <FieldMessages id={fieldId("birthDate")} error={form.errors.birthDate} />
        </div>
        {children}
      </form>
    </FlowStep>
  );
}
