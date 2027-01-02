// O formulário da turma (T5) e a duplicação (GER-04): valores, conferência e o corpo da
// `save_school_class`. Sem React. A regra vale no banco; aqui ela só dá o retorno na hora.

import type { Database } from "@/integrations/supabase/types";
import { isCompleteIsoDate } from "@/lib/dates/sao-paulo";
import {
  duplicateEnrollment,
  emptyEnrollment,
  ENROLLMENT_FIELDS,
  enrollmentFromSettings,
  toEnrollmentPayload,
  validateEnrollment,
  type EnrollmentContext,
  type EnrollmentField,
  type EnrollmentSettings,
  type EnrollmentValues,
} from "@/lib/enrollment/config";
import { isValidHhmm, toHhmm } from "@/lib/time/hhmm";
import type { ClassDetailRow } from "./fields";
import { SCHOOLS_TEXTS } from "./texts";

const TEXTS = SCHOOLS_TEXTS.classForm;

export type SaveClassArgs = Database["public"]["Functions"]["save_school_class"]["Args"];

export interface PersonRef {
  id: string;
  name: string;
}

/** A escola escolhida, com quantas aulas a turma recebe dela (`null`: ainda não se sabe). */
export interface ClassSchoolRef {
  id: string;
  name: string;
  lessonsCount: number | null;
}

export interface ClassFormValues {
  school: ClassSchoolRef | null;
  name: string;
  startDate: string;
  endDate: string;
  meetingDay: string;
  meetingTime: string;
  location: string;
  teachers: PersonRef[];
  materials: string;
  /** "Inscrição pelo app" (T5, T6). */
  enrollment: EnrollmentValues;
}

/** Os campos que mostram erro, na ordem da tela (P22); os nomes são os `field` do banco. */
const CLASS_FIELDS = [
  "school_id",
  "name",
  "start_date",
  "end_date",
  "meeting_day",
  "meeting_time",
  "location",
  "teacher_ids",
  "materials",
] as const;
export type ClassFormField = (typeof CLASS_FIELDS)[number] | EnrollmentField;
export const CLASS_FORM_FIELDS: readonly ClassFormField[] = [...CLASS_FIELDS, ...ENROLLMENT_FIELDS];
export type ClassFormErrors = Partial<Record<ClassFormField, string>>;

export function emptyClassForm(school: ClassSchoolRef | null = null): ClassFormValues {
  return {
    school,
    name: "",
    startDate: "",
    endDate: "",
    meetingDay: "",
    meetingTime: "",
    location: "",
    teachers: [],
    materials: "",
    enrollment: emptyEnrollment("class"),
  };
}

/** Os professores da turma, com o nome de cada um. */
export function classTeachers(row: Pick<ClassDetailRow, "teacher_ids" | "teacher_names">): PersonRef[] {
  return (row.teacher_ids ?? []).map((id, index) => ({ id, name: row.teacher_names?.[index] ?? "" }));
}

export function classFormFromRow(row: ClassDetailRow, settings: EnrollmentSettings | null): ClassFormValues {
  return {
    school: row.school_id ? { id: row.school_id, name: row.school_name ?? "", lessonsCount: row.lessons_count } : null,
    name: row.name ?? "",
    startDate: row.start_date ?? "",
    endDate: row.end_date ?? "",
    meetingDay: row.meeting_day ?? "",
    meetingTime: toHhmm(row.meeting_time),
    location: row.location ?? "",
    teachers: classTeachers(row),
    materials: row.materials ?? "",
    enrollment: enrollmentFromSettings("class", settings),
  };
}

/** A cópia da turma (GER-04): o formulário preenchido e os professores que ficaram de fora. */
export interface ClassDuplicate {
  values: ClassFormValues;
  dropped: PersonRef[];
}

/**
 * "Duplicar" (GER-04): nome e material vazios; a data que já passou (ou sem o "hoje" do servidor para
 * conferir) fica vazia, inclusive as das inscrições; só os professores ainda ativos; as aulas são as de
 * hoje da escola.
 */
export function duplicateClass(
  row: ClassDetailRow,
  {
    today,
    activeTeacherIds,
    lessonsCount,
    settings,
  }: {
    today: string | null;
    activeTeacherIds: ReadonlySet<string>;
    lessonsCount: number | null;
    settings: EnrollmentSettings | null;
  },
): ClassDuplicate {
  const source = classFormFromRow(row, settings);
  const future = (date: string) => (today && date >= today ? date : "");
  return {
    values: {
      ...source,
      school: source.school ? { ...source.school, lessonsCount } : null,
      name: "",
      materials: "",
      startDate: future(source.startDate),
      endDate: future(source.endDate),
      enrollment: duplicateEnrollment("class", settings, today),
      teachers: source.teachers.filter((teacher) => activeTeacherIds.has(teacher.id)),
    },
    dropped: source.teachers.filter((teacher) => !activeTeacherIds.has(teacher.id)),
  };
}

/** O que a conferência das inscrições precisa saber além das datas da turma. */
export type ClassEnrollmentFacts = Pick<EnrollmentContext, "today" | "savedUntil" | "paymentsReady">;

export const classEnrollmentContext = (values: ClassFormValues, facts: ClassEnrollmentFacts): EnrollmentContext => ({
  kind: "class",
  start: values.startDate,
  end: values.endDate,
  ...facts,
});

export function validateClassForm(values: ClassFormValues, facts: ClassEnrollmentFacts): ClassFormErrors {
  const errors: ClassFormErrors = {};
  if (!values.school) errors.school_id = TEXTS.errors.school;
  const name = values.name.trim();
  if (!name) errors.name = TEXTS.errors.name;
  else if (name.length > 60) errors.name = TEXTS.errors.nameTooLong;
  const startOk = isCompleteIsoDate(values.startDate);
  const endOk = isCompleteIsoDate(values.endDate);
  if (!startOk) errors.start_date = TEXTS.errors.startDate;
  if (!endOk) errors.end_date = TEXTS.errors.endDate;
  else if (startOk && values.endDate < values.startDate) errors.end_date = TEXTS.errors.period;
  if (values.meetingTime && !isValidHhmm(values.meetingTime)) errors.meeting_time = TEXTS.errors.meetingTime;
  if (values.location.trim().length > 200) errors.location = TEXTS.errors.locationTooLong;
  if (values.teachers.length === 0) errors.teacher_ids = TEXTS.errors.teachers;
  else if (values.teachers.length > 100) errors.teacher_ids = TEXTS.errors.tooManyTeachers;
  if (values.materials.trim().length > 5000) errors.materials = TEXTS.errors.materialsTooLong;
  return { ...errors, ...validateEnrollment(values.enrollment, classEnrollmentContext(values, facts)) };
}

/** O corpo da RPC. Sem `classId`, a turma é nova. */
export function toSaveClassArgs(classId: string | null, values: ClassFormValues): SaveClassArgs {
  return {
    _id: classId,
    _school_id: values.school?.id ?? null,
    _name: values.name.trim(),
    _start_date: values.startDate,
    _end_date: values.endDate,
    _meeting_day: values.meetingDay || null,
    _meeting_time: values.meetingTime || null,
    _location: values.location.trim() || null,
    _materials: values.materials.trim() || null,
    _teacher_ids: values.teachers.map((teacher) => teacher.id),
    _registration: toEnrollmentPayload(values.enrollment, "class"),
  };
}

function classContent({ _id: _ignored, _teacher_ids, ...content }: SaveClassArgs): string {
  return JSON.stringify([content, [..._teacher_ids].sort()]);
}

/** O mesmo envio, sem contar o id nem a ordem dos professores. */
export function sameClassContent(a: SaveClassArgs, b: SaveClassArgs): boolean {
  return classContent(a) === classContent(b);
}

/** A turma gravada é a deste envio? A view não traz a configuração das inscrições, que então não conta. */
export function isCreatedClass(row: ClassDetailRow, sent: SaveClassArgs): boolean {
  const saved = toSaveClassArgs(row.id, classFormFromRow(row, null));
  return sameClassContent({ ...saved, _registration: null }, { ...sent, _registration: null });
}
