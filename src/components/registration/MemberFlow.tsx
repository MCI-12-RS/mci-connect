import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useLockout } from "@/hooks/use-lockout";
import { useMember } from "@/hooks/use-member";
import { useRegistrationReceipt } from "@/hooks/use-my-registrations";
import { usePersonForm } from "@/hooks/use-person-form";
import { useRegistrationSubmit } from "@/hooks/use-registration-submit";
import { ownDataMode } from "@/lib/access/access";
import { closedText, isActiveRegistration, selfProblem } from "@/lib/registration/labels";
import { ownPersonValues } from "@/lib/registration/own-data";
import type { RegistrationAudience, RegistrationStep } from "@/lib/registration/paths";
import { reviewRows, type PersonPayload } from "@/lib/registration/person-form";
import { OTHER_CONSENT_VERSION, REGISTRATION_TEXTS as TEXTS } from "@/lib/registration/texts";
import type { RegistrationPage, RegistrationSituation } from "@/lib/registration/types";
import { cn } from "@/lib/utils";
import { FlowStep, SubmitFooter } from "./FlowStep";
import { MessageStep } from "./MessageStep";
import { OwnDataStep } from "./OwnDataStep";
import { OtherPersonFields } from "./PersonFields";
import { ReviewStep } from "./ReviewStep";
import { SituationStep } from "./SituationStep";

interface MemberFlowProps {
  page: RegistrationPage;
  step: RegistrationStep;
  who: RegistrationAudience;
  goTo: (step: RegistrationStep | null, options?: { replace?: boolean; who?: RegistrationAudience }) => void;
  onBack: () => void;
}

interface Result {
  who: RegistrationAudience;
  registration: RegistrationSituation;
  personName: string | null;
}

/** Envia a inscrição; `onRefused` devolve `true` se mostrou a recusa no campo. */
type Send = (
  request: { memberName: string | null; person?: PersonPayload },
  onRefused: (refusal: { code: string; message: string; fields: string[] }) => boolean,
) => Promise<void>;

/** A inscrição com login (T14): para quem, os dados, a Revisão e a conclusão. */
export function MemberFlow({ page, step, who, goTo, onBack }: MemberFlowProps) {
  const { access } = useAuth();
  const canEdit = ownDataMode(access) === "edit";
  const memberId = access?.member_id ?? null;
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Cada inscrição feita começa outra, com um id novo.
  const registrationIds = useRef({ me: crypto.randomUUID(), other: crypto.randomUUID() });
  const { lockedMinutes, lock } = useLockout();
  const submit = useRegistrationSubmit();

  const closed = closedText(page);
  const meProblem = memberId && page.self ? selfProblem(page.self, canEdit) : TEXTS.own.incomplete;
  // A releitura depois de uma recusa não tira da tela o passo já aberto, nem o que foi digitado nele.
  const entered = useRef({ any: false, me: false });
  if (!closed) entered.current.any = true;
  if (!meProblem) entered.current.me = true;
  const shownFailure = lockedMinutes === null ? failure : TEXTS.locked(lockedMinutes);

  const shown = result?.who === who ? result : null;
  const ownRegistration = who === "me" ? (page.self?.registration ?? null) : null;
  const registration = shown?.registration ?? ownRegistration;
  const receipt = useRegistrationReceipt(step === "done" && registration?.receipt_number ? registration.id : null);

  // "Conclusão" sem inscrição (recarregada depois de inscrever outra pessoa): volta à página.
  const nothingDone = step === "done" && !registration;
  useEffect(() => {
    if (nothingDone) goTo(null, { replace: true });
  }, [nothingDone, goTo]);

  // A própria inscrição que já existe vem antes do formulário (INS-27): inclusive a deste envio, se ele ficou
  // sem resposta e foi gravado, e ao voltar depois de concluir.
  const recorded = who === "me" && (step === "data" || step === "review") && isActiveRegistration(registration) ? registration : null;
  useEffect(() => {
    if (!recorded) return;
    if (recorded.id === registrationIds.current.me) {
      registrationIds.current.me = crypto.randomUUID();
      setResult({ who: "me", registration: recorded, personName: null });
    }
    goTo("done", { replace: true });
  }, [recorded, goTo]);

  // A falha é daquele envio: some ao sair da Revisão ou trocar a pessoa.
  useEffect(() => setFailure(null), [step, who]);

  const send: Send = async (request, onRefused) => {
    setFailure(null);
    const outcome = await submit
      .mutateAsync({
        registrationId: registrationIds.current[who],
        target: { kind: page.kind, id: page.id },
        channel: who === "me" ? "self" : "other",
        ...(request.person ? { person: request.person, consentVersion: OTHER_CONSENT_VERSION } : {}),
      })
      .catch(() => ({ kind: "try_again" as const }));
    switch (outcome.kind) {
      case "ok":
        registrationIds.current[who] = crypto.randomUUID();
        setResult({ who, registration: outcome.data, personName: request.memberName });
        return goTo("done", { replace: true });
      case "locked":
        return lock(outcome.minutes);
      case "refused":
        if (outcome.code === "attempt_already_used") {
          registrationIds.current[who] = crypto.randomUUID();
          return setFailure(TEXTS.failure.attemptUsed);
        }
        return onRefused(outcome) ? undefined : setFailure(outcome.message);
      case "gate":
        return;
      case "not_found":
        return setFailure(TEXTS.page.notFound);
      default:
        return setFailure(TEXTS.failure.unconfirmed);
    }
  };

  if (step === "done") {
    if (!registration) return null;
    return (
      <SituationStep
        key={registration.id}
        page={page}
        registration={registration}
        receipt={{ receipt: receipt.data ?? null, isLoading: receipt.isLoading, retry: () => void receipt.refetch() }}
        personName={shown?.personName ?? null}
        justCreated={shown !== null}
        showReceipt
        onRestart={who === "me" && !closed && !meProblem ? () => goTo("data", { who: "me" }) : undefined}
        another={
          shown && !closed
            ? {
                label: TEXTS.page.registerOther,
                onClick: () => {
                  setResult(null);
                  goTo("data", { who: "other" });
                },
              }
            : undefined
        }
        onBack={onBack}
        signedIn
      />
    );
  }

  if (closed && !entered.current.any) return <MessageStep title={TEXTS.blockedTitle} message={closed} onBack={onBack} />;

  const shared = { page, step, goTo, onBack, busy: submit.isPending, failure: shownFailure, locked: lockedMinutes !== null, send };
  return (
    <>
      {/* Sempre montado: voltar a "Para quem" não perde o que foi preenchido. */}
      <OtherPersonSteps {...shared} active={who === "other" && step !== "who"} />
      {step === "who" && (
        <WhoStep who={meProblem ? "other" : who} meProblem={meProblem} onBack={onBack} onContinue={(next) => goTo("data", { who: next })} />
      )}
      {who === "me" &&
        step !== "who" &&
        ((meProblem && !entered.current.me) || !memberId ? (
          <MessageStep title={TEXTS.blockedTitle} message={meProblem ?? TEXTS.own.incomplete} onBack={onBack}>
            <Button type="button" className="h-11 w-full" onClick={() => goTo("data", { who: "other", replace: true })}>
              {TEXTS.page.registerOther}
            </Button>
          </MessageStep>
        ) : (
          <OwnSteps {...shared} memberId={memberId} canEdit={canEdit} />
        ))}
    </>
  );
}

interface WhoStepProps {
  who: RegistrationAudience;
  /** Por que não dá para se inscrever: "Para mim" fica desabilitado, com o motivo. */
  meProblem: string | null;
  onBack: () => void;
  onContinue: (who: RegistrationAudience) => void;
}

/** "Para quem é a inscrição?" */
export function WhoStep({ who, meProblem, onBack, onContinue }: WhoStepProps) {
  const id = useId();
  const [value, setValue] = useState<RegistrationAudience>(who);
  const option = (key: RegistrationAudience, label: string, problem: string | null = null) => (
    <div>
      <Label
        htmlFor={`${id}-${key}`}
        className={cn("flex min-h-12 items-center gap-3 rounded-md border px-3 text-base font-normal", problem ? "text-muted-foreground" : "cursor-pointer")}
      >
        <RadioGroupItem id={`${id}-${key}`} value={key} disabled={problem !== null} aria-describedby={problem ? `${id}-${key}-reason` : undefined} />
        {label}
      </Label>
      {problem && (
        <p id={`${id}-${key}-reason`} className="mt-2 text-sm">
          {problem}
        </p>
      )}
    </div>
  );
  return (
    <FlowStep
      title={TEXTS.who.title}
      progress={{ step: 1, total: 3 }}
      onBack={onBack}
      footer={
        <Button type="button" className="h-11 w-full" onClick={() => onContinue(value)}>
          {TEXTS.continue}
        </Button>
      }
    >
      <RadioGroup aria-label={TEXTS.who.title} value={value} onValueChange={(next) => setValue(next === "other" ? "other" : "me")} className="space-y-1">
        {option("me", TEXTS.who.me, meProblem)}
        {option("other", TEXTS.who.other)}
      </RadioGroup>
    </FlowStep>
  );
}

interface StepsProps {
  page: RegistrationPage;
  step: RegistrationStep;
  goTo: MemberFlowProps["goTo"];
  onBack: () => void;
  busy: boolean;
  failure: string | null;
  locked: boolean;
  send: Send;
}

/** "Para mim": Meus dados e a Revisão, com o cadastro gravado. */
function OwnSteps({ page, step, goTo, onBack, busy, failure, locked, send, memberId, canEdit }: StepsProps & { memberId: string; canEdit: boolean }) {
  const member = useMember(memberId);
  const incomplete = (page.self?.missing.length ?? 0) > 0;

  if (step === "data") {
    return (
      <OwnDataStep memberId={memberId} today={page.today} canEdit={canEdit} incomplete={incomplete} onBack={onBack} onContinue={() => goTo("review", { who: "me" })} />
    );
  }
  if (!member.data) return <Skeleton className="h-64 w-full" aria-busy="true" />;
  return (
    <ReviewStep
      page={page}
      rows={reviewRows(ownPersonValues(member.data))}
      onEdit={() => goTo("data", { who: "me" })}
      onBack={onBack}
      onConfirm={() => void send({ memberName: member.data?.name ?? null }, () => false)}
      busy={busy}
      failure={failure}
      locked={locked}
    />
  );
}

/** "Para outra pessoa": os dados ficam nesta tela até o envio; fora dela, nada é guardado. */
function OtherPersonSteps({ page, step, goTo, onBack, busy, failure, locked, send, active }: StepsProps & { active: boolean }) {
  const formId = useId();
  const form = usePersonForm({ mode: "other", today: page.today, idPrefix: "other" });
  const emptyReview = active && step === "review" && form.values.cpf === "";
  useEffect(() => {
    if (emptyReview) goTo("data", { replace: true, who: "other" });
  }, [emptyReview, goTo]);

  if (!active || emptyReview) return null;
  if (step === "review") {
    return (
      <ReviewStep
        page={page}
        rows={reviewRows(form.values, { existingPerson: form.existingPerson })}
        onEdit={() => goTo("data", { who: "other" })}
        onBack={onBack}
        onConfirm={() =>
          void send({ memberName: form.values.name.trim(), person: form.payload() }, (refusal) => {
            if (!form.showRefusal(refusal)) return false;
            goTo("data", { who: "other" });
            return true;
          })
        }
        busy={busy}
        failure={failure}
        locked={locked}
      />
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (form.check()) goTo("review", { who: "other" });
  };
  return (
    <FlowStep
      title={TEXTS.person.otherTitle}
      progress={{ step: 2, total: 3 }}
      onBack={onBack}
      footer={<SubmitFooter formId={formId} label={TEXTS.continue} busyLabel={TEXTS.continue} busy={false} errorCount={form.errorCount} />}
    >
      <form id={formId} onSubmit={handleSubmit} noValidate autoComplete="off" className="space-y-4">
        <p className="text-sm text-muted-foreground">{TEXTS.person.requiredNote}</p>
        <OtherPersonFields form={form} acceptsGuests={page.details?.accepts_guests ?? false} />
      </form>
    </FlowStep>
  );
}
