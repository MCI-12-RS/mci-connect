// As colunas que as telas de Escolas e Turmas leem das views (ESC.02) e os tipos das linhas.
// Sem React. As colunas só do gestor (contagens, autoria) vêm nulas para os demais.

import type { Database } from "@/integrations/supabase/types";

type ViewRow<Name extends keyof Database["public"]["Views"]> = Database["public"]["Views"][Name]["Row"];

export type EnrollmentStatus = Database["public"]["Enums"]["school_enrollment_status"];
export type LessonState = Database["public"]["Enums"]["school_lesson_state"];

export const SCHOOL_LIST_SELECT =
  "id, name, description, primary_color, is_active, lessons_count, prerequisite_names, has_open_registrations";

export type SchoolListRow = Pick<
  ViewRow<"schools_view">,
  "id" | "name" | "description" | "primary_color" | "is_active" | "lessons_count" | "prerequisite_names" | "has_open_registrations"
>;

export const SCHOOL_DETAIL_SELECT =
  "id, name, description, primary_color, secondary_color, is_active, lessons_count, lesson_titles, prerequisite_ids, prerequisite_names, required_by_names, open_classes_count, closed_classes_count, certifications_count, image_path, receipt_prefix, has_open_registrations";

export type SchoolDetailRow = SchoolListRow &
  Pick<
    ViewRow<"schools_view">,
    | "secondary_color"
    | "lesson_titles"
    | "prerequisite_ids"
    | "required_by_names"
    | "open_classes_count"
    | "closed_classes_count"
    | "certifications_count"
    | "image_path"
    | "receipt_prefix"
  >;

export const CLASS_LIST_SELECT =
  "id, school_id, school_name, name, start_date, end_date, meeting_day, meeting_time, is_closed, teacher_names, viewer_role, viewer_is_teacher, students_count, has_open_lesson, registrations_enabled, registrations_awaiting_approval_count";

export type ClassListRow = Pick<
  ViewRow<"school_classes_view">,
  | "id"
  | "school_id"
  | "school_name"
  | "name"
  | "start_date"
  | "end_date"
  | "meeting_day"
  | "meeting_time"
  | "is_closed"
  | "teacher_names"
  | "viewer_role"
  | "viewer_is_teacher"
  | "students_count"
  | "has_open_lesson"
  | "registrations_enabled"
  | "registrations_awaiting_approval_count"
>;

export const CLASS_DETAIL_SELECT =
  "id, school_id, school_name, school_is_active, name, start_date, end_date, meeting_day, meeting_time, location, materials, is_closed, closed_at, lessons_count, teacher_ids, teacher_names, viewer_role, viewer_is_teacher, viewer_enrollment_id, viewer_status, viewer_attendance_rate, students_count, in_progress_count, approved_count, failed_count, school_locked, has_open_lesson, registrations_enabled, registrations_awaiting_approval_count, has_registrations, is_paid, registrations_pending_payment_count, registrations_pending_enrollment_count";

export type ClassDetailRow = ClassListRow &
  Pick<
    ViewRow<"school_classes_view">,
    | "school_is_active"
    | "location"
    | "materials"
    | "closed_at"
    | "lessons_count"
    | "teacher_ids"
    | "viewer_enrollment_id"
    | "viewer_status"
    | "viewer_attendance_rate"
    | "in_progress_count"
    | "approved_count"
    | "failed_count"
    | "school_locked"
    | "has_registrations"
    | "is_paid"
    | "registrations_pending_payment_count"
    | "registrations_pending_enrollment_count"
  >;

export const CLASS_LESSON_SELECT =
  "id, position, title, lesson_date, opens_on, attendance_open, has_attendance, recorded_count";

export type ClassLessonRow = Pick<
  ViewRow<"school_class_lessons_view">,
  "id" | "position" | "title" | "lesson_date" | "opens_on" | "attendance_open" | "has_attendance" | "recorded_count"
>;

export const ENROLLMENT_SELECT =
  "id, class_id, member_id, status, class_name, school_name, member_name, member_gender, member_is_active, is_self, status_reason, status_changed_at, status_changed_by_name, present_count, absent_count, not_recorded_count, attendance_rate, lesson_states, member_certified_on, is_certification_source, fallback_class_name, fallback_approved_on, search_text, member_in_consolidation, is_direct";

/** Uma turma com inscrições para quem vê a escola (`school_open_classes`). O gerador de tipos não marca o que vem nulo. */
type OpenClassResult = Database["public"]["Functions"]["school_open_classes"]["Returns"][number];
export type OpenClassRow = Pick<OpenClassResult, "id" | "name" | "start_date" | "end_date" | "teacher_names"> & {
  [Key in "meeting_day" | "meeting_time" | "location" | "amount" | "last_day" | "blocked_code"]: OpenClassResult[Key] | null;
};

export type EnrollmentRow = Pick<
  ViewRow<"school_enrollments_view">,
  | "id"
  | "class_id"
  | "member_id"
  | "status"
  | "class_name"
  | "school_name"
  | "member_name"
  | "member_gender"
  | "member_is_active"
  | "is_self"
  | "status_reason"
  | "status_changed_at"
  | "status_changed_by_name"
  | "present_count"
  | "absent_count"
  | "not_recorded_count"
  | "attendance_rate"
  | "lesson_states"
  | "member_certified_on"
  | "is_certification_source"
  | "fallback_class_name"
  | "fallback_approved_on"
  | "search_text"
  | "member_in_consolidation"
  | "is_direct"
>;

export type AttendanceStatus = Database["public"]["Enums"]["school_attendance_status"];

/** A presença gravada de cada aluno numa aula; a justificativa da própria linha vem nula. */
export const LESSON_ATTENDANCE_SELECT = "enrollment_id, status, justification";

export type LessonAttendanceRow = Pick<ViewRow<"school_attendance_view">, "enrollment_id" | "status" | "justification">;

/** As "Escolas concluídas" de um membro; a observação e quem concedeu só vêm para o gestor. */
export const CERTIFICATION_SELECT =
  "id, member_id, school_id, source, completed_on, school_name, class_id, class_name, notes, revoke_fallback_class_name, revoke_fallback_approved_on";

export type CertificationRow = Pick<
  ViewRow<"member_certifications_view">,
  | "id"
  | "member_id"
  | "school_id"
  | "source"
  | "completed_on"
  | "school_name"
  | "class_id"
  | "class_name"
  | "notes"
  | "revoke_fallback_class_name"
  | "revoke_fallback_approved_on"
>;

/** As turmas em que um membro é ou foi aluno, as que a pessoa vê. */
export const MEMBER_CLASS_SELECT = "id, class_id, class_name, school_name, status, member_gender, class_start_date, class_end_date";

export type MemberClassRow = Pick<
  ViewRow<"school_enrollments_view">,
  "id" | "class_id" | "class_name" | "school_name" | "status" | "member_gender" | "class_start_date" | "class_end_date"
>;
