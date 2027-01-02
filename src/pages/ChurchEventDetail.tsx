import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CircleSlash, Copy, Link2, Pencil, Trash2, XCircle } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import { CopyLinkDialog } from "@/components/enrollment/CopyLinkDialog";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { CancelEventFlow, DeleteEventFlow } from "@/components/events/EventFlows";
import { EventForm } from "@/components/events/EventForm";
import { EntityImage } from "@/components/images/EntityImage";
import { ReadMoreText } from "@/components/ReadMoreText";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { Field } from "@/components/schools/ClassInfoField";
import { BackToList, LoadFailed, LoadingBlocks, RecordHeader, RecordNotFound } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/contexts/AuthContext";
import { useChurchEvent } from "@/hooks/use-church-events";
import { useCopyRegistrationLink } from "@/hooks/use-copy-registration-link";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { FROM_DETAIL_STATE, rememberOpened } from "@/hooks/use-list-return-focus";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useTargetSummary } from "@/hooks/use-target-summary";
import { canCreateEvents } from "@/lib/access/access";
import { cameFromList } from "@/lib/cells/detail";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import { EVENTS_PATH, eventPath, eventPeriod, type EventPage } from "@/lib/events/event";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { isUuid } from "@/lib/ids";
import { refreshAfterEventWrite } from "@/lib/query-refresh";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = EVENT_TEXTS.page;

type EventDialog = "edit" | "duplicate" | "cancel" | "delete";

/** O aviso do evento cancelado; para o gestor, quantas pagas esperam a devolução (EVT-06). */
function CancelledNotice({ event }: { event: EventPage }) {
  const refundDue = useTargetSummary("event", event.id, { enabled: event.isManager }).data?.refundDue ?? 0;
  return (
    <Alert role="note">
      <XCircle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="space-y-1">
        <p>{TEXTS.cancelled}</p>
        {refundDue > 0 && <p>{TEXTS.refundDue(refundDue)}</p>}
      </AlertDescription>
    </Alert>
  );
}

interface EventContentProps {
  event: EventPage;
  refreshing: boolean;
  /** Excluído: as ações somem enquanto a tela volta para a lista. */
  leaving: boolean;
  onDeleted: () => void;
}

function EventContent({ event, refreshing, leaving, onDeleted }: EventContentProps) {
  const navigate = useNavigate();
  const { access } = useAuth();
  const headingRef = useHeadingFocus("event");
  const returnFocus = useReturnFocus(headingRef, event);
  const link = useCopyRegistrationLink("event", event.id);
  const [dialog, setDialog] = useState<EventDialog | null>(null);
  const open = (next: EventDialog) => (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    setDialog(next);
  };
  const close = () => setDialog(null);
  const dialogProps = { onClose: close, onCloseAutoFocus: returnFocus.onCloseAutoFocus };

  const cancelled = event.state === "cancelled";
  const canCreate = canCreateEvents(access);
  const copyLink = (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    void link.copy();
  };
  const actions: RowAction[] =
    event.isManager && !leaving
      ? [
          ...(cancelled
            ? []
            : [
                { label: ENROLLMENT_TEXTS.copyLink, icon: Link2, onSelect: copyLink },
                { label: TEXTS.edit, icon: Pencil, onSelect: open("edit") },
              ]),
          ...(canCreate ? [{ label: TEXTS.duplicate, icon: Copy, onSelect: open("duplicate") }] : []),
          ...(cancelled ? [] : [{ label: TEXTS.cancel, icon: CircleSlash, onSelect: open("cancel") }]),
          ...(canCreate ? [{ label: TEXTS.delete, icon: Trash2, onSelect: open("delete") }] : []),
        ]
      : [];

  return (
    <div className="space-y-6">
      <RecordHeader
        ref={headingRef}
        back={<BackToList path={EVENTS_PATH} label={TEXTS.back} />}
        title={event.title}
        badge={<TargetStateBadge state={event.state} />}
        actions={actions.length > 0 && <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(event.title)} actions={actions} />}
      />
      {cancelled && <CancelledNotice event={event} />}
      {/*
        O conteúdo da aba "Evento". A segunda parte do INS.03 encaixa aqui: para todos, o cartão de
        inscrição da página pública (regras, valor, vagas, prazo e botões) na segunda coluna; para o
        gestor, as abas "Evento" e "Inscritos" (T17) em volta deste bloco.
      */}
      <div className={cn("max-w-3xl space-y-6", refreshing && "opacity-60")} aria-busy={refreshing}>
        <EntityImage path={event.imagePath} title={event.title} className="rounded-lg" />
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label={TEXTS.when}>{eventPeriod(event.startsAt, event.endsAt, { detailed: true })}</Field>
          <Field label={TEXTS.location}>{event.location}</Field>
        </dl>
        <ReadMoreText text={event.description} moreLabel={TEXTS.readMore} lessLabel={TEXTS.readLess} />
      </div>

      {(dialog === "edit" || dialog === "duplicate") && (
        <EventForm mode={{ kind: dialog, event }} onCreated={(id) => navigate(eventPath(id))} {...dialogProps} />
      )}
      {dialog === "cancel" && <CancelEventFlow event={event} {...dialogProps} />}
      {dialog === "delete" && (
        <DeleteEventFlow event={event} onDeleted={onDeleted} onCancelEvent={() => setDialog("cancel")} {...dialogProps} />
      )}
      {link.failedUrl && <CopyLinkDialog url={link.failedUrl} onClose={link.dismiss} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />}
    </div>
  );
}

/** A página do evento (T12), para todo logado. */
const ChurchEventDetail = () => {
  const { id = "" } = useParams();
  const valid = isUuid(id);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const query = useChurchEvent(id, { enabled: valid });
  // Depois de excluir, a tela volta para a lista sem passar por "não encontrado".
  const [leaving, setLeaving] = useState(false);
  const lastEvent = useRef<EventPage | null>(null);
  if (query.data) lastEvent.current = query.data;
  const event = query.data ?? (leaving ? lastEvent.current : null);

  let view: "ready" | "not_found" | "error" | "loading" = "loading";
  if (event) view = "ready";
  else if (!valid || query.data === null) view = "not_found";
  else if (query.isError) view = "error";
  const headingRef = useHeadingFocus(view);
  const found = view === "ready";
  useEffect(() => {
    if (found) rememberOpened("church_events", id);
  }, [found, id]);

  const afterDeleted = () => {
    setLeaving(true);
    queryClient.removeQueries({ queryKey: ["church_events", "list"] });
    if (cameFromList(location.state)) navigate(-1);
    else navigate(EVENTS_PATH, { state: FROM_DETAIL_STATE });
    void refreshAfterEventWrite(queryClient);
  };

  const back = <BackToList path={EVENTS_PATH} label={TEXTS.back} />;
  return (
    <AppLayout>
      {event ? (
        <EventContent key={id} event={event} refreshing={query.isRefetching} leaving={leaving} onDeleted={afterDeleted} />
      ) : view === "not_found" ? (
        <RecordNotFound ref={headingRef} title={TEXTS.title} message={TEXTS.notFound} back={back} />
      ) : (
        <div className="space-y-6">
          <RecordHeader ref={headingRef} back={back} title={TEXTS.title} />
          {view === "error" ? <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} /> : <LoadingBlocks count={3} />}
        </div>
      )}
    </AppLayout>
  );
};

export default ChurchEventDetail;
