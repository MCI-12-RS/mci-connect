import { useRef, useState, type Ref } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import type { ClassLessonRow } from "@/lib/schools/fields";
import { attendanceLessonText, lessonDate, lessonTitle } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.attendance;

interface LessonPickerProps {
  lessons: readonly ClassLessonRow[];
  current: ClassLessonRow;
  studentsCount: number;
  /** `opener`: quem recebe o foco se a pessoa decidir ficar na aula. */
  onSelect: (position: number, opener?: HTMLElement | null) => void;
}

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
                <span className="block break-words">{lessonTitle(lesson)}</span>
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

/** "‹ Aula 3 de 4 ›", até 1023 px: o meio tem o título e a data da aula e abre a lista de todas. */
export function LessonNavigator({ lessons, current, studentsCount, onSelect, titleRef }: LessonPickerProps & { titleRef: Ref<HTMLHeadingElement> }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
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
    <div className="flex items-center gap-2">
      {step(-1)}
      <Drawer open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
        <h2 ref={titleRef} tabIndex={-1} aria-live="polite" className="min-w-0 flex-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <DrawerTrigger asChild>
            <Button ref={triggerRef} type="button" variant="outline" className="h-auto min-h-11 w-full gap-2 whitespace-normal px-3 py-1.5">
              <span className="min-w-0 flex-1 text-left">
                <span className="block break-words text-base font-semibold leading-snug">{lessonTitle(current)}</span>
                <span className="block font-sans text-sm font-normal">
                  <span>{TEXTS.lessonOf(current.position ?? index + 1, lessons.length)}</span>
                  {" · "}
                  <span>{lessonDate(current)}</span>
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">{TEXTS.change}</span>
            </Button>
          </DrawerTrigger>
        </h2>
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
                onSelect(position, triggerRef.current);
              }}
            />
          </div>
        </DrawerContent>
      </Drawer>
      {step(1)}
    </div>
  );
}
