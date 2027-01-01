import type { ClassDetailRow, ClassLessonRow, EnrollmentRow, SchoolDetailRow } from "@/lib/schools/fields";

// Linhas das views de Escolas e Turmas para os testes (ESC.02).

export const SCHOOL_ID = "aaaaaaaa-0000-4000-8000-000000000001";
export const CLASS_ID = "bbbbbbbb-0000-4000-8000-000000000001";

export const schoolRow = (overrides: Partial<SchoolDetailRow> = {}): SchoolDetailRow => ({
  id: SCHOOL_ID,
  name: "Pré-Encontro",
  description: "Preparação.",
  primary_color: null,
  secondary_color: null,
  is_active: true,
  lessons_count: 2,
  lesson_titles: ["Boas-vindas", ""],
  prerequisite_ids: [],
  prerequisite_names: [],
  required_by_names: [],
  open_classes_count: 0,
  closed_classes_count: 0,
  certifications_count: 0,
  ...overrides,
});

export const classRow = (overrides: Partial<ClassDetailRow> = {}): ClassDetailRow => ({
  id: CLASS_ID,
  school_id: SCHOOL_ID,
  school_name: "Pré-Encontro",
  school_is_active: true,
  name: "2027.1",
  start_date: "2027-02-01",
  end_date: "2027-04-30",
  meeting_day: "Quarta",
  meeting_time: "20:00:00",
  location: null,
  materials: null,
  is_closed: false,
  closed_at: null,
  lessons_count: 2,
  teacher_ids: ["t1"],
  teacher_names: ["Paulo Ramos"],
  viewer_role: "manager",
  viewer_is_teacher: false,
  viewer_enrollment_id: null,
  viewer_status: null,
  viewer_attendance_rate: null,
  students_count: 2,
  in_progress_count: 2,
  approved_count: 0,
  failed_count: 0,
  school_locked: true,
  has_open_lesson: true,
  ...overrides,
});

export const lessonRow = (position: number, overrides: Partial<ClassLessonRow> = {}): ClassLessonRow => ({
  id: `lesson-${position}`,
  position,
  title: `Aula ${position}`,
  lesson_date: null,
  opens_on: "2027-02-01",
  attendance_open: true,
  has_attendance: false,
  recorded_count: 0,
  ...overrides,
});

export const enrollmentRow = (id: string, name: string, overrides: Partial<EnrollmentRow> = {}): EnrollmentRow => ({
  id,
  class_id: CLASS_ID,
  member_id: `member-${id}`,
  status: "in_progress",
  class_name: "2027.1",
  school_name: "Pré-Encontro",
  member_name: name,
  member_gender: "M",
  member_is_active: true,
  is_self: false,
  status_reason: null,
  status_changed_at: null,
  status_changed_by_name: null,
  present_count: 1,
  absent_count: 0,
  not_recorded_count: 1,
  attendance_rate: 100,
  lesson_states: ["present", null],
  member_certified_on: null,
  is_certification_source: false,
  fallback_class_name: null,
  fallback_approved_on: null,
  search_text: name.toLowerCase(),
  ...overrides,
});
