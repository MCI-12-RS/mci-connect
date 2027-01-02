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
import { RegistrantsTab } from "@/components/registrants/RegistrantsTab";
import { RegistrationCard } from "@/components/registration/RegistrationCard";
import { ReadMoreText } from "@/components/ReadMoreText";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { Field } from "@/components/schools/ClassInfoField";
import { BackToList, LoadFailed, LoadingBlocks, RecordHeader, RecordNotFound } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useCopyRegistrationLink } from "@/hooks/use-copy-registration-link";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { FROM_DETAIL_STATE, rememberOpened } from "@/hooks/use-list-return-focus";
import { useRegistrationPage } from "@/hooks/use-registration-page";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useTargetSummary } from "@/hooks/use-target-summary";
import { useUrlState } from "@/hooks/use-url-state";
import { canCreateEvents } from "@/lib/access/access";
import { cameFromList } from "@/lib/cells/detail";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import { EVENTS_PATH, eventPath, toEventPage, type EventPage } from "@/lib/events/event";
import { eventPeriod } from "@/lib/events/period";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { isUuid } from "@/lib/ids";
import { refreshAfterEventWrite } from "@/lib/query-refresh";
import { clearRegistrantParams, openRegistrations, REFUND_DUE_FILTERS, REGISTRATIONS_TAB } from "@/lib/registrants/filters";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";
import type { RegistrationPage } from "@/lib/registration/types";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = EVENT_TEXTS.page;

/** A aba padrão do gestor; quem só se inscreve não vê abas (T12). */
const EVENT_TAB = "event";

type EventDialog = "edit" | "duplicate" | "cancel" | "delete";

/** O aviso do evento cancelado; para o gestor, quantas pagas esperam a devolução (EVT-06). */
function CancelledNotice({ event, onViewRefunds }: { event: EventPage; onViewRefunds: () => void }) {
  const refundDue = useTargetSummary("event", event.id, { enabled: event.isManager }).data?.refundDue ?? 0;
  return (
    <Alert role="note">
      <XCircle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="space-y-2">
        <p>{TEXTS.cancelled}</p>
        {refundDue > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p>{TEXTS.refundDue(refundDue)}</p>
            <Button type="button" variant="outline" className="h-11 md:h-9" aria-label={TEXTS.viewRefunds} onClick={onViewRefunds}>
              {REGISTRANTS_TEXTS.viewRefunds}
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

interface EventContentProps {
  page: RegistrationPage;
  refreshing: boolean;
  /** Excluído: as ações somem enquanto a tela volta para a lista. */
  leaving: boolean;
  onDeleted: () => void;
}

function EventContent({ page, refreshing, leaving, onDeleted }: EventContentProps) {
  const event = toEventPage(page);
  const navigate = useNavigate();
  const { access } = useAuth();
  const headingRef = useHeadingFocus("event");
  const returnFocus = useReturnFocus(headingRef, event);
  const link = useCopyRegistrationLink("event", event.id);
  const { params, update } = useUrlState();
  const registrationsTabRef = useRef<HTMLButtonElement>(null);
  const tab = params.get("tab") === REGISTRATIONS_TAB ? REGISTRATIONS_TAB : EVENT_TAB;
  const showTab = (next: string) =>
    update((current) => {
      const url = clearRegistrantParams(current);
      if (next === REGISTRATIONS_TAB) url.set("tab", next);
      else url.delete("tab");
      return url;
    });
  // Só depois de a aba trocar: o foco numa aba ainda inativa a abriria sem os filtros.
  const focusRegistrationsTab = useRef(false);
  useEffect(() => {
    if (!focusRegistrationsTab.current || tab !== REGISTRATIONS_TAB) return;
    focusRegistrationsTab.current = false;
    registrationsTabRef.current?.focus();
  });
  const [dialog, setDialog] = useState<EventDialog | null>(null);
  const open = (next: EventDialog) => (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    setDialog(next);
  };
  const close = () => setDialog(null);
  /** A saída de um bloqueio: as pagas que esperam a devolução, com o foco na aba. */
  const showRefunds = () => {
    returnFocus.setOpener(registrationsTabRef.current);
    update((current) => openRegistrations(current, REFUND_DUE_FILTERS));
    close();
  };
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

  const info = (
    <div
      className={cn("grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start", refreshing && "opacity-60")}
      aria-busy={refreshing}
    >
      <div className="min-w-0 max-w-3xl space-y-6">
        <EntityImage path={event.imagePath} title={event.title} className="rounded-lg" />
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label={TEXTS.when}>{eventPeriod(event.startsAt, event.endsAt, { detailed: true })}</Field>
          <Field label={TEXTS.location}>{event.location}</Field>
        </dl>
        <ReadMoreText text={event.description} />
      </div>
      {!leaving && <RegistrationCard page={page} signedIn closedShownAbove={cancelled} />}
    </div>
  );

  return (
    <div className="space-y-6">
      <RecordHeader
        ref={headingRef}
        back={<BackToList path={EVENTS_PATH} label={TEXTS.back} />}
        title={event.title}
        // O estado das inscrições já está no cartão; aqui, só o que muda o evento inteiro.
        badge={cancelled && <TargetStateBadge state={event.state} />}
        actions={actions.length > 0 && <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(event.title)} actions={actions} />}
      />
      {cancelled && (
        <CancelledNotice
          event={event}
          onViewRefunds={() => {
            focusRegistrationsTab.current = true;
            showRefunds();
          }}
        />
      )}
      {event.isManager ? (
        <Tabs value={tab} onValueChange={showTab}>
          <TabsList aria-label={TEXTS.tabsLabel} className="grid h-auto w-full grid-cols-2 sm:max-w-xs">
            <TabsTrigger value={EVENT_TAB} className="h-11 md:h-9">
              {TEXTS.title}
            </TabsTrigger>
            <TabsTrigger ref={registrationsTabRef} value={REGISTRATIONS_TAB} className="h-11 md:h-9">
              {REGISTRANTS_TEXTS.tab}
            </TabsTrigger>
          </TabsList>
          <TabsContent value={EVENT_TAB} className="mt-6">
            {info}
          </TabsContent>
          <TabsContent value={REGISTRATIONS_TAB} className="mt-6">
            <RegistrantsTab target={{ kind: "event", id: event.id }} isManager canChange={!leaving} today={page.today} />
          </TabsContent>
        </Tabs>
      ) : (
        info
      )}

      {(dialog === "edit" || dialog === "duplicate") && (
        <EventForm mode={{ kind: dialog, eventId: event.id }} onCreated={(id) => navigate(eventPath(id))} {...dialogProps} />
      )}
      {dialog === "cancel" && <CancelEventFlow event={event} {...dialogProps} />}
      {dialog === "delete" && (
        <DeleteEventFlow
          event={event}
          onDeleted={onDeleted}
          onCancelEvent={() => setDialog("cancel")}
          onViewRegistrations={showRefunds}
          {...dialogProps}
        />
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
  const query = useRegistrationPage({ kind: "event", id }, { withSession: true, enabled: valid });
  // Depois de excluir, a tela volta para a lista sem passar por "não encontrado".
  const [leaving, setLeaving] = useState(false);
  const lastPage = useRef<RegistrationPage | null>(null);
  if (query.data) lastPage.current = query.data;
  const page = query.data ?? (leaving ? lastPage.current : null);

  let view: "ready" | "not_found" | "error" | "loading" = "loading";
  if (page) view = "ready";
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
      {page ? (
        <EventContent key={id} page={page} refreshing={query.isRefetching} leaving={leaving} onDeleted={afterDeleted} />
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
