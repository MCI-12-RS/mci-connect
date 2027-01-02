import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Info, Pencil } from "lucide-react";
import { FieldMessages } from "@/components/members/FieldMessages";
import { invalidBorder } from "@/components/members/member-form-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useSlowPending } from "@/hooks/use-slow-pending";
import { fieldA11yProps } from "@/lib/a11y";
import { priceLine } from "@/lib/enrollment/price";
import { targetFullName } from "@/lib/registration/labels";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { RegistrationPage } from "@/lib/registration/types";
import { cn } from "@/lib/utils";
import { FlowStep, SubmitFooter } from "./FlowStep";

const TEXTS = REGISTRATION_TEXTS.review;

interface ReviewStepProps {
  page: RegistrationPage;
  rows: readonly { label: string; value: string }[];
  /** "Editar dados", sem perder nada; ausente quando o cadastro não aparece. */
  onEdit?: () => void;
  onBack: () => void;
  onConfirm: () => void;
  busy: boolean;
  failure: string | null;
  /** O bloqueio por muitas tentativas: o botão espera. */
  locked?: boolean;
  /** Sem login: o aceite do uso dos dados é obrigatório (INS-25). */
  askConsent?: boolean;
  children?: ReactNode;
}

/** Revisão (T14): os dados, o valor de hoje e o próximo, os avisos e a confirmação. */
export function ReviewStep({ page, rows, onEdit, onBack, onConfirm, busy, failure, locked = false, askConsent = false, children }: ReviewStepProps) {
  const formId = useId();
  const consentId = `${formId}-consent`;
  const [accepted, setAccepted] = useState(false);
  const [missingConsent, setMissingConsent] = useState(false);
  const slow = useSlowPending(busy);
  const { details } = page;
  const paid = (details?.price?.amount ?? 0) > 0;
  const error = missingConsent && !accepted ? TEXTS.consentRequired : null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || locked) return;
    if (askConsent && !accepted) {
      setMissingConsent(true);
      document.getElementById(consentId)?.focus();
      return;
    }
    onConfirm();
  };

  return (
    <FlowStep
      title={TEXTS.title}
      progress={{ step: 3, total: 3 }}
      onBack={busy ? undefined : onBack}
      footer={
        <SubmitFooter
          formId={formId}
          label={paid ? TEXTS.toPayment : TEXTS.confirm}
          busyLabel={TEXTS.sending}
          busy={busy}
          disabled={locked}
          failure={failure}
          slowText={slow ? TEXTS.slow : null}
        />
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-5">
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <p className="break-words font-semibold">{targetFullName(page)}</p>
          <dl className="space-y-3 text-sm">
            {rows.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words text-base">{value}</dd>
              </div>
            ))}
            {details?.price && (
              <div>
                <dt className="text-muted-foreground">{TEXTS.amount}</dt>
                <dd className="text-base font-semibold" data-testid="review-price">{priceLine(details.price, page.today)}</dd>
              </div>
            )}
          </dl>
          {onEdit && (
            <Button type="button" variant="outline" className="h-11 w-full" disabled={busy} onClick={onEdit}>
              <Pencil aria-hidden="true" />
              {TEXTS.edit}
            </Button>
          )}
        </section>
        {(details?.enrollment_mode === "approval" || paid) && (
          <ul className="space-y-2 text-sm">
            {[details?.enrollment_mode === "approval" ? TEXTS.approval : null, paid ? TEXTS.hold : null].map(
              (notice) =>
                notice && (
                  <li key={notice} className="flex items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{notice}</span>
                  </li>
                ),
            )}
          </ul>
        )}
        {askConsent && (
          <div className="space-y-2">
            <Label htmlFor={consentId} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 font-normal leading-normal">
              <Checkbox
                id={consentId}
                checked={accepted}
                onCheckedChange={(checked) => setAccepted(checked === true)}
                disabled={busy}
                aria-required
                className={cn("mt-0.5", invalidBorder(!!error))}
                {...fieldA11yProps(consentId, { error })}
              />
              {TEXTS.consent}
            </Label>
            <FieldMessages id={consentId} error={error} />
          </div>
        )}
        {children}
      </form>
    </FlowStep>
  );
}
