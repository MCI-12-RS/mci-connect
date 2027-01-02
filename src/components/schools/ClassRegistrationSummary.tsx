import { DetailSection } from "@/components/cells/detail/DetailSection";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { Field } from "@/components/schools/ClassInfoField";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { useTargetSummary } from "@/hooks/use-target-summary";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import type { TargetSummary } from "@/lib/enrollment/target";
import { amountText } from "@/lib/enrollment/price";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";

const TEXTS = ENROLLMENT_TEXTS.summary;

/** As contagens, sem as que são zero; "0 confirmadas" diz que ainda não há inscrição. */
function registrationCounts(summary: TargetSummary): string {
  return [
    TEXTS.confirmed(summary.confirmed),
    summary.pendingPayment > 0 && TEXTS.pendingPayment(summary.pendingPayment),
    summary.awaitingApproval > 0 && TEXTS.awaitingApproval(summary.awaitingApproval),
    summary.pendingEnrollment > 0 && TEXTS.pendingEnrollment(summary.pendingEnrollment),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** O resumo das inscrições na aba Turma (T7), só para o gestor. */
export function ClassRegistrationSummary({ classId }: { classId: string }) {
  const query = useTargetSummary("class", classId);
  const summary = query.data;
  return (
    <DetailSection title={ENROLLMENT_TEXTS.group}>
      {query.isError && !summary ? (
        <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} />
      ) : !summary ? (
        <LoadingBlocks count={2} className="h-11 w-full" />
      ) : (
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label={TEXTS.state}>
            <TargetStateBadge state={summary.state} />
          </Field>
          <Field label={TEXTS.price}>{summary.price === null ? TEXTS.noPrice : amountText(summary.price.amount)}</Field>
          <Field label={TEXTS.deadline}>{summary.lastDay && formatIsoDateBr(summary.lastDay)}</Field>
          <Field label={TEXTS.seats}>{TEXTS.seatsOf(summary.occupied, summary.capacity)}</Field>
          <Field label={TEXTS.registrations}>{registrationCounts(summary)}</Field>
        </dl>
      )}
    </DetailSection>
  );
}
