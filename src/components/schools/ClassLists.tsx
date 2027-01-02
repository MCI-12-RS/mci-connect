import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck } from "lucide-react";
import { ActionsCell, ActionsHead } from "@/components/ActionsColumn";
import { RECORD_LINK, STRETCHED_LINK } from "@/components/record-link";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { ClassRegistrationLink } from "@/components/enrollment/RegistrationPageLink";
import { ClassSituationBadge } from "@/components/schools/SchoolBadges";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRowLink } from "@/hooks/use-row-link";
import type { ClassListRow } from "@/lib/schools/fields";
import { classPath } from "@/lib/schools/filters";
import { classMeeting, classPeriod } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS, studentsCountText } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.classes;
const COLUMNS = TEXTS.columns;
/** O estado que o "voltar" do registro lê (`cameFromList`). */
const FROM_LIST = { fromList: true };

/** "Lançar chamada": só nas turmas que a pessoa leciona, abertas e com alguma aula já liberada (T4). */
const canTakeAttendance = (schoolClass: ClassListRow): boolean =>
  schoolClass.viewer_is_teacher === true && schoolClass.is_closed === false && schoolClass.has_open_lesson === true;

/** Aberta e recebendo inscrições; encerrada, a configuração continua gravada, mas não vale. */
const takesRegistrations = (schoolClass: ClassListRow): boolean =>
  schoolClass.registrations_enabled === true && schoolClass.is_closed === false;

/** "18 alunos · 3 aguardando aprovação" (T4). */
function studentsSummary(schoolClass: ClassListRow): string | null {
  if (schoolClass.students_count === null) return null;
  const waiting = schoolClass.registrations_awaiting_approval_count ?? 0;
  const students = studentsCountText(schoolClass.students_count);
  return waiting > 0 ? `${students} · ${TEXTS.awaitingApproval(waiting)}` : students;
}

function ClassBadges({ schoolClass }: { schoolClass: ClassListRow }) {
  return (
    <div className="flex flex-wrap gap-1">
      <ClassSituationBadge closed={schoolClass.is_closed === true} />
      {takesRegistrations(schoolClass) && <TargetStateBadge state="open" />}
    </div>
  );
}

interface AttendanceLinkProps {
  schoolClass: ClassListRow;
  className: string;
  fromList: boolean;
  /** Na tabela estreita, só o ícone: o nome acessível continua inteiro. */
  iconBelowXl?: boolean;
}

function AttendanceLink({ schoolClass, className, fromList, iconBelowXl = false }: AttendanceLinkProps) {
  return (
    <Button asChild variant="outline" className={className}>
      <Link
        to={classPath(schoolClass.id ?? "", "attendance")}
        state={fromList ? FROM_LIST : undefined}
        aria-label={TEXTS.takeAttendanceLabel(schoolClass.name ?? "")}
        title={iconBelowXl ? TEXTS.takeAttendance : undefined}
      >
        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
        <span className={iconBelowXl ? "hidden xl:inline" : undefined}>{TEXTS.takeAttendance}</span>
      </Link>
    </Button>
  );
}

interface ClassCardProps {
  schoolClass: ClassListRow;
  /** Na página da escola, o nome dela não se repete. */
  showSchool?: boolean;
  /** A cor da escola na borda, só decoração (PAD-EE-C). */
  style?: CSSProperties;
  className?: string;
}

/** Uma turma em cartão (T2 e T4): o cartão inteiro abre a turma, e "Lançar chamada" fica por cima. */
export function ClassCard({ schoolClass, showSchool = true, style, className }: ClassCardProps) {
  const meeting = classMeeting(schoolClass);
  const teachers = schoolClass.teacher_names ?? [];
  const students = studentsSummary(schoolClass);
  // Na lista de Turmas, o link fica na própria turma.
  const showRegistration = !showSchool && takesRegistrations(schoolClass);
  return (
    <li className={cn("relative space-y-2 px-4 py-4", className)} style={style}>
      {showSchool && <p className="break-words text-sm text-muted-foreground">{schoolClass.school_name}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          data-class-link={schoolClass.id}
          to={classPath(schoolClass.id ?? "")}
          state={showSchool ? FROM_LIST : undefined}
          className={cn(STRETCHED_LINK, "min-w-0 break-words font-semibold")}
        >
          {schoolClass.name}
        </Link>
        <ClassBadges schoolClass={schoolClass} />
      </div>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>{classPeriod(schoolClass.start_date, schoolClass.end_date)}</p>
        {meeting && <p>{meeting}</p>}
        {teachers.length > 0 && <p className="break-words">{TEXTS.teachers(teachers)}</p>}
        {students && <p>{students}</p>}
        {schoolClass.viewer_is_teacher && <p className="text-foreground">{TEXTS.youTeach}</p>}
      </div>
      {(canTakeAttendance(schoolClass) || showRegistration) && (
        <div className="relative z-10 flex flex-wrap gap-2">
          {canTakeAttendance(schoolClass) && (
            <AttendanceLink schoolClass={schoolClass} className="h-11 w-full sm:w-auto" fromList={showSchool} />
          )}
          {showRegistration && <ClassRegistrationLink classId={schoolClass.id ?? ""} name={schoolClass.name ?? ""} />}
        </div>
      )}
    </li>
  );
}

interface ClassRowsProps {
  rows: readonly ClassListRow[];
  refreshing: boolean;
}

/** As turmas em cartões, até 767 px (T4). */
export function ClassCards({ rows, refreshing }: ClassRowsProps) {
  return (
    <ul className={cn("divide-y divide-border", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((schoolClass) => (
        <ClassCard key={schoolClass.id} schoolClass={schoolClass} />
      ))}
    </ul>
  );
}

/** As colunas que só cabem a partir de 1280 px; antes, a escola, o dia, os professores e a situação vão embaixo do nome. */
const WIDE_ONLY = "hidden xl:table-cell";

/** As turmas em tabela, a partir de 768 px (T4). */
export function ClassesTable({ rows, refreshing }: ClassRowsProps) {
  const rowLink = useRowLink();
  const showStudents = rows.some((schoolClass) => schoolClass.students_count !== null);
  const showActions = rows.some(canTakeAttendance);
  return (
    <Table>
      <caption className="sr-only">{TEXTS.caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COLUMNS.class}</TableHead>
          <TableHead scope="col" className={WIDE_ONLY}>{COLUMNS.school}</TableHead>
          <TableHead scope="col">{COLUMNS.period}</TableHead>
          <TableHead scope="col" className={WIDE_ONLY}>{COLUMNS.meeting}</TableHead>
          <TableHead scope="col" className={WIDE_ONLY}>{COLUMNS.teachers}</TableHead>
          {showStudents && <TableHead scope="col">{COLUMNS.students}</TableHead>}
          <TableHead scope="col" className={WIDE_ONLY}>{COLUMNS.status}</TableHead>
          {showActions && <ActionsHead scope="col">{COLUMNS.actions}</ActionsHead>}
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={refreshing}>
        {rows.map((schoolClass) => {
          const path = classPath(schoolClass.id ?? "");
          return (
            <TableRow
              key={schoolClass.id}
              className={cn("cursor-pointer", refreshing && "opacity-60")}
              onClick={rowLink(path, { state: FROM_LIST })}
            >
              <TableCell className="min-w-36 xl:min-w-24">
                <Link data-class-link={schoolClass.id} to={path} state={FROM_LIST} className={cn(RECORD_LINK, "break-words font-medium")}>
                  {schoolClass.name}
                </Link>
                <div className="space-y-0.5 break-words text-xs text-muted-foreground xl:hidden">
                  <p>{schoolClass.school_name}</p>
                  {classMeeting(schoolClass) && <p>{classMeeting(schoolClass)}</p>}
                  <p>{TEXTS.teachers(schoolClass.teacher_names ?? [])}</p>
                  {schoolClass.viewer_is_teacher && <p className="text-foreground">{TEXTS.youTeach}</p>}
                  <ClassBadges schoolClass={schoolClass} />
                </div>
              </TableCell>
              <TableCell className={cn(WIDE_ONLY, "min-w-32")}>{schoolClass.school_name}</TableCell>
              <TableCell>{classPeriod(schoolClass.start_date, schoolClass.end_date)}</TableCell>
              <TableCell className={WIDE_ONLY}>{classMeeting(schoolClass) || "—"}</TableCell>
              <TableCell className={cn(WIDE_ONLY, "min-w-36")}>
                {schoolClass.teacher_names?.join(", ")}
                {schoolClass.viewer_is_teacher && (
                  <span className="block text-xs text-muted-foreground">{TEXTS.youTeach}</span>
                )}
              </TableCell>
              {showStudents && (
                <TableCell className="tabular-nums">
                  {schoolClass.students_count ?? "—"}
                  {(schoolClass.registrations_awaiting_approval_count ?? 0) > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {TEXTS.awaitingApproval(schoolClass.registrations_awaiting_approval_count ?? 0)}
                    </span>
                  )}
                </TableCell>
              )}
              <TableCell className={WIDE_ONLY}>
                <ClassBadges schoolClass={schoolClass} />
              </TableCell>
              {showActions && (
                <ActionsCell>
                  {canTakeAttendance(schoolClass) && <AttendanceLink schoolClass={schoolClass} className="h-9" fromList iconBelowXl />}
                </ActionsCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
