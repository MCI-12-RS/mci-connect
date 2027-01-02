import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import { madeByText, payUntilText, targetFullName } from "@/lib/registration/labels";
import { MY_REGISTRATIONS_PATH } from "@/lib/registration/paths";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { Receipt, RegistrationPage, RegistrationSituation } from "@/lib/registration/types";
import { ActionAlert, FlowStep } from "./FlowStep";
import { ReceiptView } from "./ReceiptView";
import { EnrollmentStepBadge, FreeOfChargeBadge, RegistrationStatusBadge } from "./RegistrationBadges";

const TEXTS = REGISTRATION_TEXTS.situation;
const DONE = REGISTRATION_TEXTS.done;

/** O comprovante, lido à parte da situação. */
export interface ReceiptState {
  receipt: Receipt | null;
  isLoading: boolean;
  retry: () => void;
}

interface SituationStepProps {
  page: RegistrationPage;
  registration: RegistrationSituation;
  receipt: ReceiptState;
  /** De quem é: sem login, só o primeiro nome. */
  personName: string | null;
  /** O nome no comprovante, se não for o que o servidor manda. */
  receiptName?: string;
  /** Acabou de se inscrever: a conclusão (T16), já com o comprovante. */
  justCreated?: boolean;
  /** Já abre o comprovante ("Ver comprovante" na página). */
  showReceipt?: boolean;
  /** "Fazer nova inscrição", na expirada e na cancelada, se ainda aceita. */
  onRestart?: () => void;
  /** Seguir com outra pessoa: inscrever ou consultar. */
  another?: { label: string; onClick: () => void };
  onBack: () => void;
  signedIn: boolean;
}

function titleOf({ justCreated, registration }: Pick<SituationStepProps, "justCreated" | "registration">): string {
  if (!justCreated) return TEXTS.title;
  return registration.status === "confirmed" ? DONE.title : DONE.pendingTitle;
}

/** "Sua inscrição" (INS-27) e a conclusão (T16): o estado, a matrícula, o que falta e o comprovante. */
export function SituationStep({
  page,
  registration,
  receipt,
  personName,
  receiptName,
  justCreated = false,
  showReceipt = false,
  onRestart,
  another,
  onBack,
  signedIn,
}: SituationStepProps) {
  const [opened, setOpened] = useState(justCreated || showReceipt);
  const receiptTitleRef = useRef<HTMLHeadingElement>(null);
  const openedHere = useRef(false);
  // O botão que abriu o comprovante some: o foco vai para o título dele.
  useEffect(() => {
    if (opened && openedHere.current) receiptTitleRef.current?.focus();
  }, [opened]);
  const { status } = registration;
  const ended = status === "expired" || status === "cancelled";
  const madeBy = madeByText(registration.made_by);
  const payUntil = payUntilText(registration.expires_at);
  const hasReceipt = registration.receipt_number !== null;
  const receiptFailed = !receipt.receipt && !receipt.isLoading;
  /** Na conclusão, o comprovante logo abaixo já diz de quem é e o estado: o resumo só aparece sem ele. */
  const showSummary = !justCreated || !hasReceipt || receiptFailed;
  const pendingEnrollment = status === "confirmed" && registration.enrollment_step === "pending" && (
    <p className="text-sm">{REGISTRATION_TEXTS.enrollmentPending}</p>
  );
  const exempt = registration.receipt_method === "exempt" && !ended && <p className="text-sm">{TEXTS.exempt}</p>;

  return (
    <FlowStep title={titleOf({ justCreated, registration })} onBack={justCreated ? undefined : onBack}>
      {!showSummary && pendingEnrollment}
      {!showSummary && exempt}
      {showSummary && (
        <section className="space-y-3 rounded-lg border bg-card p-4" data-testid="registration-situation">
          <div>
            {personName && <p className="break-words font-semibold">{personName}</p>}
            <p className="break-words text-sm text-muted-foreground">{targetFullName(page)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <RegistrationStatusBadge status={status} />
            {!ended && registration.enrollment_step && <EnrollmentStepBadge step={registration.enrollment_step} />}
            {!ended && <FreeOfChargeBadge method={registration.receipt_method} />}
          </div>
          {status === "pending_payment" && (
            <div className="space-y-1">
              <p className="font-medium">{TEXTS.pending}</p>
              <p className="text-lg font-semibold">{formatCurrency(registration.amount)}</p>
              {payUntil && <p className="text-sm">{payUntil}</p>}
            </div>
          )}
          {status === "confirmed" && !justCreated && <p className="font-medium">{TEXTS.confirmed}</p>}
          {pendingEnrollment}
          {ended && <p className="font-medium">{status === "expired" ? TEXTS.expired : TEXTS.cancelled}</p>}
          {exempt}
          {madeBy && <p className="text-sm text-muted-foreground">{madeBy}</p>}
        </section>
      )}

      {hasReceipt && !opened && (
        <Button
          type="button"
          className="h-11 w-full"
          onClick={() => {
            openedHere.current = true;
            setOpened(true);
          }}
        >
          {REGISTRATION_TEXTS.page.viewReceipt}
        </Button>
      )}
      {hasReceipt && opened && (
        <>
          <h2 ref={receiptTitleRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {REGISTRATION_TEXTS.receipt.title}
          </h2>
          {receipt.receipt && <ReceiptView receipt={receipt.receipt} personName={receiptName} />}
          {!receipt.receipt && receipt.isLoading && <Skeleton className="h-64 w-full" />}
          {receiptFailed && (
            <div className="space-y-3">
              <ActionAlert>{REGISTRATION_TEXTS.failure.receipt}</ActionAlert>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  receiptTitleRef.current?.focus();
                  receipt.retry();
                }}
              >
                {REGISTRATION_TEXTS.tryAgain}
              </Button>
            </div>
          )}
        </>
      )}
      {ended && onRestart && (
        <Button type="button" className="h-11 w-full" onClick={onRestart}>
          {TEXTS.again}
        </Button>
      )}
      {signedIn && (
        <Button asChild variant="outline" className="h-11 w-full">
          <Link to={MY_REGISTRATIONS_PATH}>{DONE.mine}</Link>
        </Button>
      )}
      {another && (
        <Button type="button" variant="outline" className="h-11 w-full" onClick={another.onClick}>
          {another.label}
        </Button>
      )}
      {!ended && <p className="text-sm text-muted-foreground">{DONE.noCancel}</p>}
    </FlowStep>
  );
}
