import { useId, useRef, useState } from "react";
import { BlockedActionDialog } from "@/components/BlockedActionDialog";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FIELD_BLOCK, invalidBorder } from "@/components/members/member-form-ui";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApproveRegistrations, useCancelRegistration, useRefuseRegistration } from "@/hooks/use-registrants";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import type { Registrant } from "@/lib/registrants/registrant";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";
import { BULK_NAMES_SHOWN, REASON_MAX } from "@/lib/schools/enrollments";
import type { RefusedItem } from "@/lib/schools/errors";
import { cn } from "@/lib/utils";

interface DialogProps {
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

interface ApproveDialogProps extends DialogProps {
  /** O id da inscrição e o nome da pessoa: uma, ou a seleção. */
  registrants: ReadonlyMap<string, string>;
  onDone: () => void;
  /** Tira os recusados da seleção; sem ela (uma só), não há o que tirar. */
  onRemoveRefused?: (ids: readonly string[]) => void;
}

/** Aprovar matrículas (ESC-39), tudo ou nada: a recusa lista cada motivo, e a seleção fica (UX-EE-27). */
export function ApproveDialog({ registrants, onDone, onRemoveRefused, onClose, onCloseAutoFocus }: ApproveDialogProps) {
  const texts = REGISTRANTS_TEXTS.approve;
  const { toast } = useToast();
  const write = useApproveRegistrations();
  const action = useSchoolAction(onClose);
  // Os da abertura: a lista recarrega por baixo antes de o diálogo fechar.
  const [people] = useState(() => [...registrants]);
  const [refused, setRefused] = useState<readonly RefusedItem[]>([]);
  const shown = people.slice(0, BULK_NAMES_SHOWN);
  const refusedIds = [...new Set(refused.map((item) => item.id))];

  const confirm = async () => {
    action.setError(null);
    setRefused([]);
    action.handle(await write.send(people.map(([id]) => id)), {
      onDone: (count) => {
        toast({ title: texts.done(count) });
        onClose();
        onDone();
      },
      onRefused: (refusal) => {
        if (refusal.items.length > 0) setRefused(refusal.items);
        else action.setError(refusal.message);
      },
    });
  };

  return (
    <ConfirmActionDialog
      title={texts.title(people.length, people[0]?.[1] ?? "")}
      lines={[texts.line(people.length)]}
      confirmLabel={texts.confirm(people.length)}
      busyLabel={texts.busy}
      busy={write.isPending}
      error={action.error}
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <div className="min-w-0 space-y-4 text-sm">
        {people.length > 1 && (
          <ul className="list-disc space-y-1 pl-5">
            {shown.map(([id, name]) => (
              <li key={id} className="break-words">
                {name}
              </li>
            ))}
            {people.length > shown.length && <li>{texts.andMore(people.length - shown.length)}</li>}
          </ul>
        )}
        {refused.length > 0 && (
          <FormTopAlert message={texts.refused}>
            <ul className="list-disc space-y-1 pl-5">
              {refused.map((item) => (
                <li key={`${item.id}-${item.code}`} className="break-words">
                  {texts.refusedItem(item.name, item.message)}
                </li>
              ))}
            </ul>
            {onRemoveRefused && refusedIds.length < people.length && (
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={() => {
                  onRemoveRefused(refusedIds);
                  onClose();
                }}
              >
                {texts.removeRefused(refusedIds.length)}
              </Button>
            )}
          </FormTopAlert>
        )}
      </div>
    </ConfirmActionDialog>
  );
}

interface RegistrantDialogProps extends DialogProps {
  registrant: Registrant;
}

/** Recusar a matrícula (ESC-39): um por vez, com o motivo, que só os gestores veem. */
export function RefuseDialog({ registrant, onClose, onCloseAutoFocus }: RegistrantDialogProps) {
  const texts = REGISTRANTS_TEXTS.refuse;
  const reasonId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();
  const write = useRefuseRegistration();
  const action = useSchoolAction(onClose);
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string>();

  const showFieldError = (message: string) => {
    setFieldError(message);
    reasonRef.current?.focus();
  };
  const confirm = async () => {
    action.setError(null);
    if (!reason.trim()) return showFieldError(texts.reasonRequired);
    action.handle(await write.send({ id: registrant.id, reason }), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
      onRefused: (refusal) => (refusal.field === "reason" ? showFieldError(refusal.message) : action.setError(refusal.message)),
    });
  };

  return (
    <ConfirmActionDialog
      title={texts.title(registrant.name)}
      lines={[texts.line]}
      confirmLabel={texts.confirm}
      busyLabel={texts.busy}
      busy={write.isPending}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <div className={FIELD_BLOCK}>
        <Label htmlFor={reasonId}>{texts.reason}</Label>
        <Textarea
          ref={reasonRef}
          id={reasonId}
          aria-required
          value={reason}
          maxLength={REASON_MAX}
          rows={3}
          className={cn("text-base md:text-sm", invalidBorder(!!fieldError))}
          onChange={(event) => {
            setReason(event.target.value);
            setFieldError(undefined);
          }}
          {...fieldA11yProps(reasonId, { error: fieldError, hint: texts.reasonHint })}
        />
        <FieldMessages id={reasonId} error={fieldError} hint={texts.reasonHint} />
      </div>
    </ConfirmActionDialog>
  );
}

/** Cancelar a inscrição (INS-15): a do aluno o tira da turma; a do aprovado não se cancela. */
export function CancelRegistrationDialog({
  registrant,
  onViewApproved,
  onClose,
  onCloseAutoFocus,
}: RegistrantDialogProps & { onViewApproved?: () => void }) {
  const texts = REGISTRANTS_TEXTS.cancel;
  const { toast } = useToast();
  const write = useCancelRegistration();
  const action = useSchoolAction(onClose);
  const [blocked, setBlocked] = useState<{ approved: boolean; message: string } | null>(
    registrant.details?.isApproved ? { approved: true, message: texts.approved } : null,
  );

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(registrant.id), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
      onRefused: ({ code, message }) => {
        const approved = code === "enrollment_approved";
        if (approved || code === "class_closed") setBlocked({ approved, message });
        else action.setError(message);
      },
    });
  };

  if (blocked) {
    return (
      <BlockedActionDialog
        open
        onOpenChange={(open) => !open && onClose()}
        onCloseAutoFocus={onCloseAutoFocus}
        title={texts.blockedTitle(registrant.name)}
        action={blocked.approved && onViewApproved ? { label: texts.viewApproved, onClick: onViewApproved } : undefined}
      >
        <p>{blocked.message}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={texts.title(registrant.name)}
      lines={[texts.line, ...(registrant.details?.isStudent ? [texts.leavesClass] : [])]}
      confirmLabel={texts.confirm}
      cancelLabel={texts.keep}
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
