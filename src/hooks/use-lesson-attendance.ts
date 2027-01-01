import { useQuery, type QueryKey } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/list-query";
import { LESSON_ATTENDANCE_SELECT, type LessonAttendanceRow } from "@/lib/schools/fields";

/** A chave fica na raiz das turmas: toda gravação de Escolas a recarrega (`refreshAfterSchoolWrite`). */
export const lessonAttendanceKey = (lessonId: string): QueryKey => ["school_classes", "attendance", lessonId];

export function fetchLessonAttendance(lessonId: string, signal: AbortSignal): Promise<LessonAttendanceRow[]> {
  return fetchAllRows<LessonAttendanceRow>((from, to) =>
    supabase
      .from("school_attendance_view")
      .select(LESSON_ATTENDANCE_SELECT)
      .eq("class_lesson_id", lessonId)
      .order("enrollment_id")
      .range(from, to)
      .abortSignal(signal),
  );
}

/** As presenças gravadas de uma aula (T9), de todos os alunos que a pessoa vê. */
export function useLessonAttendance(lessonId: string) {
  return useQuery({
    queryKey: lessonAttendanceKey(lessonId),
    enabled: lessonId !== "",
    queryFn: ({ signal }) => fetchLessonAttendance(lessonId, signal),
  });
}
