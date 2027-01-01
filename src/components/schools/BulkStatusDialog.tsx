import { useId, useState } from "react";
import { Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useSetEnrollmentStatus } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { BULK_NAMES_SHOWN, bulkConsequences, REASON_MAX } from "@/lib/schools/enrollments";
import type { EnrollmentRow, EnrollmentStatus } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.bulkStatus;

interface BulkStatusDialogProps {
  classId: string;
  students: readonly EnrollmentRow[];
  status: EnrollmentStatus;
  /** O "hoje" do servidor, a data da certificação. */
  today: string | null;
  onClose: () => void;
  onDone: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** A confirmação do lote (T8): os nomes, a consequência e o motivo, que vale para todos. Tudo ou nada. */
export function BulkStatusDialog({ classId, students: selected, status, today, onClose, onDone, onCloseAutoFocus }: BulkStatusDialogProps) {
  const reasonId = useId();
  // Os escolhidos na abertura: a lista recarrega por baixo antes de o diálogo fechar.
  const [students] = useState(selected);
  const [reason, setReason] = useState("");
  const { toast } = useToast();
  const write = useSetEnrollmentStatus();
  const action = useSchoolAction(onClose);
  const shown = students.slice(0, BULK_NAMES_SHOWN);

  const confirm = async () => {
    action.setError(null);
    const enrollmentIds = students.flatMap((student) => (student.id ? [student.id] : []));
    action.handle(await write.send({ classId, enrollmentIds, status, reason }), {
      onDone: () => {
        toast({ title: TEXTS.done(students.length) });
        onClose();
        onDone();
      },
    });
  };

  return (
    <ConfirmActionDialog
      title={TEXTS.title[status](students.length)}
      lines={[]}
      confirmLabel={TEXTS.confirm[status](students.length)}
      busyLabel={SCHOOLS_TEXTS.saving}
      busy={write.isPending}
      error={action.error}
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <div className="min-w-0 space-y-4 text-sm">
        <ul className="list-disc space-y-1 pl-5">
          {shown.map((student) => (
            <li key={student.id} className="break-words">
              {student.member_name}
            </li>
          ))}
          {students.length > shown.length && <li>{TEXTS.andMore(students.length - shown.length)}</li>}
        </ul>
        {bulkConsequences(students, status, today).map((line) => (
          <Alert key={line} role="note">
            <Info className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{line}</AlertDescription>
          </Alert>
        ))}
        <div className="space-y-2">
          <Label htmlFor={reasonId}>{SCHOOLS_TEXTS.setStatus.reason}</Label>
          <Input
            id={reasonId}
            value={reason}
            maxLength={REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            className="h-11 md:h-10"
          />
        </div>
      </div>
    </ConfirmActionDialog>
  );
}
