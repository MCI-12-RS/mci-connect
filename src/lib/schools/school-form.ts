// O formulário da escola (T3): valores, conferência e o corpo da `save_school`. Sem React. A regra
// vale no banco; aqui ela só dá o retorno na hora.

import type { Database } from "@/integrations/supabase/types";
import { receiptPrefixError } from "@/lib/enrollment/receipt-prefix";
import type { SchoolDetailRow } from "./fields";
import { LESSON_TITLE_MAX, MAX_LESSONS, type LessonDraft } from "./lessons";
import { SCHOOLS_TEXTS } from "./texts";

const TEXTS = SCHOOLS_TEXTS.schoolForm;

export type SaveSchoolArgs = Database["public"]["Functions"]["save_school"]["Args"];

/** Uma escola escolhida num seletor. */
export interface SchoolRef {
  id: string;
  name: string;
}

export interface SchoolFormValues {
  name: string;
  description: string;
  /** O caminho da imagem (ESC-40); vazio: sem imagem. */
  imagePath: string;
  primaryColor: string;
  secondaryColor: string;
  receiptPrefix: string;
  lessons: LessonDraft[];
  prerequisites: SchoolRef[];
}

/** Os campos que mostram erro, na ordem da tela (o foco vai para o primeiro, P22). */
export const SCHOOL_FORM_FIELDS = [
  "name",
  "description",
  "image_path",
  "primary_color",
  "secondary_color",
  "receipt_prefix",
  "lessons",
  "prerequisites",
] as const;
export type SchoolFormField = (typeof SCHOOL_FORM_FIELDS)[number];
export type SchoolFormErrors = Partial<Record<SchoolFormField, string>>;

/** A escola nova começa com uma aula sem título; nada mais vem preenchido (GER-01). */
export function emptySchoolForm(newKey: () => string): SchoolFormValues {
  return {
    name: "",
    description: "",
    imagePath: "",
    primaryColor: "",
    secondaryColor: "",
    receiptPrefix: "",
    lessons: [{ key: newKey(), title: "" }],
    prerequisites: [],
  };
}

export function schoolFormFromRow(school: SchoolDetailRow, newKey: () => string): SchoolFormValues {
  const names = school.prerequisite_names ?? [];
  return {
    name: school.name ?? "",
    description: school.description ?? "",
    imagePath: school.image_path ?? "",
    primaryColor: school.primary_color ?? "",
    secondaryColor: school.secondary_color ?? "",
    receiptPrefix: school.receipt_prefix ?? "",
    lessons: (school.lesson_titles ?? []).map((title: string | null) => ({ key: newKey(), title: title ?? "" })),
    prerequisites: (school.prerequisite_ids ?? []).map((id, index) => ({ id, name: names[index] ?? "" })),
  };
}

const COLOR = /^#[0-9a-f]{6}$/i;

/** "#RRGGBB"? */
export const isHexColor = (value: string): boolean => COLOR.test(value.trim());

export function validateSchoolForm(values: SchoolFormValues): SchoolFormErrors {
  const errors: SchoolFormErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = TEXTS.errors.name;
  else if (name.length > 120) errors.name = TEXTS.errors.nameTooLong;
  if (values.description.trim().length > 2000) errors.description = TEXTS.errors.descriptionTooLong;
  if (values.primaryColor.trim() && !isHexColor(values.primaryColor)) errors.primary_color = TEXTS.errors.color;
  if (values.secondaryColor.trim() && !isHexColor(values.secondaryColor)) errors.secondary_color = TEXTS.errors.color;
  const prefixError = receiptPrefixError(values.receiptPrefix);
  if (prefixError) errors.receipt_prefix = prefixError;
  const longTitle = values.lessons.findIndex((lesson) => lesson.title.trim().length > LESSON_TITLE_MAX);
  if (values.lessons.length === 0) errors.lessons = TEXTS.errors.lessons;
  else if (values.lessons.length > MAX_LESSONS) errors.lessons = TEXTS.errors.tooManyLessons;
  else if (longTitle >= 0) errors.lessons = TEXTS.errors.lessonTooLong(longTitle + 1);
  return errors;
}

/** O corpo da RPC. Sem `schoolId`, a escola é nova. */
export function toSaveSchoolArgs(schoolId: string | null, values: SchoolFormValues): SaveSchoolArgs {
  return {
    _id: schoolId,
    _name: values.name.trim(),
    _description: values.description.trim() || null,
    _primary_color: values.primaryColor.trim().toLowerCase() || null,
    _secondary_color: values.secondaryColor.trim().toLowerCase() || null,
    _lesson_titles: values.lessons.map((lesson) => lesson.title.trim() || null),
    _prerequisite_ids: values.prerequisites.map((school) => school.id),
    // Vazio apaga; nulo manteria o gravado.
    _receipt_prefix: values.receiptPrefix.trim().toUpperCase(),
    _image_path: values.imagePath,
  };
}

/** O conteúdo enviado, sem o id e sem a ordem dos pré-requisitos, que não conta. */
function schoolContent({ _id: _ignored, _prerequisite_ids, ...content }: SaveSchoolArgs): string {
  return JSON.stringify([content, [..._prerequisite_ids].sort()]);
}

export function sameSchoolContent(a: SaveSchoolArgs, b: SaveSchoolArgs): boolean {
  return schoolContent(a) === schoolContent(b);
}

/** A cor da escola, só quando ela é válida; sem cor, o token `primary` (PAD-EE-C). */
export function schoolColorStyle(color: string | null): { backgroundColor: string } | undefined {
  return color && isHexColor(color) ? { backgroundColor: color } : undefined;
}
