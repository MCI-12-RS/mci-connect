import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { CalendarClock, UserPlus } from "lucide-react";
import { AttendanceGrid } from "@/components/schools/AttendanceGrid";
import { EnrollDialog } from "@/components/schools/EnrollDialog";
import { LessonAttendance } from "@/components/schools/LessonAttendance";
import { LessonNavigator, LessonSideList } from "@/components/schools/LessonPicker";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAuth } from "@/contexts/AuthContext";
import { useLessonAttendance } from "@/hooks/use-lesson-attendance";
import { COMPACT_TABLE_MIN_WIDTH, TABLE_MIN_WIDTH, WIDE_TABLE_MIN_WIDTH, useMinWidth } from "@/hooks/use-min-width";
import { useClassStudents } from "@/hooks/use-school-classes";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { requestLeave } from "@/lib/navigation/leave-guard";
import { defaultLesson } from "@/lib/schools/attendance";
import type { ClassDetailRow, ClassLessonRow, EnrollmentRow } from "@/lib/schools/fields";
import type { AttendanceView } from "@/lib/schools/filters";
import { lessonDate, lessonTitle } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.attendance;
const VIEWS: readonly AttendanceView[] = ["lesson", "grid"];

interface LessonContentProps {
  lesson: ClassLessonRow;
  students: readonly EnrollmentRow[];
  /** A turma encerrada. */
  readOnly: boolean;
  asTable: boolean;
  /** O aluno tocado na grade, que recebe o foco quando as linhas chegam. */
  focusStudent: MutableRefObject<string | null>;
}

/** Uma aula da Chamada: o aviso da aula que ainda não aconteceu ou as presenças. */
function LessonContent({ lesson, ...props }: LessonContentProps) {
  const { user } = useAuth();
  const closedForNow = lesson.attendance_open === false && !props.readOnly;
  const query = useLessonAttendance(closedForNow ? "" : (lesson.id ?? ""));
  if (closedForNow) {
    return (
      <Alert role="note">
        <CalendarClock className="h-4 w-4" aria-hidden="true" />
        <AlertDescription>{TEXTS.future(formatIsoDateBr(lesson.opens_on ?? ""))}</AlertDescription>
      </Alert>
    );
  }
  if (query.data) {
    return (
      <LessonAttendance
        userId={user?.id ?? ""}
        lesson={lesson}
        rows={query.data}
        {...props}
      />
    );
  }
  if (query.isError) return <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} />;
  return <LoadingBlocks className="h-24 w-full" />;
}

interface ClassAttendanceTabProps {
  schoolClass: ClassDetailRow;
  lessons: readonly ClassLessonRow[] | undefined;
  lessonsFailed: boolean;
  onRetryLessons: () => void;
  /** A aula pedida na URL (`lesson=N`); `null` abre a aula padrão. */
  lesson: number | null;
  onLessonChange: (position: number) => void;
  view: AttendanceView;
  onViewChange: (view: AttendanceView) => void;
  /** O gestor com a turma aberta: a turma sem alunos oferece "Matricular alunos". */
  canEnroll: boolean;
}

/** A aba Chamada (T9): a chamada de uma aula e, a partir de 768 px, a grade de todas. */
export function ClassAttendanceTab({
  schoolClass,
  lessons,
  lessonsFailed,
  onRetryLessons,
  lesson,
  onLessonChange,
  view,
  onViewChange,
  canEnroll,
}: ClassAttendanceTabProps) {
  const students = useClassStudents(schoolClass.id ?? "");
  const weeks = useServerWeeks();
  const showSideList = useMinWidth(TABLE_MIN_WIDTH);
  // Ao lado da lista de aulas, a tabela só cabe a partir de 1280 px.
  const asTable = useMinWidth(WIDE_TABLE_MIN_WIDTH);
  const canShowGrid = useMinWidth(COMPACT_TABLE_MIN_WIDTH);
  // A aula padrão fica a mesma depois de salvar, mesmo que outra passe a ser a primeira incompleta.
  const openedLesson = useRef<string | null>(null);
  const focusStudent = useRef<string | null>(null);
  const focusTitle = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [enrolling, setEnrolling] = useState(false);

  // Da grade, o foco vai para o título da aula e, quando as linhas chegam, para o aluno tocado.
  useEffect(() => {
    if (!focusTitle.current || !titleRef.current) return;
    focusTitle.current = false;
    titleRef.current.focus();
  });

  // A tela estreita não tem a grade: o endereço acompanha, para ela não abrir por cima das marcações ao girar.
  const gridUnavailable = view === "grid" && !canShowGrid;
  useEffect(() => {
    if (gridUnavailable) onViewChange("lesson");
  }, [gridUnavailable, onViewChange]);

  if (lessonsFailed && !lessons) return <LoadFailed what={SCHOOLS_TEXTS.class.lessonsWhat} onRetry={onRetryLessons} />;
  if (students.isError && !students.data) {
    return <LoadFailed what={SCHOOLS_TEXTS.students.what} onRetry={() => void students.refetch()} />;
  }
  // A data que falhou e está sendo relida não fecha a aula já aberta, com as marcações dela.
  if (!lessons || !students.data || (weeks.isPending && !openedLesson.current)) return <LoadingBlocks className="h-24 w-full" />;

  if (students.data.length === 0) {
    return (
      <div className="space-y-4 py-8 text-center">
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.students.empty}</p>
        {canEnroll && (
          <Button type="button" className="h-11 md:h-10" onClick={() => setEnrolling(true)}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {SCHOOLS_TEXTS.students.enroll}
          </Button>
        )}
        {enrolling && <EnrollDialog isPaid={schoolClass.is_paid === true} classId={schoolClass.id ?? ""} onClose={() => setEnrolling(false)} />}
      </div>
    );
  }

  const current =
    lessons.find((option) => option.position === lesson) ??
    lessons.find((option) => option.id === openedLesson.current) ??
    defaultLesson(lessons, weeks.data?.today ?? null, students.data.length);
  if (!current) return null;
  openedLesson.current = current.id;

  const openLesson = (position: number, opener?: HTMLElement | null) => {
    if (position !== current.position) requestLeave(() => onLessonChange(position), opener);
  };
  const showGrid = canShowGrid && view === "grid";
  const picker = { lessons, current, studentsCount: students.data.length, onSelect: openLesson };

  return (
    <div className="space-y-4">
      {canShowGrid && (
        <ToggleGroup
          type="single"
          variant="outline"
          value={showGrid ? "grid" : "lesson"}
          aria-label={TEXTS.viewLabel}
          className="justify-start"
          onValueChange={(value) => {
            const next = VIEWS.find((option) => option === value);
            if (next) requestLeave(() => onViewChange(next));
          }}
        >
          {VIEWS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="h-11 px-4 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-foreground lg:h-9"
            >
              {TEXTS.views[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {showGrid ? (
        <AttendanceGrid
          lessons={lessons}
          students={students.data}
          onOpenLesson={(position, enrollmentId) => {
            focusStudent.current = enrollmentId;
            focusTitle.current = true;
            onLessonChange(position);
          }}
        />
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
          {showSideList ? <LessonSideList {...picker} /> : <LessonNavigator {...picker} titleRef={titleRef} />}
          <div className="min-w-0 space-y-4">
            {showSideList && (
              <div>
                <h2 ref={titleRef} tabIndex={-1} className="break-words text-lg font-semibold outline-none">
                  {lessonTitle(current)}
                </h2>
                <p className="text-sm text-muted-foreground">{lessonDate(current)}</p>
              </div>
            )}
            <LessonContent
              key={current.id}
              lesson={current}
              students={students.data}
              readOnly={schoolClass.is_closed === true}
              asTable={asTable}
              focusStudent={focusStudent}
            />
          </div>
        </div>
      )}
    </div>
  );
}
