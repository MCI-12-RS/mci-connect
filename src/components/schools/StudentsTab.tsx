import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ClipboardList, Clock, UserMinus, UserPlus, XCircle } from "lucide-react";
import type { RowAction } from "@/components/RowActionsMenu";
import { BulkActionArea, type BulkActionBarProps } from "@/components/schools/BulkActionBar";
import { BulkStatusDialog } from "@/components/schools/BulkStatusDialog";
import { EnrollDialog } from "@/components/schools/EnrollDialog";
import { RemoveStudentFlow } from "@/components/schools/RemoveStudentFlow";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { StudentCards, StudentsTable } from "@/components/schools/StudentLists";
import { StudentSheet, type StudentSheetMode } from "@/components/schools/StudentSheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WIDE_TABLE_MIN_WIDTH, useMinWidth } from "@/hooks/use-min-width";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useClassStudents } from "@/hooks/use-school-classes";
import { formatCount } from "@/lib/format";
import {
  allStatusesDefined,
  countStudents,
  filterStudents,
  inProgressIds,
  isSelectable,
  STUDENT_BLOCK_SIZE,
  STUDENT_SEARCH_THRESHOLD,
} from "@/lib/schools/enrollments";
import type { ClassDetailRow, ClassLessonRow, EnrollmentRow, EnrollmentStatus } from "@/lib/schools/fields";
import { STUDENT_FILTERS, type StudentFilter } from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.students;

interface StudentsTabProps {
  schoolClass: ClassDetailRow;
  /** Gestor com a turma aberta: matricular, definir situação e remover. O professor só consulta. */
  canChange: boolean;
  filter: StudentFilter;
  onFilterChange: (filter: StudentFilter) => void;
  lessons: readonly ClassLessonRow[] | undefined;
  lessonsFailed: boolean;
  onRetryLessons: () => void;
  today: string | null;
  onCloseClass: (opener: HTMLElement) => void;
}

/** A aba Alunos (T8). */
export function StudentsTab({
  schoolClass,
  canChange,
  filter,
  onFilterChange,
  lessons,
  lessonsFailed,
  onRetryLessons,
  today,
  onCloseClass,
}: StudentsTabProps) {
  const classId = schoolClass.id ?? "";
  const query = useClassStudents(classId);
  const showTable = useMinWidth(WIDE_TABLE_MIN_WIDTH);
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(STUDENT_BLOCK_SIZE);
  const [selectionMode, setSelectionMode] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [enrolling, setEnrolling] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<EnrollmentStatus | null>(null);
  const [opened, setOpened] = useState<{ id: string; mode: StudentSheetMode } | null>(null);
  const [removing, setRemoving] = useState<EnrollmentRow | null>(null);
  const selectRef = useRef<HTMLButtonElement>(null);
  const selectAllRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // "Selecionar" e "Cancelar seleção" somem ao toque: o foco segue para o controle que os substitui.
  const selectionFocus = useRef<"started" | "cancelled" | null>(null);
  useEffect(() => {
    const change = selectionFocus.current;
    selectionFocus.current = null;
    if (change === "started") (selectAllRef.current ?? cancelRef.current)?.focus();
    if (change === "cancelled") (selectRef.current ?? selectAllRef.current ?? noteRef.current)?.focus();
  }, [selectionMode, picked]);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const focus = useReturnFocus(noteRef, query.data);

  const students = query.data ?? [];
  const counts = countStudents(students);
  const showSearch = students.length > STUDENT_SEARCH_THRESHOLD;
  const shown = filterStudents(students, filter, showSearch ? search : "");
  const rows = shown.slice(0, visible);
  // Só quem continua na turma: a lista recarrega com a seleção aberta.
  const selectedStudents = students.filter((student) => student.id && picked.has(student.id) && isSelectable(student));
  const selected = new Set(selectedStudents.map((student) => student.id ?? ""));
  const pendingIds = inProgressIds(students);
  const openedStudent = opened ? students.find((student) => student.id === opened.id) : undefined;

  // Quem já está na situação fica fora do lote: regravar apagaria o motivo dele.
  const changingTo = (status: EnrollmentStatus) => selectedStudents.filter((student) => student.status !== status);
  const toApprove = changingTo("approved").length;
  const toFail = changingTo("failed").length;
  const toProgress = changingTo("in_progress").length;

  const clearSelection = () => {
    setPicked(new Set());
    setSelectionMode(false);
  };
  const select = (id: string, checked: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  const openStudent = (student: EnrollmentRow, mode: StudentSheetMode) => (opener: HTMLElement | null) => {
    focus.setOpener(opener);
    setOpened({ id: student.id ?? "", mode });
  };
  const remove = (student: EnrollmentRow) => (opener: HTMLElement | null) => {
    focus.setOpener(opener);
    setRemoving(student);
  };
  const startBulk = (status: EnrollmentStatus) => (opener: HTMLElement | null) => {
    focus.setOpener(opener);
    setBulkStatus(status);
  };
  const actionsOf = (student: EnrollmentRow): readonly RowAction[] =>
    canChange && !student.is_self
      ? [
          { label: TEXTS.setStatus, icon: CheckCircle2, onSelect: openStudent(student, "status") },
          { label: TEXTS.viewAttendance, icon: ClipboardList, onSelect: openStudent(student, "view") },
          { label: TEXTS.remove, icon: UserMinus, onSelect: remove(student) },
        ]
      : [];

  if (query.isError && !query.data) return <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} />;
  if (query.isPending) return <LoadingBlocks className="h-24 w-full" />;

  const enrollButton = canChange && (
    <Button
      type="button"
      className="h-11 w-full sm:w-auto md:h-10"
      onClick={(event) => {
        focus.setOpener(event.currentTarget);
        setEnrolling(true);
      }}
    >
      <UserPlus className="h-4 w-4" aria-hidden="true" />
      {TEXTS.enroll}
    </Button>
  );
  const List = showTable ? StudentsTable : StudentCards;
  const showBar = canChange && (selectionMode || selected.size > 0);
  const bulkBar: BulkActionBarProps | null = showBar
    ? {
        label: TEXTS.bulkLabel,
        countText: TEXTS.selected(selected.size),
        disabled: selected.size === 0,
        actions: [
          { label: TEXTS.approve(toApprove), icon: CheckCircle2, disabled: toApprove === 0, onClick: startBulk("approved") },
          { label: TEXTS.fail(toFail), icon: XCircle, variant: "outline", disabled: toFail === 0, onClick: startBulk("failed") },
        ],
        more: toProgress > 0 ? [{ label: TEXTS.backToProgress(toProgress), icon: Clock, onSelect: startBulk("in_progress") }] : [],
        moreLabel: TEXTS.bulkMore,
      }
    : null;

  return (
    <div className="space-y-4">
      {students.length === 0 ? (
        <div className="space-y-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">{TEXTS.empty}</p>
          {enrollButton}
        </div>
      ) : (
        <BulkActionArea bar={bulkBar}>
          {canChange && allStatusesDefined(students) && (
            <Alert role="note">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <AlertDescription className="space-y-3">
                <p>{TEXTS.allDefined}</p>
                <Button type="button" variant="outline" className="h-11 md:h-9" onClick={(event) => onCloseClass(event.currentTarget)}>
                  {SCHOOLS_TEXTS.class.closeClass}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            {showSearch && (
              <SearchField
                id="students-search"
                label={TEXTS.search}
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setVisible(STUDENT_BLOCK_SIZE);
                }}
                className="sm:w-full sm:max-w-sm"
              />
            )}
            {enrollButton}
          </div>
          <ToggleGroup
            type="single"
            variant="outline"
            value={filter}
            onValueChange={(value) => {
              const next = STUDENT_FILTERS.find((option) => option === value);
              if (!next) return;
              onFilterChange(next);
              setVisible(STUDENT_BLOCK_SIZE);
            }}
            aria-label={TEXTS.filterLabel}
            className="flex-wrap justify-start gap-2"
          >
            {STUDENT_FILTERS.map((option) => (
              <ToggleGroupItem key={option} value={option} className="h-11 rounded-full px-4 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-foreground md:h-9">
                {TEXTS.filters[option]} ({formatCount(counts[option])})
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p ref={noteRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
            {TEXTS.note}
          </p>
          {canChange && (
            <div className="flex flex-wrap gap-2">
              {!showTable && !selectionMode && (
                <Button
                  ref={selectRef}
                  type="button"
                  variant="outline"
                  className="h-11 md:h-9"
                  onClick={() => {
                    selectionFocus.current = "started";
                    setSelectionMode(true);
                  }}
                >
                  {TEXTS.select}
                </Button>
              )}
              {pendingIds.length > 0 && (showTable || selectionMode) && (
                <Button ref={selectAllRef} type="button" variant="outline" className="h-11 md:h-9" onClick={() => setPicked(new Set(pendingIds))}>
                  {TEXTS.selectInProgress(pendingIds.length)}
                </Button>
              )}
              {showBar && (
                <Button
                  ref={cancelRef}
                  type="button"
                  variant="ghost"
                  className="h-11 md:h-9"
                  onClick={() => {
                    selectionFocus.current = "cancelled";
                    clearSelection();
                  }}
                >
                  {TEXTS.cancelSelection}
                </Button>
              )}
            </div>
          )}
          <p role="status" className="sr-only">
            {TEXTS.count(shown.length)}
          </p>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{TEXTS.emptyFiltered}</p>
          ) : (
            <List
              rows={rows}
              refreshing={query.isRefetching}
              selecting={canChange && (showTable || selectionMode)}
              selected={selected}
              onSelect={select}
              onOpen={(student, opener) => openStudent(student, "view")(opener)}
              actionsOf={actionsOf}
              showSelfNote={canChange}
              showDirect={schoolClass.has_registrations === true}
            />
          )}
          {shown.length > visible && (
            <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setVisible(visible + STUDENT_BLOCK_SIZE)}>
              {TEXTS.showMore(Math.min(STUDENT_BLOCK_SIZE, shown.length - visible))}
            </Button>
          )}
        </BulkActionArea>
      )}

      {enrolling && <EnrollDialog classId={classId} isPaid={schoolClass.is_paid === true} onClose={() => setEnrolling(false)} onCloseAutoFocus={focus.onCloseAutoFocus} />}
      {bulkStatus && (
        <BulkStatusDialog
          classId={classId}
          students={changingTo(bulkStatus)}
          status={bulkStatus}
          today={today}
          onClose={() => setBulkStatus(null)}
          onDone={clearSelection}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
      {opened && openedStudent && (
        <StudentSheet
          key={opened.id}
          student={openedStudent}
          mode={opened.mode}
          onModeChange={(mode) => setOpened({ ...opened, mode })}
          lessons={lessons}
          lessonsFailed={lessonsFailed}
          onRetryLessons={onRetryLessons}
          today={today}
          canChange={canChange && !openedStudent.is_self}
          showDirect={schoolClass.has_registrations === true}
          onRemove={() => {
            // O `Sheet` sai e o foco, ao fim, volta a quem o abriu.
            setOpened(null);
            setRemoving(openedStudent);
          }}
          onClose={() => setOpened(null)}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
      {removing && (
        <RemoveStudentFlow
          key={removing.id}
          student={removing}
          onClose={() => setRemoving(null)}
          onCloseAutoFocus={focus.onCloseAutoFocus}
          onSetStatus={() => {
            setOpened({ id: removing.id ?? "", mode: "status" });
            setRemoving(null);
          }}
        />
      )}
    </div>
  );
}
