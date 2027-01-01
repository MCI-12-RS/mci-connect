import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AttendanceStatus, EnrollmentRow, LessonAttendanceRow } from "@/lib/schools/fields";
import {
  changedEntries,
  countMarks,
  markAllPresent,
  savedMarks,
  toggleMark,
  writeJustification,
  type AttendanceMarks,
} from "@/lib/schools/attendance";
import {
  attendanceDraftKey,
  localStore,
  readAttendanceDraft,
  removeAttendanceDraft,
  writeAttendanceDraft,
  type StoredAttendanceDraft,
} from "@/lib/schools/attendance-drafts";

const NO_MARKS: AttendanceMarks = {};

interface AttendanceEditorOptions {
  userId: string;
  lessonId: string;
  rows: readonly LessonAttendanceRow[];
  students: readonly EnrollmentRow[];
  /** A aula aceita a chamada; senão, nada é guardado nem oferecido. */
  enabled: boolean;
}

/**
 * As marcações de uma aula antes de salvar (T9): o que mudou, os contadores e o rascunho no aparelho.
 * O rascunho de uma visita anterior é oferecido; enquanto a pessoa não decide, as marcações novas são
 * guardadas junto dele, para nenhuma das duas se perder.
 */
export function useAttendanceEditor({ userId, lessonId, rows, students, enabled }: AttendanceEditorOptions) {
  const key = attendanceDraftKey(userId, lessonId);
  const saved = useMemo(() => savedMarks(rows), [rows]);
  const [draft, setDraft] = useState<AttendanceMarks>(NO_MARKS);
  const [stored, setStored] = useState<StoredAttendanceDraft | null>(() =>
    enabled ? readAttendanceDraft(localStore(), key, Date.now()) : null,
  );

  const changed = useMemo(() => changedEntries(draft, saved, students), [draft, saved, students]);
  const counts = useMemo(() => countMarks(draft, saved, students), [draft, saved, students]);
  // Guardado mas já gravado (a resposta se perdeu) ou de quem saiu da turma: não há o que recuperar.
  const recoverable = stored !== null && changedEntries(stored.marks, saved, students).length > 0 ? stored : null;

  const pending = changed.length > 0;
  const touched = useRef(false);
  const useless = stored !== null && !recoverable;
  useEffect(() => {
    if (!enabled || (!touched.current && !useless)) return;
    if (pending) writeAttendanceDraft(localStore(), key, { savedAt: Date.now(), marks: { ...recoverable?.marks, ...draft } });
    else if (recoverable) writeAttendanceDraft(localStore(), key, recoverable);
    else removeAttendanceDraft(localStore(), key);
  }, [draft, enabled, key, pending, recoverable, useless]);

  const change = useCallback((next: (current: AttendanceMarks) => AttendanceMarks) => {
    touched.current = true;
    setDraft(next);
  }, []);

  const toggle = useCallback(
    (enrollmentId: string, status: AttendanceStatus) => change((current) => toggleMark(current, saved, enrollmentId, status)),
    [change, saved],
  );
  const justify = useCallback(
    (enrollmentId: string, text: string) => change((current) => writeJustification(current, saved, enrollmentId, text)),
    [change, saved],
  );
  const markAll = () => change((current) => markAllPresent(current, saved, students));

  /** Salvo ou descartado: nada fica na tela nem no aparelho. */
  const clear = useCallback(() => {
    setDraft(NO_MARKS);
    setStored(null);
    removeAttendanceDraft(localStore(), key);
  }, [key]);

  const recover = () => {
    if (recoverable) change((current) => ({ ...recoverable.marks, ...current }));
    setStored(null);
  };
  const discardStored = () => {
    touched.current = true;
    setStored(null);
    if (!pending) removeAttendanceDraft(localStore(), key);
  };

  return { saved, draft, changed, counts, recoverable, toggle, justify, markAll, clear, recover, discardStored };
}
