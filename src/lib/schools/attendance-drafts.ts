// As marcações da Chamada que ainda não foram salvas, guardadas no aparelho (T9, AQ-12): por pessoa
// logada e por aula, por até 7 dias, e apagadas ao salvar, ao descartar e ao sair. Sem React.

import { ATTENDANCE_OPTIONS, type AttendanceDraft, type AttendanceMark, type DraftMark } from "./attendance";

const PREFIX = "mci:attendance-draft:";
export const ATTENDANCE_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredAttendanceDraft {
  /** Quando foi guardado, em milissegundos. */
  savedAt: number;
  marks: AttendanceDraft;
}

export const attendanceDraftKey = (userId: string, lessonId: string): string => `${PREFIX}${userId}:${lessonId}`;

/** O `localStorage`, ou `null` quando o navegador o recusa. */
export function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function readMark(value: unknown): AttendanceMark | null {
  if (!isRecord(value) || typeof value.justification !== "string") return null;
  const status = value.status === null ? null : ATTENDANCE_OPTIONS.find((option) => option === value.status);
  return status === undefined ? null : { status, justification: value.justification };
}

function readDraftMark(value: unknown): DraftMark | null {
  const mark = readMark(value);
  const replaced = isRecord(value) ? readMark(value.replaced) : null;
  return mark && replaced && { ...mark, replaced, ...(isRecord(value) && value.bulk === true ? { bulk: true } : {}) };
}

function parseDraft(raw: string): StoredAttendanceDraft | null {
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || typeof value.savedAt !== "number" || !isRecord(value.marks)) return null;
  const marks = Object.entries(value.marks).map(([id, mark]): [string, DraftMark | null] => [id, readDraftMark(mark)]);
  const valid = marks.filter((entry): entry is [string, DraftMark] => entry[1] !== null);
  return valid.length === marks.length ? { savedAt: value.savedAt, marks: Object.fromEntries(valid) } : null;
}

/** O rascunho guardado; o vencido e o ilegível são apagados. */
export function readAttendanceDraft(storage: Storage | null, key: string, now: number): StoredAttendanceDraft | null {
  try {
    const raw = storage?.getItem(key) ?? null;
    if (raw === null) return null;
    const draft = parseDraft(raw);
    if (draft && now - draft.savedAt <= ATTENDANCE_DRAFT_MAX_AGE_MS) return draft;
  } catch {
    // ilegível: apagado abaixo
  }
  removeAttendanceDraft(storage, key);
  return null;
}

export function writeAttendanceDraft(storage: Storage | null, key: string, draft: StoredAttendanceDraft): void {
  try {
    storage?.setItem(key, JSON.stringify(draft));
  } catch {
    // sem espaço: as marcações continuam só na tela
  }
}

export function removeAttendanceDraft(storage: Storage | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // sem acesso ao armazenamento: nada a apagar
  }
}

/** Ao sair, nenhum rascunho fica no aparelho, de ninguém. */
export function clearAttendanceDrafts(storage: Storage | null): void {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) if (key?.startsWith(PREFIX)) storage.removeItem(key);
  } catch {
    // sem acesso ao armazenamento: nada a apagar
  }
}
