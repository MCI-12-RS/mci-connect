import { useState } from "react";
import { ChevronLeft, ChevronRight, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import type { ClassLessonRow } from "@/lib/schools/fields";
import { attendanceLessonText } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.attendance;

interface LessonPickerProps {
  lessons: readonly ClassLessonRow[];
  current: ClassLessonRow;
  studentsCount: number;
  onSelect: (position: number) => void;
}

const lessonDate = (lesson: ClassLessonRow) => (lesson.lesson_date ? formatIsoDateBr(lesson.lesson_date) : SCHOOLS_TEXTS.class.noDate);

/** As aulas da turma com a data e o estado; a que ainda não aconteceu aparece, mas não abre. */
function LessonOptions({ lessons, current, studentsCount, onSelect }: LessonPickerProps) {
  return (
    <ol className="space-y-1">
      {lessons.map((lesson) => {
        const position = lesson.position ?? 0;
        const isCurrent = lesson.id === current.id;
        return (
          <li key={lesson.id}>
            <button
              type="button"
              aria-current={isCurrent || undefined}
              disabled={lesson.attendance_open === false && !isCurrent}
              onClick={() => onSelect(position)}
              className={cn(
                "flex min-h-11 w-full gap-3 rounded-md px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
                isCurrent ? "bg-primary/10 font-medium" : "enabled:hover:bg-muted/50",
              )}
            >
              <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">{position}</span>
              <span className="min-w-0 flex-1">
                <span className="block break-words">{lesson.title || SCHOOLS_TEXTS.class.lessonLabel(position)}</span>
                <span className="block font-normal text-muted-foreground">{lessonDate(lesson)}</span>
                <span className="block font-normal text-muted-foreground">{attendanceLessonText(lesson, studentsCount)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** A lista de aulas ao lado da chamada, a partir de 1024 px. */
export function LessonSideList(props: LessonPickerProps) {
  return (
    <nav aria-label={TEXTS.pickerTitle} className="max-h-[70vh] overflow-y-auto rounded-lg border bg-card p-2">
      <LessonOptions {...props} />
    </nav>
  );
}

/** "‹ Aula 3 de 4 ›" e "Trocar aula", até 1023 px. */
export function LessonNavigator({ lessons, current, studentsCount, onSelect }: LessonPickerProps) {
  const [open, setOpen] = useState(false);
  const index = lessons.findIndex((lesson) => lesson.id === current.id);
  const step = (direction: -1 | 1) => {
    const target = lessons[index + direction];
    const label = direction === -1 ? TEXTS.previous : TEXTS.next;
    const Icon = direction === -1 ? ChevronLeft : ChevronRight;
    // `aria-disabled`: na primeira e na última aula, o botão continua com o foco.
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-11 w-11 shrink-0 aria-disabled:opacity-50"
        aria-label={label}
        aria-disabled={!target || undefined}
        onClick={() => target && onSelect(target.position ?? 1)}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </Button>
    );
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {step(-1)}
        <p className="min-w-0 flex-1 text-center font-semibold" aria-live="polite">
          {TEXTS.lessonOf(current.position ?? index + 1, lessons.length)}
        </p>
        {step(1)}
      </div>
      <Drawer open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
        <DrawerTrigger asChild>
          <Button type="button" variant="outline" className="h-11 w-full">
            <ListOrdered className="h-4 w-4" aria-hidden="true" />
            {TEXTS.change}
          </Button>
        </DrawerTrigger>
        <DrawerContent className="max-h-[85dvh]">
          <DrawerHeader className="text-left">
            <DrawerTitle>{TEXTS.pickerTitle}</DrawerTitle>
            <DrawerDescription className="sr-only">{TEXTS.change}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto px-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <LessonOptions
              lessons={lessons}
              current={current}
              studentsCount={studentsCount}
              onSelect={(position) => {
                setOpen(false);
                onSelect(position);
              }}
            />
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
