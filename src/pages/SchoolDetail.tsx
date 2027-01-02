import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Award, Info, PauseCircle, Pencil, PlayCircle, Plus, Trash2 } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { DetailSection } from "@/components/cells/detail/DetailSection";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { EntityImage } from "@/components/images/EntityImage";
import { ClassForm } from "@/components/schools/ClassForm";
import { GrantCertificationForm } from "@/components/schools/GrantCertificationForm";
import { ClassCard } from "@/components/schools/ClassLists";
import { OpenClassCard } from "@/components/schools/OpenClassCard";
import { SchoolStatusBadge } from "@/components/schools/SchoolBadges";
import { DeleteSchoolFlow, SetSchoolActiveFlow } from "@/components/schools/SchoolFlows";
import { SchoolForm } from "@/components/schools/SchoolForm";
import {
  BackToList,
  LoadFailed,
  LoadingBlocks,
  RecordHeader,
  RecordNotFound,
  SchoolColorBand,
} from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { FROM_DETAIL_STATE, rememberOpened } from "@/hooks/use-list-return-focus";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useClassesOfSchool, useSchoolOpenClasses } from "@/hooks/use-school-classes";
import { useSchool } from "@/hooks/use-schools";
import { canCreateSchools, canManageSchools } from "@/lib/access/access";
import { cameFromList } from "@/lib/cells/detail";
import { isUuid } from "@/lib/ids";
import { refreshAfterSchoolWrite } from "@/lib/query-refresh";
import type { SchoolDetailRow } from "@/lib/schools/fields";
import { classPath, schoolClassesPath, SCHOOLS_PATH } from "@/lib/schools/filters";
import { schoolColorStyle } from "@/lib/schools/school-form";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.school;

type SchoolDialog = "edit" | "active" | "delete" | "new_class" | "grant";

/**
 * As turmas da escola (T2): todas para o gestor; para os demais, as que a pessoa leciona e as que
 * recebem inscrições (ESC-39). Sem nenhuma, só o gestor vê a seção.
 */
function SchoolClasses({ school, canManage, onNewClass }: { school: SchoolDetailRow; canManage: boolean; onNewClass: (opener: HTMLElement) => void }) {
  const query = useClassesOfSchool(school.id ?? "");
  const openClasses = useSchoolOpenClasses(school.id ?? "", { enabled: !canManage });
  const rows = query.data?.rows ?? [];
  const taught = new Set(rows.map((schoolClass) => schoolClass.id));
  const others = (openClasses.data ?? []).filter((openClass) => !taught.has(openClass.id));
  const failed = [query, openClasses].filter((read) => read.isError && !read.data);
  const loading = query.isPending || (!canManage && openClasses.isPending);
  if (!canManage && rows.length + others.length === 0 && failed.length === 0) return null;
  const refreshing = query.isRefetching || openClasses.isRefetching;
  const color = schoolColorStyle(school.primary_color)?.backgroundColor;
  const borderStyle = color ? { borderLeftColor: color } : undefined;
  const card = "rounded-lg border border-l-4 border-l-primary bg-card";
  return (
    <section aria-labelledby="school-classes" className="space-y-3 border-t pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="school-classes" className="text-lg font-semibold">
          {TEXTS.classes}
        </h2>
        {canManage && school.is_active && (
          <Button variant="outline" className="h-11 md:h-10" onClick={(event) => onNewClass(event.currentTarget)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {TEXTS.newClass}
          </Button>
        )}
      </div>
      {failed.length > 0 ? (
        <LoadFailed what={TEXTS.classesWhat} onRetry={() => failed.forEach((read) => void read.refetch())} />
      ) : loading ? (
        <LoadingBlocks count={2} className="h-28 w-full" />
      ) : rows.length + others.length === 0 ? (
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.classes.empty}</p>
      ) : (
        <>
          <ul className={cn("grid gap-3 lg:grid-cols-2", refreshing && "opacity-60")} aria-busy={refreshing}>
            {rows.map((schoolClass) => (
              <ClassCard key={schoolClass.id} schoolClass={schoolClass} showSchool={false} style={borderStyle} className={card} />
            ))}
            {others.map((openClass) => (
              <OpenClassCard key={openClass.id} openClass={openClass} style={borderStyle} className={cn(card, "space-y-2 px-4 py-4")} />
            ))}
          </ul>
          {(query.data?.total ?? 0) > rows.length && (
            <Button asChild variant="link" className="h-11 px-0 text-foreground underline">
              <Link to={schoolClassesPath(school.id ?? "")}>{TEXTS.allClasses}</Link>
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** A página da escola (T2). */
const SchoolDetail = () => {
  const { id = "" } = useParams();
  const valid = isUuid(id);
  const { access } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const query = useSchool(id, { enabled: valid });
  const [dialog, setDialog] = useState<SchoolDialog | null>(null);
  // Depois de excluir, a tela volta para a lista sem passar por "não encontrada".
  const [leaving, setLeaving] = useState(false);
  const lastSchool = useRef<SchoolDetailRow | null>(null);
  if (query.data) lastSchool.current = query.data;
  const school = query.data ?? (leaving ? lastSchool.current : null);

  let view: "ready" | "not_found" | "error" | "loading" = "loading";
  if (school) view = "ready";
  else if (!valid || query.data === null) view = "not_found";
  else if (query.isError) view = "error";
  const headingRef = useHeadingFocus(view);
  const found = view === "ready";
  useEffect(() => {
    if (found) rememberOpened("schools", id);
  }, [found, id]);
  const returnFocus = useReturnFocus(headingRef, query.data);
  const back = <BackToList path={SCHOOLS_PATH} label={TEXTS.back} />;

  if (view === "not_found") {
    return (
      <AppLayout>
        <RecordNotFound ref={headingRef} title={TEXTS.title} message={TEXTS.notFound} back={back} />
      </AppLayout>
    );
  }
  if (!school) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <RecordHeader ref={headingRef} back={back} title={TEXTS.title} />
          {view === "error" ? <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} /> : <LoadingBlocks count={3} />}
        </div>
      </AppLayout>
    );
  }

  const canManage = canManageSchools(access) && !leaving;
  const canDelete = canCreateSchools(access) && !leaving;
  const open = (next: SchoolDialog) => (opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    setDialog(next);
  };
  const close = () => setDialog(null);
  const afterDeleted = () => {
    setLeaving(true);
    queryClient.removeQueries({ queryKey: ["schools", "list"] });
    if (cameFromList(location.state)) navigate(-1);
    else navigate(SCHOOLS_PATH, { state: FROM_DETAIL_STATE });
    void refreshAfterSchoolWrite(queryClient);
  };

  const actions: RowAction[] = canManage
    ? [
        { label: TEXTS.edit, icon: Pencil, onSelect: open("edit") },
        school.is_active
          ? { label: TEXTS.deactivate, icon: PauseCircle, onSelect: open("active") }
          : { label: TEXTS.reactivate, icon: PlayCircle, onSelect: open("active") },
        ...(canDelete ? [{ label: TEXTS.delete, icon: Trash2, onSelect: open("delete") }] : []),
      ]
    : [];
  const lessonTitles = school.lesson_titles ?? [];
  const lessonsCount = school.lessons_count ?? 0;
  const requiredBy = school.required_by_names ?? [];

  return (
    <AppLayout>
      <div className="space-y-6">
        {school.image_path && (
          <EntityImage path={school.image_path} title={school.name ?? ""} className="rounded-lg md:max-w-2xl" />
        )}
        <SchoolColorBand primary={school.primary_color} secondary={school.secondary_color} />
        <RecordHeader
          ref={headingRef}
          back={back}
          title={school.name ?? ""}
          badge={
            <>
              {school.is_active === false && <SchoolStatusBadge active={false} />}
              {school.has_open_registrations && <TargetStateBadge state="open" />}
            </>
          }
          actions={actions.length > 0 && <RowActionsMenu label={SCHOOLS_TEXTS.actionsLabel(school.name ?? "")} actions={actions} />}
        />
        {canManage && (
          <Button type="button" variant="outline" className="h-11 w-full sm:w-auto md:h-9" onClick={(event) => open("grant")(event.currentTarget)}>
            <Award className="h-4 w-4" aria-hidden="true" />
            {SCHOOLS_TEXTS.memberSchools.grant}
          </Button>
        )}
        {canManage && school.is_active === false && (
          <Alert role="note">
            <Info className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{TEXTS.inactiveNotice}</AlertDescription>
          </Alert>
        )}
        {school.description && <p className="max-w-prose whitespace-pre-wrap break-words">{school.description}</p>}

        <div className={cn("space-y-6 md:grid md:grid-cols-2 md:gap-6 md:space-y-0", query.isRefetching && "opacity-60")} aria-busy={query.isRefetching}>
          <DetailSection title={TEXTS.lessons(lessonsCount)}>
            <ol className="space-y-2 text-sm">
              {Array.from({ length: lessonsCount }, (_, index) => (
                <li key={index} className="flex gap-3">
                  <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{index + 1}</span>
                  <span className={cn("min-w-0 break-words", !lessonTitles[index] && "text-muted-foreground")}>
                    {lessonTitles[index] || TEXTS.untitledLesson}
                  </span>
                </li>
              ))}
            </ol>
          </DetailSection>
          <DetailSection title={TEXTS.prerequisites}>
            {school.prerequisite_names?.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {school.prerequisite_names.map((name) => (
                  <li key={name} className="break-words">
                    {name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{TEXTS.noPrerequisites}</p>
            )}
            {canManage && requiredBy.length > 0 && (
              <div className="space-y-1 pt-2 text-sm">
                <h3 className="font-sans font-medium">{TEXTS.requiredBy}</h3>
                <p className="break-words">{requiredBy.join(", ")}</p>
              </div>
            )}
          </DetailSection>
        </div>

        <SchoolClasses school={school} canManage={canManage} onNewClass={open("new_class")} />
      </div>

      {dialog === "edit" && <SchoolForm school={school} onClose={close} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />}
      {dialog === "active" && <SetSchoolActiveFlow school={school} onClose={close} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />}
      {dialog === "delete" && (
        <DeleteSchoolFlow
          school={school}
          onClose={close}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          onDeleted={afterDeleted}
          onDeactivate={() => setDialog("active")}
        />
      )}
      {dialog === "grant" && (
        <GrantCertificationForm
          school={{ id: school.id ?? "", name: school.name ?? "" }}
          onClose={close}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
      {dialog === "new_class" && (
        <ClassForm
          mode={{ kind: "create", school: { id: school.id ?? "", name: school.name ?? "", lessonsCount: school.lessons_count } }}
          onClose={close}
          onCreated={(classId) => navigate(classPath(classId, "class"))}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
    </AppLayout>
  );
};

export default SchoolDetail;
