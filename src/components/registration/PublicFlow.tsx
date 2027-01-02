import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type MutableRefObject, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLockout } from "@/hooks/use-lockout";
import { usePersonForm } from "@/hooks/use-person-form";
import { useTurnstile } from "@/hooks/use-turnstile";
import { loginPathWithNext } from "@/lib/auth/next-path";
import { normalizeDigits } from "@/lib/members/identifiers";
import { clearCredential, readCredential, saveCredential } from "@/lib/registration/credential";
import { closedText, isActiveRegistration } from "@/lib/registration/labels";
import type { RegistrationFailure } from "@/lib/registration/outcome";
import { registrationPath, type RegistrationStep } from "@/lib/registration/paths";
import { EMPTY_PERSON, reviewRows } from "@/lib/registration/person-form";
import { PUBLIC_CONSENT_VERSION, REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { Receipt, RegistrationPage, RegistrationReason, RegistrationSituation } from "@/lib/registration/types";
import { fetchPublicStatus, identifyPublic, submitPublic, type RegistrationTarget } from "@/services/registration/public";
import { FlowStep, SubmitFooter } from "./FlowStep";
import { IdentifyStep, type Identity } from "./IdentifyStep";
import { MessageStep } from "./MessageStep";
import { FirstTimeFields } from "./PersonFields";
import { ReviewStep } from "./ReviewStep";
import { SituationStep } from "./SituationStep";

const TEXTS = REGISTRATION_TEXTS;
const NO_IDENTITY: Identity = { cpf: "", birthDate: "" };

/** Quem foi identificado, pela credencial desta turma ou evento. */
interface PublicSession {
  credential: string;
  /** Já tem cadastro: nenhum dado é pedido, e só o primeiro nome aparece. */
  known: boolean;
  firstName: string | null;
  registration: RegistrationSituation | null;
  blocked: RegistrationReason | null;
  /** Acabou de se inscrever. */
  justCreated: boolean;
  /** O nome digitado por quem não tinha cadastro, para o comprovante. */
  typedName: string | null;
}

interface PublicFlowProps {
  page: RegistrationPage;
  step: RegistrationStep;
  goTo: (step: RegistrationStep | null, options?: { replace?: boolean }) => void;
  onBack: () => void;
  /** "Consultar inscrição" com login: sem "Entrar com a minha conta". */
  signedIn: boolean;
  /** Relê a página: as vagas e a situação podem ter mudado. */
  onSubmitted: () => void;
}

const identityKey = ({ cpf, birthDate }: Identity) => `${normalizeDigits(cpf) ?? ""}:${birthDate}`;

/** A inscrição sem login (T14, INS-25) e "Consultar inscrição". */
export function PublicFlow({ page, step, goTo, onBack, signedIn, onSubmitted }: PublicFlowProps) {
  const target: RegistrationTarget = { kind: page.kind, id: page.id };
  const turnstile = useTurnstile();
  const { lockedMinutes, lock } = useLockout();
  const [identity, setIdentity] = useState<Identity>(NO_IDENTITY);
  const [session, setSession] = useState<PublicSession | null>(null);
  const [restoring, setRestoring] = useState(() => readCredential(page.kind, page.id) !== null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const registrationId = useRef(crypto.randomUUID());
  /** O passo em que a página foi aberta. */
  const openedAt = useRef(step);
  const receipt = usePublicReceipt(target, session, () => {
    clearCredential(page.kind, page.id);
    setSession(null);
    setNotice(TEXTS.failure.checkExpired);
    goTo("check", { replace: true });
  });

  // Ao recarregar, a situação volta pela credencial: identificar de novo contaria no limite (INS-25).
  const { kind, id } = page;
  useEffect(() => {
    const credential = readCredential(kind, id);
    if (!credential) return;
    let current = true;
    void fetchPublicStatus({ kind, id }, credential).then((outcome) => {
      if (!current) return;
      if (outcome.kind === "ok" && (outcome.data.registration || outcome.data.firstName)) {
        const { firstName, registration } = outcome.data;
        // "Consultar inscrição" aberta de novo pede de quem é, em vez de dizer só que não há inscrição.
        if (registration || openedAt.current !== "check") {
          setSession({ credential, known: true, firstName, registration, blocked: null, justCreated: false, typedName: null });
          setRestored(openedAt.current === "identify");
        }
      } else if (outcome.kind === "ok" || outcome.kind === "session_expired") clearCredential(kind, id);
      setRestoring(false);
    });
    return () => {
      current = false;
    };
  }, [kind, id]);

  // Sem a credencial, os passos seguintes não existem.
  const needsIdentity = !restoring && !session && step !== "identify" && step !== "check";
  useEffect(() => {
    if (needsIdentity) goTo("identify", { replace: true });
  }, [needsIdentity, goTo]);

  const skipIdentify = restored && step === "identify" && session !== null && !session.registration;
  useEffect(() => {
    if (!skipIdentify) return;
    setRestored(false);
    goTo("person", { replace: true });
  }, [skipIdentify, goTo]);

  // Voltar à conclusão depois de "Fazer nova inscrição": não há mais o que mostrar nela.
  const nothingDone = step === "done" && session !== null && !session.registration;
  useEffect(() => {
    if (nothingDone) goTo(null, { replace: true });
  }, [nothingDone, goTo]);

  const forget = () => {
    clearCredential(page.kind, page.id);
    setSession(null);
    setFailure(null);
    registrationId.current = crypto.randomUUID();
  };
  const startOver = () => {
    forget();
    setIdentity(NO_IDENTITY);
    setNotice(null);
    goTo("identify", { replace: true });
  };

  const showFailure = (outcome: RegistrationFailure, fallback: string) => {
    if (outcome.kind === "locked") lock(outcome.minutes);
    setFailure(outcome.kind === "locked" ? null : outcome.kind === "refused" ? outcome.message : outcome.kind === "challenge_failed" ? TEXTS.failure.challenge : fallback);
  };

  const identify: Parameters<typeof IdentifyStep>[0]["onSubmit"] = async (next) => {
    setBusy(true);
    setFailure(null);
    try {
      const challenge = await turnstile.getToken("identify");
      if (!challenge) {
        setFailure(TEXTS.failure.challenge);
        return null;
      }
      const outcome = await identifyPublic(target, { cpf: normalizeDigits(next.cpf) ?? "", birthDate: next.birthDate }, challenge);
      if (outcome.kind !== "ok") {
        if (outcome.kind === "refused") {
          const field = outcome.fields[0] === "birth_date" ? "birthDate" : outcome.fields[0] === "cpf" ? "cpf" : null;
          if (field) return { field, message: outcome.message };
        }
        showFailure(outcome, TEXTS.failure.check);
        return null;
      }
      const { token, ...person } = outcome.data;
      if (identityKey(next) !== identityKey(identity)) registrationId.current = crypto.randomUUID();
      setIdentity(next);
      setNotice(null);
      saveCredential(page.kind, page.id, token);
      setSession({ credential: token, ...person, justCreated: false, typedName: null });
      // A inscrição que já existe vem antes de tudo (INS-27); na consulta, também a falta dela.
      if (!person.registration && step !== "check") goTo("person");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const latestSession = useRef(session);
  latestSession.current = session;
  useEffect(
    () => () => {
      latestSession.current = null;
    },
    [],
  );
  /** Depois de uma recusa ou sem resposta: as vagas mudaram, ou a inscrição existe e a tela ainda não sabe. */
  const rereadSituation = (sentId: string, typedName: string | null) => {
    onSubmitted();
    const credential = session?.credential;
    if (!credential) return;
    void fetchPublicStatus(target, credential).then((outcome) => {
      const current = latestSession.current;
      if (outcome.kind !== "ok" || !outcome.data.registration || current?.credential !== credential || current.registration) return;
      const { firstName, registration } = outcome.data;
      // A inscrição antiga, de quem está fazendo uma nova, não toma o lugar do que está aberto.
      if (registration.id !== sentId && !isActiveRegistration(registration)) return;
      setSession({ ...current, firstName, registration, justCreated: registration.id === sentId, typedName });
      goTo("done", { replace: true });
    });
  };

  const challengeSlot = <div ref={turnstile.containerRef} className="flex justify-center empty:hidden" />;
  const lockedText = lockedMinutes === null ? null : TEXTS.locked(lockedMinutes);
  const shownFailure = lockedText ?? failure;
  const signInButton = (primary: boolean) =>
    !signedIn && (
      <Button asChild variant={primary ? "default" : "outline"} className="h-11 w-full">
        <Link to={loginPathWithNext(registrationPath(page.kind, page.id))}>{TEXTS.page.signIn}</Link>
      </Button>
    );

  if (!turnstile.available) {
    return (
      <MessageStep title={TEXTS.identify.checkTitle} message={TEXTS.unavailable} onBack={onBack}>
        {signInButton(true)}
      </MessageStep>
    );
  }
  if (restoring) return <Skeleton className="h-64 w-full" aria-busy="true" />;

  const closed = closedText(page);
  /** Com login, a inscrição nova é pela conta. */
  const startRegistration = () => goTo(signedIn ? "who" : "person");

  if (session?.registration) {
    return (
      <SituationStep
        key={session.registration.id}
        page={page}
        registration={session.registration}
        receipt={receipt}
        personName={session.typedName ?? session.firstName}
        receiptName={session.typedName ?? undefined}
        justCreated={session.justCreated}
        onRestart={
          closed || session.blocked
            ? undefined
            : () => {
                registrationId.current = crypto.randomUUID();
                setSession({ ...session, registration: null });
                startRegistration();
              }
        }
        another={
          session.justCreated
            ? { label: TEXTS.done.registerAnother, onClick: startOver }
            : {
                label: TEXTS.identify.checkAnother,
                onClick: () => {
                  forget();
                  setIdentity(NO_IDENTITY);
                  goTo("check", { replace: true });
                },
              }
        }
        onBack={onBack}
        signedIn={signedIn}
      />
    );
  }

  const identifyStep = (
    <IdentifyStep
      checkOnly={step === "check"}
      today={page.today}
      initial={identity}
      busy={busy}
      locked={lockedMinutes !== null}
      failure={shownFailure}
      notice={notice}
      onBack={onBack}
      onSubmit={identify}
    >
      {challengeSlot}
    </IdentifyStep>
  );

  if (step === "check" && session) {
    return (
      <MessageStep title={TEXTS.identify.checkTitle} message={TEXTS.none} onBack={onBack}>
        {!closed && (
          <Button type="button" className="h-11 w-full" onClick={startRegistration}>
            {TEXTS.page.register}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          onClick={() => {
            forget();
            setIdentity(NO_IDENTITY);
          }}
        >
          {TEXTS.identify.checkAnother}
        </Button>
      </MessageStep>
    );
  }

  return (
    <>
      {(!session || step === "identify" || step === "check") && identifyStep}
      {session && (
        <PublicPersonSteps
          // Outra pessoa, outro formulário; a mesma continua com o que preencheu, mesmo ao identificar de novo.
          key={identityKey(identity)}
          page={page}
          step={step}
          goTo={goTo}
          session={session}
          identity={identity}
          registrationId={registrationId}
          onBack={onBack}
          onSomeoneElse={startOver}
          signInButton={signInButton}
          challengeSlot={challengeSlot}
          getChallenge={() => turnstile.getToken("submit")}
          lockedText={lockedText}
          lock={lock}
          closed={closed}
          onExpired={() => {
            clearCredential(page.kind, page.id);
            setNotice(TEXTS.failure.expired);
            goTo("identify");
          }}
          onUncertain={rereadSituation}
          onDone={(result) => {
            setSession({ ...session, ...result, justCreated: true });
            goTo("done", { replace: true });
            onSubmitted();
          }}
        />
      )}
    </>
  );
}

/** O comprovante de quem foi identificado, pela credencial. */
function usePublicReceipt({ kind, id }: RegistrationTarget, session: PublicSession | null, onExpired: () => void) {
  const expired = useRef(onExpired);
  expired.current = onExpired;
  /** A resposta do comprovante deste número; sem ela, ainda está carregando. */
  const [answer, setAnswer] = useState<{ number: string; receipt: Receipt | null } | null>(null);
  const credential = session?.credential ?? null;
  const number = session?.registration?.receipt_number ?? null;
  const latest = useRef<string | null>(null);

  const load = useCallback(() => {
    setAnswer(null);
    latest.current = credential && number;
    if (!credential || !number) return;
    void fetchPublicStatus({ kind, id }, credential).then((outcome) => {
      if (latest.current !== number) return;
      setAnswer({ number, receipt: outcome.kind === "ok" ? outcome.data.receipt : null });
      // A credencial vale uma hora: depois dela, só identificando de novo.
      if (outcome.kind === "session_expired") expired.current();
    });
  }, [kind, id, credential, number]);

  useEffect(load, [load]);
  const settled = answer?.number === number ? answer : null;
  return { receipt: settled?.receipt ?? null, isLoading: number !== null && !settled, retry: load };
}

interface PublicPersonStepsProps {
  page: RegistrationPage;
  step: RegistrationStep;
  goTo: PublicFlowProps["goTo"];
  session: PublicSession;
  identity: Identity;
  registrationId: MutableRefObject<string>;
  onBack: () => void;
  onSomeoneElse: () => void;
  signInButton: (primary: boolean) => ReactNode;
  challengeSlot: ReactNode;
  getChallenge: () => Promise<string | null>;
  lockedText: string | null;
  lock: (minutes: number) => void;
  /** Ninguém se inscreve agora. */
  closed: string | null;
  onExpired: () => void;
  /** O envio foi recusado ou ficou sem resposta: relê a página e a situação. */
  onUncertain: (sentId: string, typedName: string | null) => void;
  onDone: (result: { firstName: string | null; registration: RegistrationSituation; typedName: string | null }) => void;
}

/** Depois da identificação: "Cadastro encontrado" ou "Primeira vez", e a Revisão. */
function PublicPersonSteps(props: PublicPersonStepsProps) {
  const { page, step, goTo, session, identity, registrationId, onBack, closed, lockedText } = props;
  const formId = useId();
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const form = usePersonForm({
    mode: "first_time",
    today: page.today,
    initial: { ...EMPTY_PERSON, cpf: identity.cpf, birth_date: identity.birthDate },
  });
  // A releitura depois de uma recusa não tira da tela o passo já aberto, nem o que foi digitado nele.
  const entered = useRef(false);
  if (!closed) entered.current = true;
  const reason = session.blocked?.message ?? (entered.current ? null : closed);

  // A falha é daquele envio: some ao sair da Revisão.
  useEffect(() => setFailure(null), [step]);

  // Ao recarregar na Revisão, os dados digitados não existem mais: volta para preenchê-los.
  const emptyReview = step === "review" && !session.known && !refused && form.values.name === "";
  useEffect(() => {
    if (emptyReview) goTo("person", { replace: true });
  }, [emptyReview, goTo]);

  const submit = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const challengeToken = await props.getChallenge();
      if (!challengeToken) return setFailure(TEXTS.failure.challenge);
      const sentId = registrationId.current;
      const typedName = session.known ? null : form.values.name.trim();
      const outcome = await submitPublic(
        { kind: page.kind, id: page.id },
        {
          registrationId: sentId,
          person: session.known ? null : form.payload(),
          consentVersion: PUBLIC_CONSENT_VERSION,
          challengeToken,
        },
        session.credential,
      );
      switch (outcome.kind) {
        case "ok":
          return props.onDone({ ...outcome.data, typedName });
        case "locked":
          return props.lock(outcome.minutes);
        case "session_expired":
          return props.onExpired();
        case "refused":
          // Data diferente, cadastro sem data e CPF de excluído: a mesma tela para os três (INS-25).
          if (outcome.code === "not_confirmed") return setRefused(true);
          props.onUncertain(sentId, typedName);
          if (outcome.code === "attempt_already_used") {
            registrationId.current = crypto.randomUUID();
            return setFailure(TEXTS.failure.attemptUsed);
          }
          // O aceite fica na Revisão, e não em "Seus dados".
          if (!session.known && !outcome.fields.includes("consent") && form.showRefusal(outcome)) return goTo("person");
          return setFailure(outcome.message);
        case "challenge_failed":
          return setFailure(TEXTS.failure.challenge);
        case "not_found":
          return setFailure(TEXTS.page.notFound);
        default:
          props.onUncertain(sentId, typedName);
          return setFailure(TEXTS.failure.unconfirmed);
      }
    } finally {
      setBusy(false);
    }
  };

  if (step !== "person" && step !== "review") return null;

  if (refused) {
    return (
      <MessageStep title={TEXTS.refused.title} message={TEXTS.refused.message}>
        {props.signInButton(true)}
        <Button type="button" variant="outline" className="h-11 w-full" onClick={props.onSomeoneElse}>
          {TEXTS.tryAgain}
        </Button>
      </MessageStep>
    );
  }

  // O motivo antes do formulário: nada é pedido a quem não pode se inscrever (INS-02, UX-EE-16).
  if (reason) {
    return (
      <MessageStep title={TEXTS.blockedTitle} message={reason} onBack={onBack}>
        {props.signInButton(false)}
      </MessageStep>
    );
  }

  if (step === "review") {
    return (
      <ReviewStep
        page={page}
        rows={session.known ? [{ label: TEXTS.review.person, value: session.firstName ?? TEXTS.review.existing }] : reviewRows(form.values)}
        onEdit={session.known ? undefined : () => goTo("person")}
        onBack={onBack}
        onConfirm={() => void submit()}
        busy={busy}
        failure={lockedText ?? failure}
        locked={lockedText !== null}
        askConsent
      >
        {props.challengeSlot}
      </ReviewStep>
    );
  }

  if (session.known) {
    return (
      <FlowStep
        title={session.firstName ? TEXTS.found.title(session.firstName) : TEXTS.found.untitled}
        progress={{ step: 2, total: 3 }}
        onBack={onBack}
        footer={
          <Button type="button" className="h-11 w-full" onClick={() => goTo("review")}>
            {TEXTS.continue}
          </Button>
        }
      >
        <p>{TEXTS.found.message}</p>
        <Button type="button" variant="outline" className="h-11 w-full" onClick={props.onSomeoneElse}>
          {TEXTS.found.someoneElse}
        </Button>
      </FlowStep>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (form.check()) goTo("review");
  };
  return (
    <FlowStep
      title={TEXTS.person.title}
      progress={{ step: 2, total: 3 }}
      onBack={onBack}
      footer={<SubmitFooter formId={formId} label={TEXTS.continue} busyLabel={TEXTS.continue} busy={false} errorCount={form.errorCount} />}
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-muted-foreground">{TEXTS.person.requiredNote}</p>
        <FirstTimeFields form={form} source={{ kind: "public", credential: session.credential }} />
      </form>
    </FlowStep>
  );
}
