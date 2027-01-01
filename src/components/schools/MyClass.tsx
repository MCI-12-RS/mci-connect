import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { DetailSection } from "@/components/cells/detail/DetailSection";
import { ClassFacts, ClassMaterials } from "@/components/schools/ClassInfoTab";
import { LessonStateList } from "@/components/schools/LessonStateList";
import { ClassSituationBadge, EnrollmentStatusBadge } from "@/components/schools/SchoolBadges";
import { LoadFailed, LoadingBlocks, RecordHeader } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { useClassLessons, useOwnEnrollment } from "@/hooks/use-school-classes";
import type { ClassDetailRow } from "@/lib/schools/fields";
import { formatRate } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.myClass;

/** "Minha turma" (T10): o que o aluno vê da turma, sem os outros alunos, os motivos e as justificativas. */
export function MyClass({ schoolClass }: { schoolClass: ClassDetailRow }) {
  const navigate = useNavigate();
  const location = useLocation();
  const headingRef = useHeadingFocus("my_class");
  const lessons = useClassLessons(schoolClass.id ?? "");
  const enrollment = useOwnEnrollment(schoolClass.viewer_enrollment_id);
  const failed = lessons.isError || enrollment.isError;
  const ready = !!lessons.data && enrollment.data !== undefined;

  // Aberta por um endereço, a entrada anterior pode ser outro site: o início.
  const goBack = () => {
    if (location.key !== "default") navigate(-1);
    else navigate("/");
  };

  return (
    <div className="space-y-6">
      <RecordHeader
        ref={headingRef}
        back={
          <Button type="button" variant="ghost" className="-ml-3 h-11 px-3 md:h-9" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {TEXTS.back}
          </Button>
        }
        overline={<p className="break-words text-sm text-muted-foreground">{schoolClass.school_name}</p>}
        title={schoolClass.name ?? ""}
        badge={<ClassSituationBadge closed={schoolClass.is_closed === true} />}
      />
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-6">
          <DetailSection title={TEXTS.mySituation} className="border-t-0 pt-0 md:border-t md:pt-6">
            <div className="flex flex-wrap items-center gap-3">
              <EnrollmentStatusBadge status={schoolClass.viewer_status} gender={enrollment.data?.member_gender ?? null} />
              <p>{TEXTS.rate(formatRate(schoolClass.viewer_attendance_rate))}</p>
            </div>
            <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.students.note}</p>
          </DetailSection>
          <DetailSection title={SCHOOLS_TEXTS.class.details}>
            <ClassFacts schoolClass={schoolClass} />
          </DetailSection>
          <DetailSection title={SCHOOLS_TEXTS.class.materials}>
            <ClassMaterials materials={schoolClass.materials} />
          </DetailSection>
        </div>
        <DetailSection title={TEXTS.myAttendance}>
          {ready ? (
            <LessonStateList lessons={lessons.data ?? []} states={enrollment.data?.lesson_states ?? null} />
          ) : failed ? (
            <LoadFailed
              what={SCHOOLS_TEXTS.student.attendanceWhat}
              onRetry={() => {
                if (lessons.isError) void lessons.refetch();
                if (enrollment.isError) void enrollment.refetch();
              }}
            />
          ) : (
            <LoadingBlocks count={4} className="h-8 w-full" />
          )}
        </DetailSection>
      </div>
    </div>
  );
}
