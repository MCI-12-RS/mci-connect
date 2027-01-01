import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { flushSync } from "react-dom";
import { AlertCircle, CheckCheck, ChevronDown, HelpCircle, Info, Loader2, Search } from "lucide-react";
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
import { hasArrived, markState, savedMarks } from "@/lib/schools/attendance";
import { filterStudents, STUDENT_SEARCH_THRESHOLD } from "@/lib/schools/enrollments";
import type { ClassLessonRow, EnrollmentRow, LessonAttendanceRow } from "@/lib/schools/fields";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.attendance;
/** O leitor de tela ouve os contadores só quando a pessoa para de marcar. */
const COUNTERS_DELAY_MS = 500;
const SEARCH_ID = "attendance-search";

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
}

/** O que o servidor tinha, e a pessoa precisa conferir, com cada aluno. */
interface RecordedNotice {
  message: string;
  students: { id: string; text: string }[];
}

/**
 * A chamada de uma aula liberada (T9): as marcações ficam na tela e no aparelho até "Salvar chamada",
 * que envia numa vez só os alunos que mudaram.
 */
export function LessonAttendance({ userId, lesson, rows, students, readOnly, asTable, focusStudent }: LessonAttendanceProps) {
  const position = lesson.position ?? 1;
  const lessonId = lesson.id ?? "";
  const { toast } = useToast();
  const save = useSaveAttendance();
  const { unanswered, forgetUnanswered } = save;
  const editor = useAttendanceEditor({ userId, lessonId, rows, students, unanswered, enabled: !readOnly });
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [failure, setFailure] = useState<{ message: string; retry?: boolean } | null>(null);
  const [notice, setNotice] = useState<RecordedNotice | null>(null);
  const busy = save.isPending;
  const slow = useSlowPending(busy);
  const saveRef = useRef<HTMLButtonElement>(null);

  const unsaved = editor.changed.length;
  // Um envio sem resposta também está por resolver, mesmo que a pessoa tenha desfeito tudo.
  const dirty = !readOnly && (unsaved > 0 || unanswered.length > 0);
  const leave = useLeaveConfirmation({ active: dirty, busy });
  const counters = TEXTS.counters(editor.counts);
  const announced = useDebouncedValue(counters, COUNTERS_DELAY_MS);

  const showSearch = students.length > STUDENT_SEARCH_THRESHOLD;
  const shown = showSearch ? filterStudents(students, "all", search) : students;

  useEffect(() => {
    if (failure && !busy) saveRef.current?.focus();
  }, [failure, busy]);

  const contentRef = useRef<HTMLDivElement>(null);
  const showRow = (enrollmentId: string | null) => {
    const row = contentRef.current?.querySelector<HTMLElement>(`[data-attendance-row="${enrollmentId}"]`);
    if (!row) return;
    row.scrollIntoView?.({ block: "center" });
    const control = row.querySelector<HTMLElement>("button");
    if (!control) row.tabIndex = -1;
    (control ?? row).focus({ preventScroll: true });
  };
  useEffect(() => {
    showRow(focusStudent.current);
    focusStudent.current = null;
  }, [focusStudent]);

  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // O aviso pode vir de uma recarga: quem está escrevendo uma justificativa não perde o campo.
    if (!notice || contentRef.current?.querySelector("input:focus")) return;
    noticeRef.current?.scrollIntoView?.({ block: "center" });
    noticeRef.current?.focus({ preventScroll: true });
  }, [notice]);
  const closeNotice = () => {
    showRow(notice?.students[0]?.id ?? null);
    setNotice(null);
  };
  /** Mostra o que está gravado para estes alunos, com a lista inteira à vista. */
  const notify = (message: string, ids: readonly string[], read: readonly LessonAttendanceRow[]) => {
    const recorded = savedMarks(read);
    setSearch("");
    setNotice({
      message,
      students: students
        .filter((student) => student.id && ids.includes(student.id))
        .map((student) => ({
          id: student.id ?? "",
          text: TEXTS.recordedAs(
            student.member_name ?? "",
            SCHOOLS_TEXTS.badges.attendance[recorded[student.id ?? ""] ? markState(recorded[student.id ?? ""]) : "not_recorded"],
            recorded[student.id ?? ""]?.justification ?? "",
          ),
        })),
    });
  };

  // A tela recarregou depois de um envio sem resposta: se ele já estava gravado, não há o que repetir.
  // O que a pessoa marcou depois dele continua por salvar.
  const arrived = !busy && hasArrived(editor.saved, unanswered);
  const settle = () => {
    const ids = unanswered.map((entry) => entry.enrollment_id);
    const undone = ids.filter((id) => editor.draft[id] && !editor.draft[id].status);
    const left = editor.rebase(rows, ids);
    forgetUnanswered();
    setFailure(null);
    if (undone.length > 0) notify(TEXTS.alreadyRecorded(undone.length), undone, rows);
    else toast({ title: left > 0 ? TEXTS.previousSaved(left) : TEXTS.saved(position) });
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;
  useEffect(() => {
    if (arrived) settleRef.current();
  }, [arrived]);

  const submit = async () => {
    if (busy || !dirty) return;
    setFailure(null);
    setNotice(null);
    const result = await save.send({ lessonId, draft: editor.draft, students });
    switch (result.kind) {
      case "done": {
        const { rows: read, sent, conflicts, alreadyRecorded } = result.value;
        if (conflicts.length > 0) {
          const conflict = TEXTS.conflict(conflicts.length, editor.rebase(read) > 0);
          const undone = alreadyRecorded.length;
          const message = undone > 0 ? `${conflict} ${TEXTS.alreadyRecorded(undone)}` : conflict;
          notify(message, [...conflicts, ...alreadyRecorded], read);
          return;
        }
        editor.finish();
        if (alreadyRecorded.length > 0) notify(TEXTS.alreadyRecorded(alreadyRecorded.length), alreadyRecorded, read);
        // Sem nada enviado, a chamada só está salva se o servidor já tinha o que a pessoa marcou.
        if (sent > 0 || unsaved > 0) toast({ title: TEXTS.saved(position) });
        else if (alreadyRecorded.length === 0) toast({ title: TEXTS.nothingRecorded });
        return;
      }
      case "gate":
        return;
      case "forbidden":
        setFailure({ message: DELETION_TEXTS.permissionDenied });
        return;
      case "gone":
        setFailure({ message: result.message });
        return;
      case "refused":
        setFailure({ message: result.refusal.message });
        return;
      case "connection":
        setFailure({ message: TEXTS.connectionFailed, retry: true });
    }
  };

  // O controle tocado some ou fica desabilitado: o foco segue para "Salvar chamada".
  const focusSaveAfter = (action: () => void) => () => {
    action();
    saveRef.current?.focus();
  };

  const draftTime = editor.recoverable ? formatSpDateTime(new Date(editor.recoverable.savedAt).toISOString()) : null;

  // No celular, a busca fica recolhida, para os alunos aparecerem sem rolar.
  const searchToggle = showSearch && (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-11 w-11 shrink-0 md:hidden"
      aria-label={SCHOOLS_TEXTS.students.search}
      aria-expanded={searchOpen}
      onClick={() => {
        // O campo precisa existir na tela para receber o foco no mesmo toque (iOS).
        flushSync(() => {
          setSearchOpen(!searchOpen);
          setSearch("");
        });
        if (!searchOpen) document.getElementById(SEARCH_ID)?.focus();
      }}
    >
      <Search className="h-5 w-5" aria-hidden="true" />
    </Button>
  );

  return (
    <div ref={contentRef} className="space-y-4">
      {draftTime && !readOnly && (
        <Alert role="status">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="space-y-3">
            <p>{TEXTS.draftNotice(draftTime.date.slice(0, 5), draftTime.time)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11 md:h-9" disabled={busy} onClick={focusSaveAfter(editor.recover)}>
                {TEXTS.recover}
              </Button>
              <Button type="button" variant="outline" className="h-11 md:h-9" disabled={busy} onClick={focusSaveAfter(editor.discardStored)}>
                {TEXTS.discardDraft}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert ref={noticeRef} tabIndex={-1} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="space-y-3">
            <p>{notice.message}</p>
            <ul className="max-h-60 overflow-y-auto">
              {notice.students.map(({ id, text }) => (
                <li key={id}>
                  <Button type="button" variant="link" className="h-auto min-h-11 justify-start whitespace-normal px-0 text-left text-foreground underline md:min-h-9" onClick={() => showRow(id)}>
                    {text}
                  </Button>
                </li>
              ))}
            </ul>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={closeNotice}>
              {TEXTS.closeNotice}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-sm font-medium" aria-hidden="true">{counters}</p>
      <p role="status" className="sr-only">
        {announced}
      </p>

      {!readOnly && (
        <Collapsible className="space-y-2">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal px-3 py-1 max-md:flex-1 md:min-h-9"
              disabled={busy || editor.counts.not_recorded === 0}
              onClick={focusSaveAfter(editor.markAll)}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              {TEXTS.markAll}
            </Button>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="group h-11 shrink-0 max-md:w-11 max-md:px-0 md:h-9">
                <HelpCircle className="h-5 w-5 md:hidden" aria-hidden="true" />
                <span className="max-md:sr-only">{TEXTS.howTo}</span>
                <ChevronDown className="h-4 w-4 transition-transform max-md:hidden group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </Button>
            </CollapsibleTrigger>
            {searchToggle}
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

      {readOnly && searchToggle}
      {showSearch && (
        <SearchField
          id={SEARCH_ID}
          label={SCHOOLS_TEXTS.students.search}
          value={search}
          onChange={setSearch}
          className={cn("sm:max-w-sm", !searchOpen && "max-md:hidden")}
        />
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
            {failure && (dirty || !failure.retry) && (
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
            <div className={cn("flex gap-2 md:flex-row md:items-center md:justify-between", dirty || busy ? "flex-col" : "items-center justify-between")}>
              <div className="flex min-h-9 items-center justify-between gap-3">
                <p className="text-sm">{dirty && unsaved === 0 ? TEXTS.unconfirmed : TEXTS.unsaved(unsaved)}</p>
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
                aria-disabled={busy || !dirty || undefined}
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
        onCloseAutoFocus={(event) => leave.onCloseAutoFocus(event, saveRef.current)}
        onDiscard={() => {
          editor.discard();
          forgetUnanswered();
          setFailure(null);
          setNotice(null);
          leave.leave();
        }}
        texts={{ title: TEXTS.discardTitle(position), description: TEXTS.discardDescription, confirm: TEXTS.discard }}
      />
    </div>
  );
}
