import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Info, Link2 } from "lucide-react";
import { CopyLinkDialog } from "@/components/enrollment/CopyLinkDialog";
import { FormDialog } from "@/components/form/FormDialog";
import { PersonSearch } from "@/components/registrants/PersonSearch";
import { OtherPersonFields } from "@/components/registration/PersonFields";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useCopyRegistrationLink } from "@/hooks/use-copy-registration-link";
import { useLockout } from "@/hooks/use-lockout";
import { usePersonForm } from "@/hooks/use-person-form";
import { useRegistrationSubmit } from "@/hooks/use-registration-submit";
import { useToast } from "@/hooks/use-toast";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { DELETION_TEXTS } from "@/lib/deletion/texts";
import { priceLine } from "@/lib/enrollment/price";
import type { TargetSummary } from "@/lib/enrollment/target";
import { refreshAfterRegistrationWrite } from "@/lib/query-refresh";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";
import { EMPTY_PERSON, type PickedOption } from "@/lib/registration/person-form";
import { OTHER_CONSENT_VERSION, REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { RegistrationSituation } from "@/lib/registration/types";
import { SCHOOL_DIALOG_TEXTS } from "@/lib/schools/texts";
import type { RegistrationTarget } from "@/services/registration/public";

const TEXTS = REGISTRANTS_TEXTS.register;

type PersonSource = "existing" | "new";

interface RegisterPersonDialogProps {
  target: RegistrationTarget;
  summary: TargetSummary;
  today: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O que custa e até quando a vaga espera. O professor só sabe que a turma é paga (ESC-16, UX-EE-50). */
function PaymentNotice({ summary, today }: Pick<RegisterPersonDialogProps, "summary" | "today">) {
  const { price, isPaid, lastDay } = summary;
  if (!price && !isPaid) return null;
  return (
    <Alert role="note">
      <Info className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="space-y-1">
        {price ? (
          <p>
            {TEXTS.amount}: <span className="font-medium">{priceLine(price, today)}</span>
          </p>
        ) : (
          <p>{TEXTS.paidClass}</p>
        )}
        {price && isPaid && lastDay && <p>{TEXTS.hold(formatIsoDateBr(lastDay))}</p>}
      </AlertDescription>
    </Alert>
  );
}

const doneText = ({ enrollment_step: step }: RegistrationSituation): string => {
  if (step === "awaiting_approval") return TEXTS.awaitingApproval;
  return step === "pending" ? TEXTS.pending : TEXTS.done;
};

/**
 * Inscrever pessoa (T17, INS-28), pelo gestor ou pelo professor da turma: alguém já cadastrado ou uma pessoa
 * nova, com os mesmos campos de "Outra pessoa". Com valor, termina no link para a pessoa pagar.
 */
export function RegisterPersonDialog({ target, summary, today, onClose, onCloseAutoFocus }: RegisterPersonDialogProps) {
  const formId = useId();
  const searchId = `${formId}-search`;
  const { toast } = useToast();
  const [source, setSource] = useState<PersonSource>("existing");
  const [person, setPerson] = useState<PickedOption | null>(null);
  const [personError, setPersonError] = useState<string | null>(null);
  const form = usePersonForm({ mode: "other", today, idPrefix: `${formId}-person` });
  const [topMessage, setTopMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [unpaidName, setUnpaidName] = useState<string | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  // Um por inscrição: a nova tentativa repete o mesmo e não cria outra (INS-14).
  const registrationId = useRef(crypto.randomUUID());
  const submit = useRegistrationSubmit();
  const queryClient = useQueryClient();
  const { lockedMinutes, lock } = useLockout();
  const link = useCopyRegistrationLink(target.kind, target.id);

  const busy = submit.isPending;
  useEffect(() => {
    if (failure && !busy) primaryRef.current?.focus();
  }, [failure, busy]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || lockedMinutes !== null) return;
    setTopMessage(null);
    setFailure(null);
    if (source === "existing" && !person) {
      setPersonError(TEXTS.choose);
      // Depois do render: a busca já tem o erro ligado a ela, para o leitor de tela ler junto.
      requestAnimationFrame(() => document.getElementById(searchId)?.focus());
      return;
    }
    if (source === "new" && !form.check()) return;
    const name = source === "existing" ? (person?.label ?? "") : form.values.name.trim();
    const outcome = await submit
      .mutateAsync({
        registrationId: registrationId.current,
        target,
        channel: "staff",
        ...(source === "existing" ? { memberId: person?.id } : { person: form.payload(), consentVersion: OTHER_CONSENT_VERSION }),
      })
      .catch(() => ({ kind: "try_again" as const }));
    // As vagas podem ter acabado, ou o envio sem resposta foi gravado: a lista atrás do diálogo confere.
    if (outcome.kind === "refused" || outcome.kind === "try_again") void refreshAfterRegistrationWrite(queryClient);
    switch (outcome.kind) {
      case "ok":
        if (outcome.data.status === "pending_payment") {
          setUnpaidName(name);
          return;
        }
        toast({ title: doneText(outcome.data) });
        onClose();
        return;
      case "forbidden":
        toast({ variant: "destructive", title: DELETION_TEXTS.permissionDenied });
        onClose();
        return;
      case "gate":
        onClose();
        return;
      case "locked":
        lock(outcome.minutes);
        return;
      case "refused":
        if (outcome.code === "attempt_already_used") registrationId.current = crypto.randomUUID();
        if (source === "existing" || !form.showRefusal(outcome)) setTopMessage(outcome.message);
        return;
      case "not_found":
        setTopMessage(REGISTRATION_TEXTS.page.notFound);
        return;
      default:
        setFailure(REGISTRATION_TEXTS.failure.save);
    }
  };

  const choosePerson = (chosen: PickedOption) => {
    setPerson(chosen);
    setPersonError(null);
  };

  if (unpaidName !== null) {
    return (
      <>
        <FormDialog title={TEXTS.paymentTitle} texts={SCHOOL_DIALOG_TEXTS} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}>
          <div className="space-y-4">
            <p role="status" className="font-medium">
              {TEXTS.missingPayment}
            </p>
            <p className="break-words text-sm">{TEXTS.sendLink(unpaidName)}</p>
            <Button type="button" className="h-11 w-full sm:w-auto" onClick={() => void link.copy()}>
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {TEXTS.copyLink}
            </Button>
          </div>
        </FormDialog>
        {link.failedUrl && <CopyLinkDialog url={link.failedUrl} onClose={link.dismiss} />}
      </>
    );
  }

  const changed = Object.entries(EMPTY_PERSON).some(([field, empty]) => form.values[field as keyof typeof EMPTY_PERSON] !== empty);
  return (
    <FormDialog
      title={TEXTS.title}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit,
        busyLabel: TEXTS.busy,
        busy,
        disabled: lockedMinutes !== null,
        errorCount: source === "new" ? form.errorCount : Number(personError !== null),
        failure: lockedMinutes === null ? failure : REGISTRATION_TEXTS.locked(lockedMinutes),
        primaryRef,
        isDirty: () => person !== null || changed,
      }}
    >
      <form id={formId} noValidate autoComplete="off" onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
        <FormTopAlert message={topMessage} />
        <PaymentNotice summary={summary} today={today} />
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{TEXTS.who}</legend>
          <RadioGroup
            value={source}
            onValueChange={(next) => {
              setSource(next === "new" ? "new" : "existing");
              setTopMessage(null);
              setPersonError(null);
            }}
            disabled={busy}
            className="grid gap-2 sm:grid-cols-2"
          >
            {(["existing", "new"] as const).map((option) => (
              <Label
                key={option}
                htmlFor={`${formId}-${option}`}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 font-normal"
              >
                <RadioGroupItem id={`${formId}-${option}`} value={option} />
                {option === "existing" ? TEXTS.existing : TEXTS.fresh}
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
        {source === "existing" ? (
          <PersonSearch target={target} searchId={searchId} value={person} onChange={choosePerson} disabled={busy} error={personError} />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{REGISTRATION_TEXTS.person.requiredNote}</p>
            <OtherPersonFields form={form} acceptsGuests={summary.acceptsGuests} />
          </>
        )}
      </form>
    </FormDialog>
  );
}
