import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BlockedActionDialog, type BlockedAction } from "@/components/BlockedActionDialog";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useDeleteSchool, useSetSchoolActive } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { schoolDeletionBlock, type DeletionBlock } from "@/lib/schools/blocks";
import type { SchoolDetailRow } from "@/lib/schools/fields";
import { schoolClassesPath } from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface SchoolFlowProps {
  school: SchoolDetailRow;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** Desativar ou reativar a escola (T2), com a confirmação. */
export function SetSchoolActiveFlow({ school, onClose, onCloseAutoFocus }: SchoolFlowProps) {
  // A situação da abertura: a tela recarrega antes de o diálogo fechar.
  const [active] = useState(school.is_active !== true);
  const texts = active ? SCHOOLS_TEXTS.reactivateSchool : SCHOOLS_TEXTS.deactivateSchool;
  const { toast } = useToast();
  const write = useSetSchoolActive();
  const action = useSchoolAction(onClose);

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send({ schoolId: school.id ?? "", active }), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
    });
  };

  return (
    <ConfirmActionDialog
      title={texts.title(school.name ?? "")}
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

interface DeleteSchoolFlowProps extends SchoolFlowProps {
  onDeleted: () => void;
  /** "Desativar escola", a saída de quem tem certificações (T16). */
  onDeactivate: () => void;
}

/**
 * Excluir a escola (T2, T16): com turmas, dependentes ou certificações já na tela, o bloqueio abre
 * direto; se o servidor recusar por elas, o mesmo diálogo mostra a mensagem dele.
 */
export function DeleteSchoolFlow({ school, onClose, onCloseAutoFocus, onDeleted, onDeactivate }: DeleteSchoolFlowProps) {
  const texts = SCHOOLS_TEXTS.deleteSchool;
  const navigate = useNavigate();
  const { toast } = useToast();
  const write = useDeleteSchool();
  const action = useSchoolAction(onClose);
  const [block, setBlock] = useState<DeletionBlock | null>(() => schoolDeletionBlock(school));

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(school.id ?? ""), {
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
      school_has_classes: { label: texts.viewClasses, onClick: () => navigate(schoolClassesPath(school.id ?? "")) },
      ...(school.is_active
        ? { school_has_certifications: { label: SCHOOLS_TEXTS.deactivateSchool.confirm, onClick: onDeactivate } }
        : {}),
    };
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={texts.blockedTitle(school.name ?? "")}
        action={resolutions[block.code]}
      >
        <p>{block.message}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={texts.title(school.name ?? "")}
      lines={texts.lines}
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
