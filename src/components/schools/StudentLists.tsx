import { ActionsCell, ActionsHead } from "@/components/ActionsColumn";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { RECORD_LINK } from "@/components/record-link";
import { EnrollmentStatusBadge, InactiveStudentBadge } from "@/components/schools/SchoolBadges";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isSelectable } from "@/lib/schools/enrollments";
import type { EnrollmentRow } from "@/lib/schools/fields";
import { attendanceSummary, formatRate } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.students;
const COLUMNS = TEXTS.columns;

export interface StudentListProps {
  rows: readonly EnrollmentRow[];
  refreshing: boolean;
  /** As caixas de seleção: no celular, só no modo de seleção; na tabela, sempre para o gestor. */
  selecting: boolean;
  selected: ReadonlySet<string>;
  onSelect: (enrollmentId: string, checked: boolean) => void;
  /** O nome abre o aluno. */
  onOpen: (student: EnrollmentRow, opener: HTMLElement) => void;
  actionsOf: (student: EnrollmentRow) => readonly RowAction[];
}

function SelectBox({ student, selected, onSelect }: { student: EnrollmentRow } & Pick<StudentListProps, "selected" | "onSelect">) {
  const id = student.id ?? "";
  if (!isSelectable(student)) return <span className="block h-5 w-5" />;
  return (
    // A área do toque tem 44 px; a caixa, 20.
    <label className="relative z-10 -m-3 flex h-11 w-11 cursor-pointer items-center justify-center">
      <Checkbox
        className="h-5 w-5"
        aria-label={TEXTS.selectRow(student.member_name ?? "")}
        checked={selected.has(id)}
        onCheckedChange={(checked) => onSelect(id, checked === true)}
      />
    </label>
  );
}

function StudentName({ student, onOpen, className }: Pick<StudentListProps, "onOpen"> & { student: EnrollmentRow; className?: string }) {
  return (
    <button
      type="button"
      className={cn(RECORD_LINK, "min-w-0 break-words text-left font-medium", className)}
      onClick={(event) => onOpen(student, event.currentTarget)}
    >
      {student.member_name}
      {student.is_self && <span className="font-normal text-muted-foreground"> ({SCHOOLS_TEXTS.you})</span>}
    </button>
  );
}

/** O que o cartão e a linha dizem além do nome: o motivo e o aviso da própria situação. */
function StudentNotes({ student, showSelfNote }: { student: EnrollmentRow; showSelfNote: boolean }) {
  return (
    <>
      {student.status_reason && (
        <p className="break-words text-sm text-muted-foreground">{TEXTS.reason(student.status_reason)}</p>
      )}
      {showSelfNote && student.is_self && <p className="text-sm text-muted-foreground">{TEXTS.selfNote}</p>}
    </>
  );
}

interface StudentRowsProps extends StudentListProps {
  /** "Outro gestor define a sua situação.": só para o gestor. */
  showSelfNote: boolean;
}

/** Os alunos em cartões, até 1023 px (T8). */
export function StudentCards({ rows, refreshing, selecting, selected, onSelect, onOpen, actionsOf, showSelfNote }: StudentRowsProps) {
  return (
    <ul className={cn("divide-y rounded-lg border bg-card", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((student) => (
        <li key={student.id} className="flex items-start gap-3 px-4 py-3">
          {selecting && (
            <span className="pt-3">
              <SelectBox student={student} selected={selected} onSelect={onSelect} />
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <StudentName student={student} onOpen={onOpen} className="min-h-11" />
            <div className="flex flex-wrap items-center gap-2">
              <EnrollmentStatusBadge status={student.status} gender={student.member_gender} />
              {student.member_is_active === false && <InactiveStudentBadge gender={student.member_gender} />}
            </div>
            <p className="text-sm text-muted-foreground">{attendanceSummary(student)}</p>
            <StudentNotes student={student} showSelfNote={showSelfNote} />
          </div>
          {!selecting && <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(student.member_name ?? "")} actions={actionsOf(student)} />}
        </li>
      ))}
    </ul>
  );
}

/** Os alunos em tabela, a partir de 1024 px (T8). */
export function StudentsTable({ rows, refreshing, selecting, selected, onSelect, onOpen, actionsOf, showSelfNote }: StudentRowsProps) {
  const showActions = rows.some((student) => actionsOf(student).length > 0);
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <caption className="sr-only">{TEXTS.caption}</caption>
        <TableHeader>
          <TableRow>
            {selecting && (
              <TableHead scope="col" className="w-12">
                <span className="sr-only">{COLUMNS.select}</span>
              </TableHead>
            )}
            <TableHead scope="col">{COLUMNS.student}</TableHead>
            <TableHead scope="col">{COLUMNS.present}</TableHead>
            <TableHead scope="col">{COLUMNS.absent}</TableHead>
            <TableHead scope="col">{COLUMNS.notRecorded}</TableHead>
            <TableHead scope="col">{COLUMNS.rate}</TableHead>
            <TableHead scope="col">{COLUMNS.status}</TableHead>
            {showActions && <ActionsHead scope="col">{COLUMNS.actions}</ActionsHead>}
          </TableRow>
        </TableHeader>
        <TableBody aria-busy={refreshing}>
          {rows.map((student) => (
            <TableRow
              key={student.id}
              data-state={selected.has(student.id ?? "") ? "selected" : undefined}
              className={refreshing ? "opacity-60" : undefined}
            >
              {selecting && (
                <TableCell>
                  <SelectBox student={student} selected={selected} onSelect={onSelect} />
                </TableCell>
              )}
              <TableCell className="min-w-48">
                <StudentName student={student} onOpen={onOpen} />
                <StudentNotes student={student} showSelfNote={showSelfNote} />
              </TableCell>
              <TableCell className="tabular-nums">{student.present_count ?? 0}</TableCell>
              <TableCell className="tabular-nums">{student.absent_count ?? 0}</TableCell>
              <TableCell className="tabular-nums">{student.not_recorded_count ?? 0}</TableCell>
              <TableCell className="tabular-nums">{formatRate(student.attendance_rate)}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <EnrollmentStatusBadge status={student.status} gender={student.member_gender} />
                  {student.member_is_active === false && <InactiveStudentBadge gender={student.member_gender} />}
                </div>
              </TableCell>
              {showActions && (
                <ActionsCell>
                  <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(student.member_name ?? "")} actions={actionsOf(student)} />
                </ActionsCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
