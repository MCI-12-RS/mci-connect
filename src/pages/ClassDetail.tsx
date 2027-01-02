import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CircleSlash, Copy, Link2, Lock, LockOpen, Pencil, Trash2 } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { RECORD_LINK } from "@/components/record-link";
import { CopyLinkDialog } from "@/components/enrollment/CopyLinkDialog";
import { ClassAttendanceTab } from "@/components/schools/ClassAttendanceTab";
import { CancelClassRegistrationsFlow, CloseClassFlow, DeleteClassFlow, ReopenClassFlow } from "@/components/schools/ClassFlows";
import { ClassForm } from "@/components/schools/ClassForm";
import { ClassInfoTab } from "@/components/schools/ClassInfoTab";
import { DuplicateClassForm } from "@/components/schools/DuplicateClassForm";
import { EditLessonsDialog } from "@/components/schools/EditLessonsDialog";
import { MyClass } from "@/components/schools/MyClass";
import { ClassSituationBadge } from "@/components/schools/SchoolBadges";
import { RegistrantsTab } from "@/components/registrants/RegistrantsTab";
import { BackToList, LoadFailed, LoadingBlocks, RecordHeader, RecordNotFound } from "@/components/schools/SchoolScreenParts";
import { StudentsTab } from "@/components/schools/StudentsTab";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useCopyRegistrationLink } from "@/hooks/use-copy-registration-link";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { FROM_DETAIL_STATE, rememberOpened } from "@/hooks/use-list-return-focus";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useClassLessons, useClassStudents, useSchoolClass } from "@/hooks/use-school-classes";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { useUrlState } from "@/hooks/use-url-state";
import { canSeeRoute } from "@/lib/access/access";
import { cameFromList } from "@/lib/cells/detail";
import { formatSpDate } from "@/lib/dates/sao-paulo";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import { isUuid } from "@/lib/ids";
import { requestLeave } from "@/lib/navigation/leave-guard";
import { refreshAfterClassWrite } from "@/lib/query-refresh";
import { ACTIVE_FILTERS, openRegistrations, pendingRegistrationFilters, type RegistrantFilters } from "@/lib/registrants/filters";
import type { ClassDetailRow } from "@/lib/schools/fields";
import {
  CLASSES_PATH,
  classPath,
  readAttendanceView,
  readClassTab,
  readLessonParam,
  readStudentFilter,
  schoolPath,
  writeAttendanceView,
  writeClassTab,
  type ClassTab,
  type StudentFilter,
} from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.class;
const TABS: readonly ClassTab[] = ["class", "registrations", "students", "attendance"];

type ClassDialog = "edit" | "duplicate" | "close" | "reopen" | "delete" | "lessons" | "cancel_registrations";

interface StaffClassProps {
  schoolClass: ClassDetailRow;
  refreshing: boolean;
  /** Excluída: as ações somem enquanto a tela volta para a lista. */
  leaving: boolean;
  onDeleted: () => void;
}

/** A turma para o gestor e o professor (T7): as abas Turma, Inscritos (com inscrição pelo app), Alunos e Chamada. */
function StaffClass({ schoolClass, refreshing, leaving, onDeleted }: StaffClassProps) {
  const classId = schoolClass.id ?? "";
  const navigate = useNavigate();
  const { params, update } = useUrlState();
  const isManager = schoolClass.viewer_role === "manager";
  const closed = schoolClass.is_closed === true;
  const canChange = isManager && !closed && !leaving;
  const hasRegistrations = schoolClass.has_registrations === true;
  const tabs = TABS.filter((option) => option !== "registrations" || hasRegistrations);
  const tab = readClassTab(params, isManager ? "manager" : "teacher", hasRegistrations);

  const lessons = useClassLessons(classId);
  const students = useClassStudents(classId);
  const today = useServerWeeks().data?.today ?? null;

  const headingRef = useHeadingFocus("class");
  const studentsTabRef = useRef<HTMLButtonElement>(null);
  const registrationsTabRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useReturnFocus(headingRef, schoolClass);
  // O bloqueio dentro de Inscritos some com a aba: o foco vai para Alunos depois da troca.
  const focusStudentsTab = useRef(false);
  useEffect(() => {
    if (!focusStudentsTab.current || tab !== "students") return;
    focusStudentsTab.current = false;
    studentsTabRef.current?.focus();
  });
  const [dialog, setDialog] = useState<ClassDialog | null>(null);
  const open = (next: ClassDialog) => (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    // Encerrar e excluir tiram a Chamada da tela: as marcações não salvas vêm antes.
    if (next === "close" || next === "delete") requestLeave(() => setDialog(next));
    else setDialog(next);
  };
  const close = () => setDialog(null);
  const showTab = (next: ClassTab, extra?: { lesson?: number; status?: StudentFilter }) =>
    update((current) => writeClassTab(current, next, extra));
  /** A saída de um bloqueio: a aba Alunos com o filtro, e o foco nela. */
  const showStudents = (status: StudentFilter) => {
    returnFocus.setOpener(studentsTabRef.current);
    showTab("students", { status });
    close();
  };
  /** O mesmo na aba Inscritos. */
  const showRegistrations = (filters: RegistrantFilters) => {
    returnFocus.setOpener(registrationsTabRef.current);
    update((current) => openRegistrations(writeClassTab(current, "registrations"), filters));
    close();
  };

  const link = useCopyRegistrationLink("class", classId);
  const canShare = schoolClass.registrations_enabled === true && !closed && !leaving;
  const copyLink = (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    void link.copy();
  };

  const actions: RowAction[] =
    isManager && !leaving
      ? [
          ...(canShare ? [{ label: ENROLLMENT_TEXTS.copyLink, icon: Link2, onSelect: copyLink }] : []),
          ...(closed ? [] : [{ label: TEXTS.edit, icon: Pencil, onSelect: open("edit") }]),
          ...(schoolClass.school_is_active ? [{ label: TEXTS.duplicate, icon: Copy, onSelect: open("duplicate") }] : []),
          closed
            ? { label: TEXTS.reopen, icon: LockOpen, onSelect: open("reopen") }
            : { label: TEXTS.close, icon: Lock, onSelect: open("close") },
          ...(schoolClass.has_registrations && !closed
            ? [{ label: TEXTS.cancelRegistrations, icon: CircleSlash, onSelect: open("cancel_registrations") }]
            : []),
          { label: TEXTS.delete, icon: Trash2, onSelect: open("delete") },
        ]
      : [];
  const dialogProps = { onClose: close, onCloseAutoFocus: returnFocus.onCloseAutoFocus };
  const openCreated = (id: string) => navigate(classPath(id, "class"));
  const closedOn = formatSpDate(schoolClass.closed_at);

  return (
    <div className="space-y-6">
      <RecordHeader
        ref={headingRef}
        back={<BackToList path={CLASSES_PATH} label={TEXTS.back} />}
        overline={
          <Link
            to={schoolPath(schoolClass.school_id ?? "")}
            className={cn(RECORD_LINK, "inline-flex min-h-11 items-center break-words text-sm text-muted-foreground underline md:min-h-0")}
          >
            {schoolClass.school_name}
          </Link>
        }
        title={schoolClass.name ?? ""}
        badge={<ClassSituationBadge closed={closed} />}
        actions={actions.length > 0 && <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(schoolClass.name ?? "")} actions={actions} />}
      />

      {/* O professor não tem o "⋯": só o link para divulgar a turma. */}
      {!isManager && canShare && (
        <Button type="button" variant="outline" className="h-11 w-full sm:w-auto md:h-9" onClick={(event) => copyLink(event.currentTarget)}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
          {ENROLLMENT_TEXTS.copyLink}
        </Button>
      )}

      {closed && (
        <Alert role="note">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="space-y-3">
            <p>{TEXTS.closedNotice(closedOn ?? "")}</p>
            {isManager && !leaving && (
              <Button type="button" variant="outline" className="h-11 md:h-9" onClick={(event) => open("reopen")(event.currentTarget)}>
                {TEXTS.reopenClass}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = tabs.find((option) => option === value);
          if (next) requestLeave(() => showTab(next));
        }}
      >
        <TabsList aria-label={TEXTS.tabsLabel} className={cn("grid h-auto w-full", hasRegistrations ? "grid-cols-4 sm:max-w-xl" : "grid-cols-3 sm:max-w-md")}>
          {tabs.map((option) => (
            <TabsTrigger
              key={option}
              ref={option === "students" ? studentsTabRef : option === "registrations" ? registrationsTabRef : undefined}
              value={option}
              className="h-11 px-1 md:h-9"
            >
              {TEXTS.tabs[option]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="class" className={cn("mt-6", refreshing && "opacity-60")} aria-busy={refreshing}>
          <ClassInfoTab
            schoolClass={schoolClass}
            lessons={lessons.data}
            lessonsFailed={lessons.isError}
            onRetryLessons={() => void lessons.refetch()}
            studentsCount={students.data?.length ?? null}
            canEdit={canChange}
            onEditLessons={open("lessons")}
            onCloseClass={open("close")}
            onOpenLesson={(lesson) => showTab("attendance", { lesson })}
          />
        </TabsContent>
        {hasRegistrations && (
          <TabsContent value="registrations" className="mt-6">
            <RegistrantsTab
              target={{ kind: "class", id: classId }}
              isManager={isManager}
              canChange={!closed && !leaving}
              today={today}
              onViewApproved={() => {
                focusStudentsTab.current = true;
                showStudents("approved");
              }}
            />
          </TabsContent>
        )}
        <TabsContent value="students" className="mt-6">
          <StudentsTab
            schoolClass={schoolClass}
            canChange={canChange}
            filter={readStudentFilter(params)}
            onFilterChange={(status) => showTab("students", { status })}
            lessons={lessons.data}
            lessonsFailed={lessons.isError}
            onRetryLessons={() => void lessons.refetch()}
            today={today}
            onCloseClass={open("close")}
          />
        </TabsContent>
        <TabsContent value="attendance" className="mt-6">
          <ClassAttendanceTab
            schoolClass={schoolClass}
            lessons={lessons.data}
            lessonsFailed={lessons.isError}
            onRetryLessons={() => void lessons.refetch()}
            lesson={readLessonParam(params)}
            onLessonChange={(lesson) => showTab("attendance", { lesson })}
            view={readAttendanceView(params)}
            onViewChange={(view) => update((current) => writeAttendanceView(current, view))}
            canEnroll={canChange}
          />
        </TabsContent>
      </Tabs>

      {dialog === "edit" && <ClassForm mode={{ kind: "edit", schoolClass }} {...dialogProps} />}
      {dialog === "duplicate" && <DuplicateClassForm schoolClass={schoolClass} onCreated={openCreated} {...dialogProps} />}
      {dialog === "lessons" && lessons.data && (
        <EditLessonsDialog schoolClass={schoolClass} lessons={lessons.data} today={today} {...dialogProps} />
      )}
      {dialog === "close" && (
        <CloseClassFlow
          schoolClass={schoolClass}
          onViewInProgress={() => showStudents("in_progress")}
          onViewRegistrations={() => showRegistrations(pendingRegistrationFilters(schoolClass))}
          {...dialogProps}
        />
      )}
      {dialog === "reopen" && <ReopenClassFlow schoolClass={schoolClass} {...dialogProps} />}
      {dialog === "cancel_registrations" && <CancelClassRegistrationsFlow schoolClass={schoolClass} {...dialogProps} />}
      {link.failedUrl && <CopyLinkDialog url={link.failedUrl} onClose={link.dismiss} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />}
      {dialog === "delete" && (
        <DeleteClassFlow
          schoolClass={schoolClass}
          onDeleted={onDeleted}
          onViewApproved={() => showStudents("approved")}
          onReopen={() => setDialog("reopen")}
          onViewRegistrations={() => showRegistrations(ACTIVE_FILTERS)}
          {...dialogProps}
        />
      )}
    </div>
  );
}

/**
 * A turma (T7) ou a "Minha turma" (T10), conforme o papel que a `school_classes_view` diz: o gestor, o
 * professor e o aluno abrem o mesmo endereço, e quem não é nenhum deles vê "não encontrada".
 */
const ClassDetail = () => {
  const { id = "" } = useParams();
  const valid = isUuid(id);
  const { access } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const query = useSchoolClass(id, { enabled: valid });
  const [leaving, setLeaving] = useState(false);
  const lastClass = useRef<ClassDetailRow | null>(null);
  if (query.data) lastClass.current = query.data;
  const schoolClass = query.data ?? (leaving ? lastClass.current : null);

  let view: "ready" | "not_found" | "error" | "loading" = "loading";
  if (schoolClass) view = "ready";
  else if (!valid || query.data === null) view = "not_found";
  else if (query.isError) view = "error";
  const headingRef = useHeadingFocus(view);
  const found = view === "ready";
  useEffect(() => {
    if (found) rememberOpened("classes", id);
  }, [found, id]);

  const afterDeleted = () => {
    setLeaving(true);
    queryClient.removeQueries({ queryKey: ["school_classes", "list"] });
    if (cameFromList(location.state)) navigate(-1);
    else navigate(CLASSES_PATH, { state: FROM_DETAIL_STATE });
    void refreshAfterClassWrite(queryClient);
  };

  if (schoolClass) {
    return (
      <AppLayout>
        {schoolClass.viewer_role === "student" ? (
          <MyClass key={id} schoolClass={schoolClass} />
        ) : (
          <StaffClass key={id} schoolClass={schoolClass} refreshing={query.isRefetching} leaving={leaving} onDeleted={afterDeleted} />
        )}
      </AppLayout>
    );
  }

  // Sem a lista de Turmas no menu, a volta é o início.
  const back = canSeeRoute(access, CLASSES_PATH) ? (
    <BackToList path={CLASSES_PATH} label={TEXTS.back} />
  ) : (
    <BackToList path="/" label={TEXTS.backToHome} />
  );
  return (
    <AppLayout>
      {view === "not_found" ? (
        <RecordNotFound ref={headingRef} title={TEXTS.title} message={TEXTS.notFound} back={back} />
      ) : (
        <div className="space-y-6">
          <RecordHeader ref={headingRef} back={back} title={TEXTS.title} />
          {view === "error" ? <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} /> : <LoadingBlocks count={4} />}
        </div>
      )}
    </AppLayout>
  );
};

export default ClassDetail;
