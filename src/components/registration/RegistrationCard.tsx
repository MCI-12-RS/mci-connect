import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Info } from "lucide-react";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { ownDataMode } from "@/lib/access/access";
import { loginPathWithNext } from "@/lib/auth/next-path";
import { priceLine } from "@/lib/enrollment/price";
import { audienceLines, closedText, pageState, prerequisitesLine, seatsLine, selfAction, selfProblem, type SelfAction } from "@/lib/registration/labels";
import { FLOW_STATE, registrationPath, type RegistrationLocation } from "@/lib/registration/paths";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import { turnstileSiteKey } from "@/lib/registration/turnstile";
import type { RegistrationPage } from "@/lib/registration/types";
import { EnrollmentStepBadge, RegistrationStatusBadge } from "./RegistrationBadges";

const TEXTS = REGISTRATION_TEXTS.page;

/** Quem pode, o valor de hoje e o próximo, as vagas e o prazo (T2P, UX-EE-18). */
export function RegistrationRules({ page }: { page: RegistrationPage }) {
  const { details } = page;
  // Cancelado, o valor e as vagas não valem mais (T2P).
  if (!details || page.state === "cancelled") return null;
  const prerequisites = prerequisitesLine(details);
  const seats = seatsLine(details, page.today);
  return (
    <ul className="space-y-1 text-sm">
      {audienceLines(details).map((line) => (
        <li key={line}>{line}</li>
      ))}
      {prerequisites && <li className="break-words">{prerequisites}</li>}
      {details.price && (
        <li className="text-base font-semibold" data-testid="registration-price">
          {priceLine(details.price, page.today)}
        </li>
      )}
      {seats && !page.blocked && <li>{seats}</li>}
    </ul>
  );
}

const Notice = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-2 rounded-md border bg-muted p-3 text-sm">
    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

interface RegistrationActionsProps {
  page: RegistrationPage;
  /** Com login: a própria situação no lugar de "Inscrever-me", e sem "Entrar com a minha conta". */
  signedIn: boolean;
  /** A tela já diz, acima, por que ninguém se inscreve: o cartão não repete. */
  closedShownAbove?: boolean;
}

/** Os botões da turma ou do evento: inscrever, consultar e, sem login, entrar (T2P, INS-27). */
export function RegistrationActions({ page, signedIn, closedShownAbove = false }: RegistrationActionsProps) {
  const { access } = useAuth();
  const canEdit = ownDataMode(access) === "edit";
  const closed = closedText(page);
  const to = (location: RegistrationLocation) => registrationPath(page.kind, page.id, location);
  const action = (label: string, path: string, primary = false) => (
    <Button asChild variant={primary ? "default" : "outline"} className="h-auto min-h-11 w-full whitespace-normal py-2">
      <Link to={path} state={FLOW_STATE}>{label}</Link>
    </Button>
  );

  if (!signedIn) {
    const available = turnstileSiteKey() !== null;
    return (
      <div className="space-y-3">
        {closed && <Notice>{closed}</Notice>}
        {!available && <Notice>{REGISTRATION_TEXTS.unavailable}</Notice>}
        {available && !closed && action(TEXTS.register, to({ step: "identify" }), true)}
        {available && action(TEXTS.check, to({ step: "check" }))}
        {action(TEXTS.signIn, loginPathWithNext(to({})))}
      </div>
    );
  }

  const { self } = page;
  // No evento cancelado, a inscrição que caiu junto também é a situação da pessoa.
  const hasOwn = page.state === "cancelled" && !!self?.registration;
  let own: SelfAction = "blocked";
  if (hasOwn) own = "situation";
  else if (self) own = selfAction(self, page.kind, canEdit);
  const problem = self && !closed ? selfProblem(self, canEdit) : null;
  return (
    <div className="space-y-3">
      {own === "situation" && self?.registration && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">{TEXTS.yourRegistration}</p>
          <div className="flex flex-wrap gap-2">
            <RegistrationStatusBadge status={self.registration.status} />
            {self.registration.enrollment_step && <EnrollmentStepBadge step={self.registration.enrollment_step} />}
          </div>
        </div>
      )}
      {own === "class" && <Notice>{REGISTRATION_TEXTS.situation.enrolledDirectly}</Notice>}
      {closed && !closedShownAbove && <Notice>{closed}</Notice>}
      {own === "blocked" && problem && <Notice>{problem}</Notice>}
      {own === "situation" &&
        action(self?.registration?.receipt_number ? TEXTS.viewReceipt : TEXTS.viewRegistration, to({ step: "done" }), true)}
      {own === "class" && action(TEXTS.viewClass, `/classes/${page.id}`, true)}
      {own === "register" && !closed && action(TEXTS.register, to({ step: "who", who: "me" }), true)}
      {!closed && action(TEXTS.registerOther, to({ step: "data", who: "other" }), own === "blocked")}
      {turnstileSiteKey() !== null && action(TEXTS.check, to({ step: "check" }))}
    </div>
  );
}

/**
 * O cartão de inscrição da turma ou do evento (T2P, T12): as regras, o valor, as vagas, o prazo e os
 * botões, o mesmo na página pública e na página do evento. Os botões abrem o fluxo em `/register/...`.
 */
export function RegistrationCard({ page, signedIn, closedShownAbove }: RegistrationActionsProps) {
  return (
    <section aria-labelledby="registration-card-title" className="space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="registration-card-title" className="text-lg font-semibold">{TEXTS.rulesTitle}</h2>
        <TargetStateBadge state={pageState(page)} />
      </div>
      <RegistrationRules page={page} />
      <RegistrationActions page={page} signedIn={signedIn} closedShownAbove={closedShownAbove} />
    </section>
  );
}
