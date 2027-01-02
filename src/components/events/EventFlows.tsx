import { useState } from "react";
import { BlockedActionDialog } from "@/components/BlockedActionDialog";
import { BulkCancelDialog } from "@/components/enrollment/BulkCancelDialog";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { useCancelEvent, useDeleteEvent } from "@/hooks/use-event-writes";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useToast } from "@/hooks/use-toast";
import type { EventPage } from "@/lib/events/event";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";

interface EventFlowProps {
  event: EventPage;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** Cancelar o evento (T12, EVT-06): sem volta, com as contagens das inscrições. */
export function CancelEventFlow({ event, onClose, onCloseAutoFocus }: EventFlowProps) {
  const texts = EVENT_TEXTS.cancel;
  return (
    <BulkCancelDialog
      kind="event"
      id={event.id}
      title={texts.title(event.title)}
      confirmLabel={texts.confirm}
      cancelLabel={texts.keep}
      doneText={() => texts.done}
      write={useCancelEvent()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}

/** Excluir o evento (T12, EVT-07): com inscrição ativa, o bloqueio leva ao cancelamento. */
export function DeleteEventFlow({
  event,
  onClose,
  onCloseAutoFocus,
  onDeleted,
  onCancelEvent,
  onViewRegistrations,
}: EventFlowProps & { onDeleted: () => void; onCancelEvent: () => void; onViewRegistrations: () => void }) {
  const texts = EVENT_TEXTS.delete;
  const { toast } = useToast();
  const write = useDeleteEvent();
  const action = useSchoolAction(onClose);
  const [blocked, setBlocked] = useState<string | null>(null);

  const confirm = async () => {
    action.setError(null);
    action.handle(await write.send(event.id), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
        onDeleted();
      },
      onRefused: (refusal) => {
        if (refusal.code === "event_has_registrations") setBlocked(refusal.message);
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
        title={texts.blockedTitle(event.title)}
        // Já cancelado, só faltam as devoluções, uma a uma.
        action={
          event.state === "cancelled"
            ? { label: REGISTRANTS_TEXTS.viewRegistrations, onClick: onViewRegistrations }
            : { label: EVENT_TEXTS.page.cancel, onClick: onCancelEvent }
        }
      >
        <p>{blocked}</p>
      </BlockedActionDialog>
    );
  }
  return (
    <ConfirmActionDialog
      title={texts.title(event.title)}
      lines={[texts.line]}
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
