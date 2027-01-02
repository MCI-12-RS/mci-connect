import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Plus } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import { EventForm } from "@/components/events/EventForm";
import { EventSection } from "@/components/events/EventSection";
import { PendingPaymentNotice } from "@/components/registration/PendingPaymentNotice";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import { useChurchEvents } from "@/hooks/use-church-events";
import { useListReturnFocus } from "@/hooks/use-list-return-focus";
import { useClampPage } from "@/hooks/use-list-search-params";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { canCreateEvents } from "@/lib/access/access";
import { MY_REGISTRATIONS_PATH } from "@/lib/registration/paths";
import { EVENTS_PAGE_SIZE, eventPath } from "@/lib/events/event";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { parsePage } from "@/lib/pagination";

const TEXTS = EVENT_TEXTS.list;

/** Eventos (T11, EVT-01), para todo logado: os que não terminaram e, recolhidos, os realizados há até 30 dias. */
const ChurchEvents = () => {
  const { access } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));
  const setPage = (next: number) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next > 1) params.set("page", String(next));
        else params.delete("page");
        return params;
      },
      { replace: true },
    );
  const upcoming = useChurchEvents({ page, ended: false });
  useClampPage({ params: { page, pageSize: EVENTS_PAGE_SIZE, search: "" }, setPage }, upcoming);

  const [endedOpen, setEndedOpen] = useState(false);
  const [endedPage, setEndedPage] = useState(1);
  const ended = useChurchEvents({ page: endedPage, ended: true, enabled: endedOpen });
  useClampPage({ params: { page: endedPage, pageSize: EVENTS_PAGE_SIZE, search: "" }, setPage: setEndedPage }, ended);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = useReturnFocus(headingRef, upcoming.data);
  useListReturnFocus("church_events", !!upcoming.data && !upcoming.isPlaceholderData, headingRef);
  const [creating, setCreating] = useState(false);
  const canCreate = canCreateEvents(access);
  const create = (opener: HTMLElement) => {
    returnFocus.setOpener(opener);
    setCreating(true);
  };

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold outline-none md:text-3xl">
              {TEXTS.title}
            </h1>
            <p className="text-sm text-muted-foreground">{TEXTS.subtitle}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild variant="outline" className="h-11 w-full sm:w-auto md:h-10">
              <Link to={MY_REGISTRATIONS_PATH}>{TEXTS.myRegistrations}</Link>
            </Button>
            {canCreate && (
              <Button className="h-11 w-full sm:w-auto md:h-10" onClick={(event) => create(event.currentTarget)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {TEXTS.create}
              </Button>
            )}
          </div>
        </div>

        <PendingPaymentNotice />

        <section aria-label={TEXTS.upcoming}>
          <EventSection
            query={upcoming}
            page={page}
            onPageChange={setPage}
            what={TEXTS.what}
            pagerLabel={TEXTS.pages}
            empty={
              <div className="space-y-3 rounded-lg border bg-card p-6 text-center text-sm">
                <p className="text-muted-foreground">{TEXTS.empty}</p>
                {canCreate && (
                  <Button type="button" variant="outline" className="h-11" onClick={(event) => create(event.currentTarget)}>
                    {TEXTS.create}
                  </Button>
                )}
              </div>
            }
          />
        </section>

        <Collapsible open={endedOpen} onOpenChange={setEndedOpen} className="border-t pt-4">
          <h2 className="font-sans text-base">
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="group -ml-3 h-11 px-3 font-semibold">
                <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                {TEXTS.ended}
              </Button>
            </CollapsibleTrigger>
          </h2>
          <CollapsibleContent className="pt-3">
            <EventSection
              query={ended}
              page={endedPage}
              onPageChange={setEndedPage}
              what={TEXTS.endedWhat}
              pagerLabel={TEXTS.endedPages}
              empty={<p className="text-sm text-muted-foreground">{TEXTS.endedEmpty}</p>}
            />
          </CollapsibleContent>
        </Collapsible>
      </div>

      {creating && (
        <EventForm
          mode={{ kind: "create" }}
          onClose={() => setCreating(false)}
          onCreated={(id) => navigate(eventPath(id))}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
    </AppLayout>
  );
};

export default ChurchEvents;
