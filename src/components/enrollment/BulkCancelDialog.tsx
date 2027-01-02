import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import type { useSchoolWrite } from "@/hooks/use-school-writes";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useTargetSummary } from "@/hooks/use-target-summary";
import { useToast } from "@/hooks/use-toast";
import type { BulkCancelResult, TargetSummary } from "@/lib/enrollment/target";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import type { RegistrationKind } from "@/lib/registrations/price-rule";

interface BulkCancelDialogProps {
  kind: RegistrationKind;
  id: string;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  doneText: (result: BulkCancelResult) => string;
  write: ReturnType<typeof useSchoolWrite<string, BulkCancelResult>>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O que acontece com cada inscrição, com os números; só as linhas que se aplicam (INS-15). */
function consequences(summary: TargetSummary): string[] {
  const texts = ENROLLMENT_TEXTS.bulkCancel;
  return [
    texts.toCancel(summary.toCancel),
    ...(summary.studentsToRemove > 0 ? [texts.studentsRemoved(summary.studentsToRemove)] : []),
    ...(summary.refundDue > 0 ? [texts.paidKept(summary.refundDue)] : []),
    ...(summary.approvedStudents > 0 ? [texts.approvedKept(summary.approvedStudents)] : []),
  ];
}

/** A confirmação de "Cancelar inscrições da turma" e "Cancelar evento" (T7, T12), com as contagens de agora. */
export function BulkCancelDialog({
  kind,
  id,
  title,
  confirmLabel,
  cancelLabel,
  doneText,
  write,
  onClose,
  onCloseAutoFocus,
}: BulkCancelDialogProps) {
  const texts = ENROLLMENT_TEXTS.bulkCancel;
  const { toast } = useToast();
  const action = useSchoolAction(onClose);
  const summary = useTargetSummary(kind, id);

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(id), {
      onDone: (result) => {
        toast({ title: doneText(result), description: result.paidKept > 0 ? texts.paidKept(result.paidKept) : undefined });
        onClose();
      },
    });
  };

  const counts = summary.data ? consequences(summary.data) : [summary.isError ? texts.countFailed : texts.counting];
  return (
    <ConfirmActionDialog
      title={title}
      lines={[texts.irreversible, ...counts]}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      busyLabel={texts.busy}
      busy={write.isPending}
      // Sem as contagens de agora (o cache pode ser de antes), a pessoa confirmaria sem saber o que muda.
      disabled={!summary.data || summary.isFetching}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
