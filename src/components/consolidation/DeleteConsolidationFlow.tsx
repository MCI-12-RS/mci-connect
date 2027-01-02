import { useState } from "react";
import { BlockedActionDialog } from "@/components/BlockedActionDialog";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useDeleteConsolidationPerson } from "@/hooks/use-consolidation-writes";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useToast } from "@/hooks/use-toast";
import { activeEnrollmentNames } from "@/lib/consolidation/errors";
import { CONSOLIDATION_TEXTS } from "@/lib/consolidation/texts";

const TEXTS = CONSOLIDATION_TEXTS.delete;

interface DeleteConsolidationFlowProps {
  person: { id: string; name: string };
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * Excluir o cadastro (T19, UX-EE-43). A inscrição ativa e a matrícula em andamento só o servidor
 * conhece: a recusa dele vira o bloqueio (P3), com as turmas e os eventos.
 */
export function DeleteConsolidationFlow({ person, onClose, onCloseAutoFocus }: DeleteConsolidationFlowProps) {
  const { toast } = useToast();
  const remove = useDeleteConsolidationPerson();
  const action = useSchoolAction(onClose);
  const [blockedBy, setBlockedBy] = useState<string[] | null>(null);

  const confirm = async () => {
    action.setError(null);
    action.handle(await remove.send(person.id), {
      onDone: () => {
        toast({ title: TEXTS.done });
        onClose();
      },
      onRefused: (refusal) => {
        const names = activeEnrollmentNames(refusal);
        if (names) setBlockedBy(names);
        else action.setError(refusal.message);
      },
    });
  };

  if (blockedBy) {
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={TEXTS.blockedTitle(person.name)}
      >
        <p>{TEXTS.blocked}</p>
        <ul className="list-disc space-y-1 pl-5">
          {blockedBy.map((name) => (
            <li key={name} className="break-words">
              {name}
            </li>
          ))}
        </ul>
        <p>{TEXTS.blockedHelp}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={TEXTS.title(person.name)}
      lines={TEXTS.lines}
      confirmLabel={TEXTS.confirm}
      busyLabel={TEXTS.busy}
      busy={remove.isPending}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
