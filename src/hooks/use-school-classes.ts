import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows, fetchListPage, withSearch, type ListParams, type ListResult } from "@/lib/list-query";
import { toRange } from "@/lib/pagination";
import {
  CLASS_DETAIL_SELECT,
  CLASS_LESSON_SELECT,
  CLASS_LIST_SELECT,
  ENROLLMENT_SELECT,
  type ClassDetailRow,
  type ClassLessonRow,
  type ClassListRow,
  type EnrollmentRow,
  type OpenClassRow,
} from "@/lib/schools/fields";
import type { ClassFilters } from "@/lib/schools/filters";
import { toSearchPatterns } from "@/lib/search";

// As leituras de Turmas (ESC.02, T2, T4, T7, T8 e T10), sempre pelas views, que já trazem só o que a
// pessoa vê: o gestor, todas; o professor, as dele; o aluno, as próprias.

/**
 * As turmas da página, as abertas primeiro e as mais recentes antes, com o total exato (T4). A lista
 * é do gestor e do professor: a turma em que a pessoa só é aluna abre pelo endereço dela (T10).
 */
export function useClassesList({ page, pageSize, search }: ListParams, filters: ClassFilters) {
  return useQuery({
    queryKey: ["school_classes", "list", { page, pageSize, search, filters }],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult<ClassListRow>> => {
      const patterns = toSearchPatterns(search);
      const [from, to] = toRange(page, pageSize);
      let rows = withSearch(
        supabase.from("school_classes_view").select(CLASS_LIST_SELECT, { count: "exact" }),
        patterns,
      ).in("viewer_role", ["manager", "teacher"]);
      if (filters.school) rows = rows.eq("school_id", filters.school);
      if (filters.status) rows = rows.eq("is_closed", filters.status === "closed");
      return fetchListPage<ClassListRow>(
        rows.order("is_closed").order("start_date", { ascending: false }).order("id").range(from, to),
        () => {
          let total = withSearch(
            supabase.from("school_classes_view").select("id", { count: "exact", head: true }),
            patterns,
          ).in("viewer_role", ["manager", "teacher"]);
          if (filters.school) total = total.eq("school_id", filters.school);
          if (filters.status) total = total.eq("is_closed", filters.status === "closed");
          return total;
        },
      );
    },
  });
}

/** Quantas turmas a página da escola mostra; as demais ficam em Turmas, com o filtro da escola. */
export const SCHOOL_PAGE_CLASSES = 20;

/** As turmas de uma escola na página dela (T2): todas para o gestor e as que o professor leciona. */
export function useClassesOfSchool(schoolId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["school_classes", "by_school", schoolId],
    enabled,
    queryFn: async (): Promise<ListResult<ClassListRow>> => {
      const { data, count, error } = await supabase
        .from("school_classes_view")
        .select(CLASS_LIST_SELECT, { count: "exact" })
        .eq("school_id", schoolId)
        .in("viewer_role", ["manager", "teacher"])
        .order("is_closed")
        .order("start_date", { ascending: false })
        .order("id")
        .limit(SCHOOL_PAGE_CLASSES);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? 0 };
    },
  });
}

/** As turmas com inscrições de uma escola, para quem não cuida dela (T2, ESC-39), já ordenadas. */
export function useSchoolOpenClasses(schoolId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["school_classes", "open", schoolId],
    enabled,
    queryFn: async (): Promise<OpenClassRow[]> => {
      const { data, error } = await supabase.rpc("school_open_classes", { _school_id: schoolId });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Uma turma; `null` se ela não existe, foi excluída ou não é visível. `fresh`: relê ao montar, mesmo com a
 * turma no cache (o formulário de edição, `useOpeningRead`).
 */
export function useSchoolClass(classId: string | null, { enabled = true, fresh = false } = {}) {
  return useQuery({
    queryKey: ["school_classes", "detail", classId],
    enabled: enabled && !!classId,
    refetchOnMount: fresh ? "always" : true,
    queryFn: async (): Promise<ClassDetailRow | null> => {
      const { data, error } = await supabase
        .from("school_classes_view")
        .select(CLASS_DETAIL_SELECT)
        .eq("id", classId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** As aulas da turma, na ordem. */
export function useClassLessons(classId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["school_classes", "lessons", classId],
    enabled,
    queryFn: async (): Promise<ClassLessonRow[]> => {
      const { data, error } = await supabase
        .from("school_class_lessons_view")
        .select(CLASS_LESSON_SELECT)
        .eq("class_id", classId)
        .order("position");
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Todos os alunos da turma, por nome, sem o corte do PostgREST (T8). */
export function useClassStudents(classId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["school_enrollments", "class", classId],
    enabled,
    queryFn: (): Promise<EnrollmentRow[]> =>
      fetchAllRows<EnrollmentRow>((from, to) =>
        supabase
          .from("school_enrollments_view")
          .select(ENROLLMENT_SELECT)
          .eq("class_id", classId)
          .order("member_name")
          .order("id")
          .range(from, to),
      ),
  });
}

/** A própria matrícula (T10). */
export function useOwnEnrollment(enrollmentId: string | null) {
  return useQuery({
    queryKey: ["school_enrollments", "own", enrollmentId],
    enabled: !!enrollmentId,
    queryFn: async (): Promise<EnrollmentRow | null> => {
      const { data, error } = await supabase
        .from("school_enrollments_view")
        .select(ENROLLMENT_SELECT)
        .eq("id", enrollmentId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** A justificativa de uma falta, pela aula (T8). */
export type JustificationByLesson = ReadonlyMap<string, string>;

/** As justificativas de um aluno, pelo id da aula; só gestor e professor as leem. */
export function useStudentJustifications(enrollmentId: string | null) {
  return useQuery({
    queryKey: ["school_enrollments", "justifications", enrollmentId],
    enabled: !!enrollmentId,
    queryFn: async (): Promise<JustificationByLesson> => {
      const { data, error } = await supabase
        .from("school_attendance_view")
        .select("class_lesson_id, justification")
        .eq("enrollment_id", enrollmentId);
      if (error) throw error;
      return new Map(
        (data ?? []).flatMap((row): [string, string][] =>
          row.class_lesson_id && row.justification ? [[row.class_lesson_id, row.justification]] : [],
        ),
      );
    },
  });
}
