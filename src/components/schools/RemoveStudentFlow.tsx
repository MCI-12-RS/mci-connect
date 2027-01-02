import { useState } from "react";
import { BlockedActionDialog } from "@/components/BlockedActionDialog";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useRemoveEnrollment } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import type { EnrollmentRow } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.removeStudent;

interface RemoveStudentFlowProps {
  student: EnrollmentRow;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  /** "Definir situação", a saída do aluno aprovado (T16). */
  onSetStatus: () => void;
}

/** Remover o aluno da turma (T8): o aprovado só sai depois de desfeita a aprovação. */
export function RemoveStudentFlow({ student, onClose, onCloseAutoFocus, onSetStatus }: RemoveStudentFlowProps) {
  const name = student.member_name ?? "";
  const { toast } = useToast();
  const write = useRemoveEnrollment();
  const action = useSchoolAction(onClose);
  const [approved, setApproved] = useState(student.status === "approved");

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(student.id ?? ""), {
      onDone: () => {
        toast({ title: TEXTS.done });
        onClose();
      },
      onRefused: (refusal) => {
        if (refusal.code === "enrollment_approved") setApproved(true);
        else action.setError(refusal.message);
      },
    });
  };

  if (approved) {
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={TEXTS.blockedTitle(name)}
        action={{ label: SCHOOLS_TEXTS.students.setStatus, onClick: onSetStatus }}
      >
        <p>{TEXTS.approved}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={TEXTS.title(name, student.class_name ?? "")}
      lines={student.is_direct === false ? [...TEXTS.lines, TEXTS.registrationToo] : TEXTS.lines}
      confirmLabel={TEXTS.confirm}
      busyLabel={TEXTS.busy}
      busy={write.isPending}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
