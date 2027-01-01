import { useQuery } from "@tanstack/react-query";
import { FormDialog } from "@/components/form/FormDialog";
import { ClassForm } from "@/components/schools/ClassForm";
import { LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { findActiveTeachers } from "@/hooks/use-person-options";
import { useSchool } from "@/hooks/use-schools";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { classTeachers, duplicateClass } from "@/lib/schools/class-form";
import type { ClassDetailRow } from "@/lib/schools/fields";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.classForm;

interface DuplicateClassFormProps {
  schoolClass: ClassDetailRow;
  onClose: () => void;
  onCreated: (classId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * "Duplicar" (GER-04): antes de abrir o formulário, confere quais professores continuam ativos,
 * quantas aulas a escola tem hoje e a data do servidor. Se a conferência dos professores falhar, eles
 * não são copiados, e o formulário avisa.
 */
export function DuplicateClassForm({ schoolClass, onClose, onCreated, onCloseAutoFocus }: DuplicateClassFormProps) {
  const teachers = classTeachers(schoolClass);
  const activeTeachers = useQuery({
    queryKey: ["school_people", "active_teachers", schoolClass.id],
    queryFn: () => findActiveTeachers(teachers),
    gcTime: 0,
    retry: 1,
  });
  const school = useSchool(schoolClass.school_id);
  const weeks = useServerWeeks();

  if (activeTeachers.isPending || school.isPending || weeks.isPending) {
    return (
      <FormDialog title={TEXTS.duplicateTitle} texts={SCHOOL_DIALOG_TEXTS} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}>
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {TEXTS.duplicating}
        </p>
        <LoadingBlocks count={4} className="h-11 w-full" />
      </FormDialog>
    );
  }

  const { values, dropped } = duplicateClass(schoolClass, {
    today: weeks.data?.today ?? null,
    activeTeacherIds: activeTeachers.data ?? new Set(),
    lessonsCount: school.data?.lessons_count ?? null,
  });
  let notice: string | null = null;
  if (activeTeachers.isError) notice = TEXTS.teachersCheckFailed;
  else if (dropped.length > 0) notice = TEXTS.teachersDropped(dropped.map((teacher) => teacher.name));

  return (
    <ClassForm
      mode={{ kind: "duplicate", values, notice }}
      onClose={onClose}
      onCreated={onCreated}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
