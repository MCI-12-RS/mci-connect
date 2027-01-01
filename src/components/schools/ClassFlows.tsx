import { useState } from "react";
import { BlockedActionDialog, type BlockedAction } from "@/components/BlockedActionDialog";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useCloseClass, useDeleteClass, useReopenClass } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { classDeletionBlock, type DeletionBlock } from "@/lib/schools/blocks";
import type { ClassDetailRow } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface ClassFlowProps {
  schoolClass: ClassDetailRow;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** Encerrar a turma (T7): com alunos em andamento, o bloqueio leva a eles. */
export function CloseClassFlow({
  schoolClass,
  onClose,
  onCloseAutoFocus,
  onViewInProgress,
}: ClassFlowProps & { onViewInProgress: () => void }) {
  const texts = SCHOOLS_TEXTS.closeClass;
  const name = schoolClass.name ?? "";
  const { toast } = useToast();
  const write = useCloseClass();
  const action = useSchoolAction(onClose);
  const inProgress = schoolClass.in_progress_count ?? 0;
  const [blocked, setBlocked] = useState(inProgress > 0);

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(schoolClass.id ?? ""), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
      onRefused: (refusal) => {
        if (refusal.code === "students_in_progress") setBlocked(true);
        else action.setError(refusal.message);
      },
    });
  };

  if (blocked) {
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={texts.blockedTitle(name)}
        action={{ label: texts.viewInProgress, onClick: onViewInProgress }}
      >
        <p>{texts.blocked}</p>
        {inProgress > 0 && <p>{texts.remaining(inProgress)}</p>}
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={texts.title(name)}
      lines={[texts.line(schoolClass.approved_count ?? 0, schoolClass.failed_count ?? 0)]}
      confirmLabel={texts.confirm}
      busyLabel={texts.busy}
      busy={write.isPending}
      error={action.error}
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}

/** Reabrir a turma encerrada (T7). */
export function ReopenClassFlow({ schoolClass, onClose, onCloseAutoFocus }: ClassFlowProps) {
  const texts = SCHOOLS_TEXTS.reopenClass;
  const { toast } = useToast();
  const write = useReopenClass();
  const action = useSchoolAction(onClose);

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(schoolClass.id ?? ""), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
    });
  };

  return (
    <ConfirmActionDialog
      title={texts.title(schoolClass.name ?? "")}
      lines={texts.lines}
      confirmLabel={texts.confirm}
      busyLabel={texts.busy}
      busy={write.isPending}
      error={action.error}
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}

/** Excluir a turma (T7, T16): encerrada, reabre antes; com aprovados, leva a eles. */
export function DeleteClassFlow({
  schoolClass,
  onClose,
  onCloseAutoFocus,
  onDeleted,
  onViewApproved,
  onReopen,
}: ClassFlowProps & { onDeleted: () => void; onViewApproved: () => void; onReopen: () => void }) {
  const texts = SCHOOLS_TEXTS.deleteClass;
  const name = schoolClass.name ?? "";
  const { toast } = useToast();
  const write = useDeleteClass();
  const action = useSchoolAction(onClose);
  const [block, setBlock] = useState<DeletionBlock | null>(() => classDeletionBlock(schoolClass));

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(schoolClass.id ?? ""), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
        onDeleted();
      },
      onRefused: (refusal) => setBlock({ code: refusal.code, message: refusal.message }),
    });
  };

  if (block) {
    const resolutions: Record<string, BlockedAction> = {
      class_closed: { label: SCHOOLS_TEXTS.reopenClass.confirm, onClick: onReopen },
      class_has_approved: { label: texts.viewApproved, onClick: onViewApproved },
    };
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={texts.blockedTitle(name)}
        action={resolutions[block.code]}
      >
        <p>{block.message}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={texts.title(name)}
      lines={[texts.line(schoolClass.students_count ?? 0)]}
      confirmLabel={texts.confirm}
      busyLabel={texts.busy}
      busy={write.isPending}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
