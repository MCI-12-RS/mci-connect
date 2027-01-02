import { Link } from "react-router-dom";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { EntityImage } from "@/components/images/EntityImage";
import { STRETCHED_LINK } from "@/components/record-link";
import { amountText } from "@/lib/enrollment/price";
import { eventPath, eventState, type EventListRow } from "@/lib/events/event";
import { eventPeriod } from "@/lib/events/period";
import { cn } from "@/lib/utils";

/** O estado que o "voltar" do registro lê (`cameFromList`). */
const FROM_LIST = { fromList: true };

/** Um evento na lista (T11, P81): o cartão inteiro abre a página. */
export function EventCard({ event }: { event: EventListRow }) {
  return (
    <li className="relative flex flex-col overflow-hidden rounded-lg border bg-card">
      <EntityImage path={event.image_path} title={event.title} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link
          data-church-event-link={event.id}
          to={eventPath(event.id)}
          state={FROM_LIST}
          className={cn(STRETCHED_LINK, "break-words font-semibold")}
        >
          {event.title}
        </Link>
        <div>
          <TargetStateBadge state={eventState(event)} />
        </div>
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>{eventPeriod(event.starts_at, event.ends_at)}</p>
          {event.location && <p className="break-words">{event.location}</p>}
          {event.amount !== null && <p className="text-foreground">{amountText(event.amount)}</p>}
        </div>
      </div>
    </li>
  );
}
