import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { AlertCircle, CheckCheck, ChevronDown, Info, Loader2 } from "lucide-react";
import { DiscardChangesDialog } from "@/components/form/DiscardChangesDialog";
import { AttendanceRows } from "@/components/schools/AttendanceRows";
import { SearchField } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAttendanceEditor } from "@/hooks/use-attendance-editor";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLeaveConfirmation } from "@/hooks/use-leave-confirmation";
import { useSaveAttendance } from "@/hooks/use-school-writes";
import { useSlowPending } from "@/hooks/use-slow-pending";
import { useToast } from "@/hooks/use-toast";
import { formatSpDateTime } from "@/lib/dates/sao-paulo";
import { DELETION_TEXTS } from "@/lib/deletion/texts";
import { SAVE_TEXTS } from "@/lib/hierarchy/texts";
import { requestLeave } from "@/lib/navigation/leave-guard";
import { changedEntries, savedMarks } from "@/lib/schools/attendance";
import { filterStudents, STUDENT_SEARCH_THRESHOLD } from "@/lib/schools/enrollments";
import type { ClassLessonRow, EnrollmentRow, LessonAttendanceRow } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.attendance;
/** O leitor de tela ouve os contadores só quando a pessoa para de marcar. */
const COUNTERS_DELAY_MS = 500;

interface LessonAttendanceProps {
  userId: string;
  lesson: ClassLessonRow;
  rows: readonly LessonAttendanceRow[];
  students: readonly EnrollmentRow[];
  /** A turma encerrada: só para consulta. */
  readOnly: boolean;
  asTable: boolean;
  /** O aluno tocado na grade: recebe o foco ao abrir a aula. */
  focusStudent: MutableRefObject<string | null>;
  /** Relê as presenças gravadas; `null` se a leitura falhou. */
  onReread: () => Promise<readonly LessonAttendanceRow[] | null>;
}

/**
 * A chamada de uma aula liberada (T9): as marcações ficam na tela e no aparelho até "Salvar chamada",
 * que envia numa vez só os alunos que mudaram.
 */
export function LessonAttendance({ userId, lesson, rows, students, readOnly, asTable, focusStudent, onReread }: LessonAttendanceProps) {
  const position = lesson.position ?? 1;
  const lessonId = lesson.id ?? "";
  const { toast } = useToast();
  const editor = useAttendanceEditor({ userId, lessonId, rows, students, enabled: !readOnly });
  const save = useSaveAttendance();
  const [search, setSearch] = useState("");
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);
  const [rereading, setRereading] = useState(false);
  const busy = save.isPending || rereading;
  const slow = useSlowPending(busy);
  const saveRef = useRef<HTMLButtonElement>(null);

  const unsaved = editor.changed.length;
  const dirty = !readOnly && unsaved > 0;
  const leave = useLeaveConfirmation({ active: dirty, busy });
  const counters = TEXTS.counters(editor.counts);
  const announced = useDebouncedValue(counters, COUNTERS_DELAY_MS);

  const showSearch = students.length > STUDENT_SEARCH_THRESHOLD;
  const shown = showSearch ? filterStudents(students, "all", search) : students;

  useEffect(() => {
    if (failure && !busy) saveRef.current?.focus();
  }, [failure, busy]);

  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = contentRef.current?.querySelector<HTMLElement>(`[data-attendance-row="${focusStudent.current}"]`);
    focusStudent.current = null;
    if (!row) return;
    row.scrollIntoView?.({ block: "center" });
    const control = row.querySelector<HTMLElement>("button");
    if (!control) row.tabIndex = -1;
    (control ?? row).focus({ preventScroll: true });
  }, [focusStudent]);

  const finish = () => {
    editor.clear();
    setFailure(null);
    toast({ title: TEXTS.saved(position) });
  };

  const submit = async () => {
    if (busy || unsaved === 0) return;
    let entries = editor.changed;
    if (failure?.retry) {
      // A tentativa sem resposta pode ter gravado: só vai de novo o que ainda falta.
      setRereading(true);
      const current = await onReread();
      setRereading(false);
      if (!current) {
        setFailure({ message: TEXTS.connectionFailed, retry: true });
        return;
      }
      entries = changedEntries(editor.draft, savedMarks(current), students);
      if (entries.length === 0) {
        finish();
        return;
      }
    }
    setFailure(null);
    const result = await save.send({ lessonId, entries });
    switch (result.kind) {
      case "done":
        finish();
        return;
      case "gate":
        return;
      case "forbidden":
        setFailure({ message: DELETION_TEXTS.permissionDenied, retry: false });
        return;
      case "gone":
        setFailure({ message: result.message, retry: false });
        return;
      case "refused":
        setFailure({ message: result.refusal.message, retry: false });
        return;
      case "connection":
        setFailure({ message: TEXTS.connectionFailed, retry: true });
    }
  };

  const draftTime = editor.recoverable ? formatSpDateTime(new Date(editor.recoverable.savedAt).toISOString()) : null;

  return (
    <div ref={contentRef} className="space-y-4">
      {draftTime && !readOnly && (
        <Alert role="status">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="space-y-3">
            <p>{TEXTS.draftNotice(draftTime.date.slice(0, 5), draftTime.time)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11 md:h-9" disabled={busy} onClick={editor.recover}>
                {TEXTS.recover}
              </Button>
              <Button type="button" variant="outline" className="h-11 md:h-9" disabled={busy} onClick={editor.discardStored}>
                {TEXTS.discardDraft}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-sm font-medium" aria-hidden="true">{counters}</p>
      <p role="status" className="sr-only">
        {announced}
      </p>

      {!readOnly && (
        <Collapsible className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal md:min-h-9"
              disabled={busy || editor.counts.not_recorded === 0}
              onClick={editor.markAll}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              {TEXTS.markAll}
            </Button>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="group h-11 md:h-9">
                {TEXTS.howTo}
                <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </Button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <ul className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
              {TEXTS.howToLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      {showSearch && (
        <SearchField id="attendance-search" label={SCHOOLS_TEXTS.students.search} value={search} onChange={setSearch} className="sm:max-w-sm" />
      )}
      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{SCHOOLS_TEXTS.students.emptyFiltered}</p>
      ) : (
        <AttendanceRows
          students={shown}
          position={position}
          draft={editor.draft}
          saved={editor.saved}
          readOnly={readOnly}
          disabled={busy}
          asTable={asTable}
          onToggle={editor.toggle}
          onJustify={editor.justify}
        />
      )}

      {!readOnly && (
        <>
          <div className="h-36 md:h-24" aria-hidden="true" />
          <div
            role="region"
            aria-label={TEXTS.footerLabel}
            className="fixed inset-x-0 bottom-0 z-40 space-y-2 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_hsl(var(--foreground)/0.08)] md:left-64 md:px-6"
          >
            {failure && (
              <p role="alert" className="flex items-start gap-1.5 text-sm font-medium">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                <span>{failure.message}</span>
              </p>
            )}
            {slow && (
              <p role="status" className="text-sm text-muted-foreground">
                {SAVE_TEXTS.stillSaving}
              </p>
            )}
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div className="flex min-h-9 items-center justify-between gap-3">
                <p className="text-sm">{TEXTS.unsaved(unsaved)}</p>
                {dirty && (
                  <Button type="button" variant="ghost" className="-my-1 h-11 px-3 md:h-9" disabled={busy} onClick={() => requestLeave(() => saveRef.current?.focus())}>
                    {TEXTS.discard}
                  </Button>
                )}
              </div>
              <Button
                ref={saveRef}
                type="button"
                className="h-auto min-h-11 whitespace-normal aria-disabled:opacity-50 md:min-h-10"
                // `aria-disabled`: depois de salvar, o foco continua no botão.
                aria-disabled={busy || unsaved === 0 || undefined}
                onClick={() => void submit()}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {busy ? SCHOOLS_TEXTS.saving : failure?.retry ? SCHOOLS_TEXTS.tryAgain : TEXTS.save(position)}
              </Button>
            </div>
          </div>
        </>
      )}

      <DiscardChangesDialog
        open={leave.asking}
        onOpenChange={(open) => !open && leave.stay()}
        onDiscard={() => {
          editor.clear();
          setFailure(null);
          leave.leave();
        }}
        texts={{ title: TEXTS.discardTitle(position), description: TEXTS.discardDescription, confirm: TEXTS.discard }}
      />
    </div>
  );
}
