import { memo, useEffect, useId, useRef, useState } from "react";
import { Check, FileText, RotateCcw, X, type LucideIcon } from "lucide-react";
import { LessonStateBadge } from "@/components/schools/SchoolBadges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ATTENDANCE_OPTIONS,
  JUSTIFICATION_MAX,
  markState,
  shownMark,
  type AttendanceDraft,
  type AttendanceMark,
  type AttendanceMarks,
} from "@/lib/schools/attendance";
import type { AttendanceStatus, EnrollmentRow } from "@/lib/schools/fields";
import { lessonStates, type ShownLessonState } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.attendance;

const OPTION_STYLES: Record<AttendanceStatus, { icon: LucideIcon; selected: string }> = {
  present: { icon: Check, selected: "data-[state=on]:border-success data-[state=on]:bg-success/15" },
  absent: { icon: X, selected: "data-[state=on]:border-destructive data-[state=on]:bg-destructive/15" },
  makeup: { icon: RotateCcw, selected: "data-[state=on]:border-success data-[state=on]:bg-success/15" },
};

/** O rodapé fixo não cobre o controle em foco (WCAG 2.4.11). */
const ABOVE_FOOTER = "scroll-mb-40 scroll-mt-4";

interface MarkControlProps {
  enrollmentId: string;
  name: string;
  status: AttendanceStatus | null;
  disabled: boolean;
  onToggle: (enrollmentId: string, status: AttendanceStatus) => void;
}

/** Presente, Ausente e Reposição numa linha só (P2). O toque na opção já marcada a desfaz, se ela não foi salva. */
function AttendanceMarker({ enrollmentId, name, status, disabled, onToggle }: MarkControlProps) {
  return (
    <ToggleGroup
      // "multiple" só pela semântica: botões com `aria-pressed`, e não opções de rádio, que não se desfazem.
      type="multiple"
      variant="outline"
      value={status ? [status] : []}
      disabled={disabled}
      onValueChange={(values) => {
        const pressed = ATTENDANCE_OPTIONS.find((option) => option !== status && values.includes(option)) ?? status;
        if (pressed) onToggle(enrollmentId, pressed);
      }}
      aria-label={TEXTS.groupLabel(name)}
      className="grid w-full grid-cols-3 gap-1"
    >
      {ATTENDANCE_OPTIONS.map((option) => {
        const { icon: Icon, selected } = OPTION_STYLES[option];
        return (
          <ToggleGroupItem
            key={option}
            value={option}
            className={cn("h-auto min-h-11 min-w-0 gap-1 px-1 text-sm text-foreground data-[state=on]:font-semibold data-[state=on]:text-foreground", ABOVE_FOOTER, selected)}
          >
            <Icon className="hidden h-4 w-4 shrink-0 min-[350px]:block" aria-hidden="true" />
            {TEXTS.options[option]}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

interface JustificationProps {
  enrollmentId: string;
  name: string;
  value: string;
  disabled: boolean;
  onChange: (enrollmentId: string, text: string) => void;
}

/** A justificativa da falta: um botão que vira o campo; com texto, sempre o campo. */
function Justification({ enrollmentId, name, value, disabled, onChange }: JustificationProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(value !== "");
  const focusInput = useRef(false);
  useEffect(() => {
    if (!opened || !focusInput.current) return;
    focusInput.current = false;
    inputRef.current?.focus();
  }, [opened]);

  if (!opened && value === "") {
    return (
      <Button
        type="button"
        variant="ghost"
        className="h-auto min-h-11 justify-start whitespace-normal px-2 py-1 text-left text-sm font-normal underline md:min-h-9"
        aria-label={TEXTS.addJustificationLabel(name)}
        disabled={disabled}
        onClick={() => {
          focusInput.current = true;
          setOpened(true);
        }}
      >
        <FileText className="h-4 w-4" aria-hidden="true" />
        {TEXTS.addJustification}
      </Button>
    );
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-sm font-normal text-muted-foreground">
        {TEXTS.justification}
      </Label>
      <Input
        id={id}
        ref={inputRef}
        value={value}
        maxLength={JUSTIFICATION_MAX}
        placeholder={TEXTS.justificationPlaceholder}
        aria-label={TEXTS.justificationLabel(name)}
        autoComplete="off"
        disabled={disabled}
        onChange={(event) => onChange(enrollmentId, event.target.value)}
        className={cn("h-11 md:h-10", ABOVE_FOOTER)}
      />
    </div>
  );
}

interface RowProps {
  student: EnrollmentRow;
  mark: AttendanceMark;
  /** A presença só para consulta: a turma encerrada e a própria linha. */
  readOnlyState: ShownLessonState | null;
  /** "Outro gestor ou o professor lança a sua presença.", só com a turma aberta. */
  selfNote: boolean;
  disabled: boolean;
  asTable: boolean;
  onToggle: (enrollmentId: string, status: AttendanceStatus) => void;
  onJustify: (enrollmentId: string, text: string) => void;
}

/** Um aluno da chamada. Memorizado: um toque só redesenha a linha dele. */
const AttendanceRow = memo(function AttendanceRow({ student, mark, readOnlyState, selfNote, disabled, asTable, onToggle, onJustify }: RowProps) {
  const id = student.id ?? "";
  const name = student.member_name ?? "";
  const justified = markState(mark) === "absent_justified";

  const nameText = (
    <p className="min-w-0 break-words font-medium">
      {name}
      {student.is_self && <span className="font-normal text-muted-foreground"> ({SCHOOLS_TEXTS.you})</span>}
    </p>
  );
  const control = readOnlyState ? (
    <div className="space-y-1">
      <LessonStateBadge state={readOnlyState} />
      {selfNote && <p className="text-sm text-muted-foreground">{TEXTS.selfNote}</p>}
    </div>
  ) : (
    <AttendanceMarker enrollmentId={id} name={name} status={mark.status} disabled={disabled} onToggle={onToggle} />
  );
  const justification = readOnlyState
    ? mark.status === "absent" && mark.justification && <p className="break-words text-sm text-muted-foreground">{mark.justification}</p>
    : mark.status === "absent" && (
        <Justification enrollmentId={id} name={name} value={mark.justification} disabled={disabled} onChange={onJustify} />
      );
  const badge = !readOnlyState && justified && <LessonStateBadge state="absent_justified" />;

  if (asTable) {
    return (
      <TableRow data-attendance-row={id}>
        <TableCell className="min-w-40 align-top">
          {nameText}
          {badge}
        </TableCell>
        <TableCell className="align-top">
          <div className="min-w-[19rem]">{control}</div>
        </TableCell>
        <TableCell className="min-w-44 align-top">{justification}</TableCell>
      </TableRow>
    );
  }
  return (
    <li data-attendance-row={id} className="space-y-2 px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {nameText}
        {badge}
      </div>
      {control}
      {justification}
    </li>
  );
});

interface AttendanceRowsProps {
  students: readonly EnrollmentRow[];
  position: number;
  draft: AttendanceDraft;
  saved: AttendanceMarks;
  /** A turma encerrada: só os badges. */
  readOnly: boolean;
  disabled: boolean;
  asTable: boolean;
  onToggle: (enrollmentId: string, status: AttendanceStatus) => void;
  onJustify: (enrollmentId: string, text: string) => void;
}

/** Os alunos da chamada: cartões até 1279 px e tabela a partir de 1280 px. */
export function AttendanceRows({ students, position, draft, saved, readOnly, asTable, ...props }: AttendanceRowsProps) {
  const rows = students.map((student) => (
    <AttendanceRow
      key={student.id}
      student={student}
      mark={shownMark(draft, saved, student.id ?? "")}
      // Pelo estado da matrícula: a própria justificativa não vem na leitura da aula.
      readOnlyState={readOnly || student.is_self ? lessonStates(position, student.lesson_states)[position - 1] : null}
      selfNote={!readOnly && student.is_self === true}
      asTable={asTable}
      {...props}
    />
  ));
  if (!asTable) return <ul className="divide-y rounded-lg border bg-card">{rows}</ul>;
  return (
    <div className="rounded-lg border bg-card">
      <Table className="[&_td]:px-3 [&_th]:px-3">
        <caption className="sr-only">{TEXTS.caption(position)}</caption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{TEXTS.columns.student}</TableHead>
            <TableHead scope="col">{TEXTS.columns.attendance}</TableHead>
            <TableHead scope="col">{TEXTS.columns.justification}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{rows}</TableBody>
      </Table>
    </div>
  );
}
