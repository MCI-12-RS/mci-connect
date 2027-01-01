// Os eventos de Escolas na Auditoria (ESC.01; GER-05, DT-EE-31): as aulas, os pré-requisitos e os
// professores, que vêm no evento da escola ou da turma, e a chamada, um evento por aula. Lê o
// `changes` por type guards, como `events.ts`. Sem React e sem Supabase.

import type { Json } from "@/integrations/supabase/types";
import { AUDIT_TEXTS } from "@/lib/audit/texts";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";

const T = AUDIT_TEXTS.schools;

type JsonObject = { [key: string]: Json | undefined };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Entidades com a leitura deste módulo; a matrícula e a certificação só têm campos. */
const SCHOOL_ENTITIES = ["school", "school_class", "school_attendance"] as const;
type SchoolEntity = (typeof SCHOOL_ENTITIES)[number];

export function isSchoolEvent(event: { entity: string }): event is { entity: SchoolEntity } {
  return SCHOOL_ENTITIES.some((entity) => entity === event.entity);
}

interface Lesson {
  title: string | null;
  /** "AAAA-MM-DD"; só nas aulas da turma. */
  date: string | null;
}

interface LessonChange {
  position: number;
  /** Sem `from`, a aula entrou; sem `to`, saiu. */
  from: Lesson | null;
  to: Lesson | null;
}

interface Names {
  /** No cadastro. */
  all: string[];
  added: string[];
  removed: string[];
}

interface AttendanceChange {
  name: string;
  /** `null` = Não lançada. */
  from: string | null;
  to: string | null;
  justificationChanged: boolean;
}

export interface SchoolChanges {
  lessons: { all: LessonChange[]; changed: LessonChange[] };
  prerequisites: Names;
  teachers: Names;
  attendance: AttendanceChange[];
}

function items(value: Json | undefined): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

const text = (value: Json | undefined): string | null => (typeof value === "string" && value ? value : null);

function readLesson(value: Json | undefined): Lesson | null {
  return isObject(value) ? { title: text(value.title), date: text(value.lesson_date) } : null;
}

function readNames(value: Json | undefined): Names {
  const source = isObject(value) ? value : {};
  const names = (list: Json | undefined) => items(list).flatMap((item) => text(item.name) ?? []);
  return { all: names(source.all), added: names(source.added), removed: names(source.removed) };
}

/** O `changes` de um evento de Escolas, lido sem confiar no formato: o que não casa fica de fora. */
export function readSchoolChanges(value: Json | null | undefined): SchoolChanges {
  const source = isObject(value) ? value : {};
  const lessons = isObject(source.lessons) ? source.lessons : {};
  return {
    lessons: {
      all: items(lessons.all).flatMap((item) =>
        typeof item.position === "number" ? [{ position: item.position, from: null, to: readLesson(item) }] : [],
      ),
      changed: items(lessons.changed).flatMap((item) =>
        typeof item.position === "number"
          ? [{ position: item.position, from: readLesson(item.from), to: readLesson(item.to) }]
          : [],
      ),
    },
    prerequisites: readNames(source.prerequisites),
    teachers: readNames(source.teachers),
    attendance: items(source.attendance).flatMap((item) => {
      const name = text(item.name);
      return name
        ? [{ name, from: text(item.from), to: text(item.to), justificationChanged: item.justification_changed === true }]
        : [];
    }),
  };
}

/** As partes da segunda linha, depois dos campos: "3 aulas alteradas", "1 professor incluído", "12 alunos". */
export function schoolSecondLineParts(changes: SchoolChanges): string[] {
  const count = (list: readonly unknown[], label: (count: number) => string) =>
    list.length > 0 ? [label(list.length)] : [];
  return [
    ...count(changes.lessons.all, T.lessonsCount),
    ...count(changes.lessons.changed, T.lessonsChanged),
    ...count(changes.prerequisites.added, T.prerequisitesAddedCount),
    ...count(changes.prerequisites.removed, T.prerequisitesRemovedCount),
    ...count(changes.teachers.added, T.teachersAddedCount),
    ...count(changes.teachers.removed, T.teachersRemovedCount),
    ...count(changes.attendance, T.studentsCount),
  ];
}

/** "Aula 3: Batismo, 12/03/2027"; sem título, "Aula 3". */
function lessonText({ position, lesson }: { position: number; lesson: Lesson }): string {
  const details = [lesson.title, lesson.date && formatIsoDateBr(lesson.date)].filter(Boolean).join(", ");
  return details ? T.lessonDetails(position, details) : T.lesson(position);
}

/** "Aula 3: título de A para B; data de (vazio) para 12/03/2027". */
function lessonChangeText({ position, from, to }: { position: number; from: Lesson; to: Lesson }): string {
  const empty = AUDIT_TEXTS.change.empty;
  const date = (value: string | null) => (value ? formatIsoDateBr(value) : empty);
  const parts = [
    from.title !== to.title ? T.lessonTitleChange(from.title ?? empty, to.title ?? empty) : null,
    from.date !== to.date ? T.lessonDateChange(date(from.date), date(to.date)) : null,
  ].filter(Boolean);
  return T.lessonDetails(position, parts.join("; "));
}

/** "Ana Souza: de Não lançada para Presente", com a justificativa só como "alterada". */
function attendanceText({ name, from, to, justificationChanged }: AttendanceChange): string {
  const label = (status: string | null) => (status === null ? T.notRecorded : attendanceLabel(status));
  const change = from === to ? label(to) : T.attendanceChange(label(from), label(to));
  return `${name}: ${change}${justificationChanged ? T.justificationChanged : ""}`;
}

function attendanceLabel(status: string): string {
  return status === "present" || status === "absent" || status === "makeup" ? T.attendanceStatus[status] : "";
}

/** As listas do painel, depois dos campos. */
export function schoolNameLists(changes: SchoolChanges): { key: string; title: string; items: string[] }[] {
  const { lessons, prerequisites, teachers } = changes;
  return [
    { key: "lessons", title: T.lessons, items: lessons.all.flatMap(({ position, to }) => (to ? [lessonText({ position, lesson: to })] : [])) },
    {
      key: "lessonsAdded",
      title: T.lessonsAdded,
      items: lessons.changed.flatMap(({ position, from, to }) => (!from && to ? [lessonText({ position, lesson: to })] : [])),
    },
    {
      key: "lessonsChanged",
      title: T.lessonsChangedTitle,
      items: lessons.changed.flatMap(({ position, from, to }) => (from && to ? [lessonChangeText({ position, from, to })] : [])),
    },
    {
      key: "lessonsRemoved",
      title: T.lessonsRemoved,
      items: lessons.changed.flatMap(({ position, from, to }) => (from && !to ? [lessonText({ position, lesson: from })] : [])),
    },
    { key: "prerequisites", title: T.prerequisites, items: prerequisites.all },
    { key: "prerequisitesAdded", title: T.prerequisitesAdded, items: prerequisites.added },
    { key: "prerequisitesRemoved", title: T.prerequisitesRemoved, items: prerequisites.removed },
    { key: "teachers", title: T.teachers, items: teachers.all },
    { key: "teachersAdded", title: T.teachersAdded, items: teachers.added },
    { key: "teachersRemoved", title: T.teachersRemoved, items: teachers.removed },
    { key: "attendance", title: T.attendance, items: changes.attendance.map(attendanceText) },
  ].filter((list) => list.items.length > 0);
}
