import type { ReactNode } from "react";
import { EventCard } from "@/components/events/EventCard";
import { EventPager } from "@/components/events/EventPager";
import { LoadFailed } from "@/components/schools/SchoolScreenParts";
import { Skeleton } from "@/components/ui/skeleton";
import type { useChurchEvents } from "@/hooks/use-church-events";
import { cn } from "@/lib/utils";

const GRID = "grid gap-4 md:grid-cols-2 lg:grid-cols-3";

interface EventSectionProps {
  query: ReturnType<typeof useChurchEvents>;
  page: number;
  onPageChange: (page: number) => void;
  /** Para "Não foi possível carregar {…}." */
  what: string;
  pagerLabel: string;
  empty: ReactNode;
}

/** Os cartões de eventos com os quatro estados e a paginação (T11). */
export function EventSection({ query, page, onPageChange, what, pagerLabel, empty }: EventSectionProps) {
  const { data } = query;
  if (query.isError && !data) return <LoadFailed what={what} onRetry={() => void query.refetch()} />;
  if (!data) {
    return (
      <div className={GRID} aria-busy="true" data-testid="events-loading">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-72 w-full" />
        ))}
      </div>
    );
  }
  if (data.total === 0) return <>{empty}</>;
  const refreshing = query.isPlaceholderData || query.isRefetching;
  return (
    <div className="space-y-4">
      <ul className={cn(GRID, refreshing && "opacity-60")} aria-busy={refreshing}>
        {data.rows.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
      </ul>
      <EventPager label={pagerLabel} page={page} total={data.total} onPageChange={onPageChange} />
    </div>
  );
}
