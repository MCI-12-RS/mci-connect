import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EVENTS_PAGE_SIZE } from "@/lib/events/event";
import { EVENT_TEXTS } from "@/lib/events/texts";
import { lastPage } from "@/lib/pagination";

const TEXTS = EVENT_TEXTS.list;

interface EventPagerProps {
  label: string;
  page: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** A paginação dos cartões, sempre de 12 em 12; numa página só, não aparece. */
export function EventPager({ label, page, total, onPageChange }: EventPagerProps) {
  const last = lastPage(total, EVENTS_PAGE_SIZE);
  if (last === 1) return null;
  const current = Math.min(page, last);
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-2">
      <Button type="button" variant="outline" size="icon" className="h-11 w-11" disabled={current <= 1} aria-label={TEXTS.previous} onClick={() => onPageChange(current - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </Button>
      <span role="status" className="px-2 text-sm">
        {TEXTS.pageOf(current, last)}
      </span>
      <Button type="button" variant="outline" size="icon" className="h-11 w-11" disabled={current >= last} aria-label={TEXTS.next} onClick={() => onPageChange(current + 1)}>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}
