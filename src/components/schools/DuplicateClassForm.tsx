import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormDialog } from "@/components/form/FormDialog";
import { ClassForm } from "@/components/schools/ClassForm";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { useClassEnrollmentConfig } from "@/hooks/use-enrollment-config";
import { useOpeningRead } from "@/hooks/use-opening-read";
import { findActiveTeachers } from "@/hooks/use-person-options";
import { useSchoolClass } from "@/hooks/use-school-classes";
import { useSchool } from "@/hooks/use-schools";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { classTeachers, duplicateClass, type ClassFormValues } from "@/lib/schools/class-form";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.classForm;

interface DuplicateClassFormProps {
  classId: string;
  onClose: () => void;
  onCreated: (classId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * "Duplicar" (GER-04): antes de abrir o formulário, relê a turma e confere quais professores continuam ativos,
 * quantas aulas a escola tem hoje e a data do servidor. Se a conferência dos professores falhar, eles
 * não são copiados, e o formulário avisa. Aberto, ele não volta a carregar: uma releitura não pode
 * desmontá-lo e perder o que a pessoa digitou.
 */
export function DuplicateClassForm({ classId, onClose, onCreated, onCloseAutoFocus }: DuplicateClassFormProps) {
  const classQuery = useSchoolClass(classId, { fresh: true });
  const source = useOpeningRead(classQuery);
  const schoolClass = source.state === "ready" ? source.data : null;
  const activeTeachers = useQuery({
    queryKey: ["school_people", "active_teachers", classId],
    enabled: schoolClass !== null,
    queryFn: () => findActiveTeachers(schoolClass ? classTeachers(schoolClass) : []),
    gcTime: 0,
    retry: 1,
  });
  const school = useSchool(schoolClass?.school_id ?? null);
  const weeks = useServerWeeks();
  const enrollment = useClassEnrollmentConfig(classId);
  const [opened, setOpened] = useState<{ sourceName: string; values: ClassFormValues; notice: string | null } | null>(null);

  const loading = activeTeachers.isPending || school.isPending || weeks.isPending;
  if (!opened && schoolClass && !loading && enrollment.data) {
    const { values, dropped } = duplicateClass(schoolClass, {
      today: weeks.data?.today ?? null,
      activeTeacherIds: activeTeachers.data ?? new Set(),
      lessonsCount: school.data?.lessons_count ?? null,
      settings: enrollment.data.settings,
    });
    let notice: string | null = null;
    if (activeTeachers.isError) notice = TEXTS.teachersCheckFailed;
    else if (dropped.length > 0) notice = TEXTS.teachersDropped(dropped.map((teacher) => teacher.name));
    setOpened({ sourceName: schoolClass.name ?? "", values, notice });
  }

  if (!opened) {
    return (
      <FormDialog title={TEXTS.duplicateTitle} texts={SCHOOL_DIALOG_TEXTS} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}>
        {enrollment.isError || source.state === "failed" ? (
          <LoadFailed
            what={SCHOOLS_TEXTS.class.what}
            onRetry={() => {
              if (enrollment.isError) void enrollment.refetch();
              if (source.state === "failed") void classQuery.refetch();
            }}
          />
        ) : (
          <>
            <p role="status" className="mb-4 text-sm text-muted-foreground">
              {TEXTS.duplicating}
            </p>
            <LoadingBlocks count={4} className="h-11 w-full" />
          </>
        )}
      </FormDialog>
    );
  }

  return (
    <ClassForm
      mode={{ kind: "duplicate", ...opened }}
      onClose={onClose}
      onCreated={onCreated}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
