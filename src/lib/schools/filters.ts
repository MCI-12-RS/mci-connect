// O estado das telas de Escolas e Turmas na URL (ESC.02; P50) e os endereços entre elas. Sem React.

import type { FilterChip } from "@/lib/filters/chips";
import { isUuid, oneOf, setParam } from "@/lib/filters/url";
import { clearRegistrantParams, REGISTRATIONS_TAB } from "@/lib/registrants/filters";
import { SCHOOLS_TEXTS as TEXTS } from "./texts";
import type { EnrollmentStatus } from "./fields";

// --- Escolas ---

export type SchoolStatusFilter = "active" | "inactive";

export const SCHOOL_STATUS_OPTIONS: readonly { value: SchoolStatusFilter; label: string }[] = [
  { value: "active", label: TEXTS.schools.activeOption },
  { value: "inactive", label: TEXTS.schools.inactiveOption },
];

const isSchoolStatus = oneOf<SchoolStatusFilter>(["active", "inactive"]);

/** A Situação das escolas na URL; um valor desconhecido vale como "Todas". */
export function readSchoolStatus(params: URLSearchParams): SchoolStatusFilter | null {
  const raw = params.get("status") ?? "";
  return isSchoolStatus(raw) ? raw : null;
}

/** Troca a Situação e volta para a página 1. */
export function writeSchoolStatus(params: URLSearchParams, status: SchoolStatusFilter | null): URLSearchParams {
  const next = new URLSearchParams(params);
  setParam(next, "status", status);
  next.delete("page");
  return next;
}

// --- Turmas ---

export type ClassStatusFilter = "open" | "closed";

export interface ClassFilters {
  /** O id da escola. */
  school: string | null;
  status: ClassStatusFilter | null;
}

export const EMPTY_CLASS_FILTERS: ClassFilters = { school: null, status: null };

export const CLASS_STATUS_OPTIONS: readonly { value: ClassStatusFilter; label: string }[] = [
  { value: "open", label: TEXTS.classes.openOption },
  { value: "closed", label: TEXTS.classes.closedOption },
];

const isClassStatus = oneOf<ClassStatusFilter>(["open", "closed"]);

/** Os filtros de Turmas na URL; os valores inválidos não são aplicados. */
export function readClassFilters(params: URLSearchParams): ClassFilters {
  const school = params.get("school") ?? "";
  const status = params.get("status") ?? "";
  return { school: isUuid(school) ? school : null, status: isClassStatus(status) ? status : null };
}

/** Grava os filtros e volta para a página 1. */
export function writeClassFilters(params: URLSearchParams, filters: ClassFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  setParam(next, "school", filters.school);
  setParam(next, "status", filters.status);
  next.delete("page");
  return next;
}

export type ClassFilterKey = keyof ClassFilters;

export function countClassFilters(filters: ClassFilters): number {
  return (filters.school ? 1 : 0) + (filters.status ? 1 : 0);
}

/** Os filtros aplicados como chips. */
export function classFilterChips(filters: ClassFilters, schoolName: string): FilterChip<ClassFilterKey>[] {
  const chips: FilterChip<ClassFilterKey>[] = [];
  if (filters.school) chips.push({ key: "school", text: TEXTS.classes.schoolChip(schoolName) });
  const status = CLASS_STATUS_OPTIONS.find((option) => option.value === filters.status);
  if (status) chips.push({ key: "status", text: TEXTS.classes.statusChip(status.label) });
  return chips;
}

// --- Turma: abas e filtro de Alunos ---

export type ClassTab = "class" | typeof REGISTRATIONS_TAB | "students" | "attendance";

const isClassTab = oneOf<ClassTab>(["class", REGISTRATIONS_TAB, "students", "attendance"]);

/**
 * A aba da URL ou a padrão do papel: Alunos para o gestor e Chamada para o professor (T7). Inscritos só
 * existe na turma que tem inscrição.
 */
export function readClassTab(params: URLSearchParams, role: "manager" | "teacher", hasRegistrations = false): ClassTab {
  const raw = params.get("tab") ?? "";
  if (isClassTab(raw) && (raw !== REGISTRATIONS_TAB || hasRegistrations)) return raw;
  return role === "manager" ? "students" : "attendance";
}

/** A aula da Chamada na URL (`lesson=N`); `null` sem um número válido. */
export function readLessonParam(params: URLSearchParams): number | null {
  const raw = params.get("lesson") ?? "";
  return /^[1-9]\d{0,2}$/.test(raw) ? Number(raw) : null;
}

/** A Chamada por aula ou a grade de todas as aulas (`view=grid`, T9). */
export type AttendanceView = "lesson" | "grid";

export function readAttendanceView(params: URLSearchParams): AttendanceView {
  return params.get("view") === "grid" ? "grid" : "lesson";
}

/** Troca entre "Por aula" e "Grade", na mesma aula. */
export function writeAttendanceView(params: URLSearchParams, view: AttendanceView): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("tab", "attendance");
  setParam(next, "view", view === "grid" ? "grid" : null);
  return next;
}

export type StudentFilter = "all" | EnrollmentStatus;

export const STUDENT_FILTERS: readonly StudentFilter[] = ["all", "in_progress", "approved", "failed"];

const isStudentFilter = oneOf<StudentFilter>(STUDENT_FILTERS);

/** O filtro de situação da aba Alunos na URL (`status`). */
export function readStudentFilter(params: URLSearchParams): StudentFilter {
  const raw = params.get("status") ?? "";
  return isStudentFilter(raw) ? raw : "all";
}

/** Muda a aba e tira o que é das outras (a aula, a grade, a situação dos alunos e os filtros de Inscritos). */
export function writeClassTab(params: URLSearchParams, tab: ClassTab, extra: { lesson?: number; status?: StudentFilter } = {}): URLSearchParams {
  const next = clearRegistrantParams(params);
  next.set("tab", tab);
  setParam(next, "lesson", extra.lesson ? String(extra.lesson) : null);
  setParam(next, "view", null);
  setParam(next, "status", extra.status && extra.status !== "all" ? extra.status : null);
  return next;
}

// --- Endereços ---

export const SCHOOLS_PATH = "/schools";
export const CLASSES_PATH = "/classes";

export const schoolPath = (schoolId: string): string => `${SCHOOLS_PATH}/${schoolId}`;

export function classPath(classId: string, tab?: ClassTab): string {
  return tab ? `${CLASSES_PATH}/${classId}?tab=${tab}` : `${CLASSES_PATH}/${classId}`;
}

/** As turmas de uma escola ("Ver turmas desta escola"). */
export const schoolClassesPath = (schoolId: string): string => `${CLASSES_PATH}?school=${schoolId}`;
