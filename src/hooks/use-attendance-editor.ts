import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AttendanceStatus, EnrollmentRow, LessonAttendanceRow } from "@/lib/schools/fields";
import {
  changedEntries,
  countMarks,
  markAllPresent,
  rebaseDraft,
  savedMarks,
  toggleMark,
  withoutReverted,
  writeJustification,
  type AttendanceDraft,
  type AttendanceEntry,
} from "@/lib/schools/attendance";
import {
  attendanceDraftKey,
  localStore,
  readAttendanceDraft,
  removeAttendanceDraft,
  writeAttendanceDraft,
  type StoredAttendanceDraft,
} from "@/lib/schools/attendance-drafts";

const NO_MARKS: AttendanceDraft = {};

interface AttendanceEditorOptions {
  userId: string;
  lessonId: string;
  rows: readonly LessonAttendanceRow[];
  students: readonly EnrollmentRow[];
  /** O que foi enviado e ficou sem resposta. */
  unanswered: readonly AttendanceEntry[];
  /** A aula aceita a chamada; senão, nada é guardado nem oferecido. */
  enabled: boolean;
}

/** As marcações que valem a pena guardar: as desfeitas não dizem nada numa próxima visita. */
const keepable = (marks: AttendanceDraft): AttendanceDraft => Object.fromEntries(Object.entries(marks).filter(([, mark]) => mark.status));

/**
 * As marcações de uma aula antes de salvar (T9): o que mudou, os contadores e o rascunho no aparelho.
 * O rascunho de uma visita anterior é oferecido; enquanto a pessoa não decide, as marcações novas são
 * guardadas junto dele, e salvar ou descartar as novas não o apaga.
 */
export function useAttendanceEditor({ userId, lessonId, rows, students, unanswered, enabled }: AttendanceEditorOptions) {
  const key = attendanceDraftKey(userId, lessonId);
  const saved = useMemo(() => savedMarks(rows), [rows]);
  const [draft, setDraft] = useState<AttendanceDraft>(NO_MARKS);
  const [stored, setStored] = useState<StoredAttendanceDraft | null>(() =>
    enabled ? readAttendanceDraft(localStore(), key, Date.now()) : null,
  );
  // O último valor, para guardar no aparelho na hora do toque, e não depois do desenho.
  const latest = useRef({ draft, stored });

  const changed = useMemo(() => changedEntries(draft, saved, students), [draft, saved, students]);
  const counts = useMemo(() => countMarks(draft, saved, students), [draft, saved, students]);
  // Guardado mas já gravado (a resposta se perdeu) ou de quem saiu da turma: não há o que recuperar.
  const recoverable = stored !== null && changedEntries(stored.marks, saved, students).length > 0 ? stored : null;

  const update = useCallback(
    (next: Partial<{ draft: AttendanceDraft; stored: StoredAttendanceDraft | null }>) => {
      const current = { ...latest.current, ...next };
      latest.current = current;
      setDraft(current.draft);
      setStored(current.stored);
      if (!enabled) return;
      const marks = keepable(current.draft);
      if (Object.keys(marks).length > 0) {
        writeAttendanceDraft(localStore(), key, { savedAt: Date.now(), marks: { ...current.stored?.marks, ...marks } });
      } else if (current.stored) writeAttendanceDraft(localStore(), key, current.stored);
      else removeAttendanceDraft(localStore(), key);
    },
    [enabled, key],
  );

  const useless = enabled && stored !== null && !recoverable;
  useEffect(() => {
    if (useless) update({ stored: null });
  }, [update, useless]);

  const change = useCallback(
    (next: (current: AttendanceDraft) => AttendanceDraft) => update({ draft: withoutReverted(next(latest.current.draft), unanswered) }),
    [unanswered, update],
  );

  const toggle = useCallback(
    (enrollmentId: string, status: AttendanceStatus) => change((current) => toggleMark(current, saved, enrollmentId, status)),
    [change, saved],
  );
  const justify = useCallback(
    (enrollmentId: string, text: string) => change((current) => writeJustification(current, saved, enrollmentId, text)),
    [change, saved],
  );
  const markAll = () => change((current) => markAllPresent(current, saved, students));

  /** As marcações passam a valer sobre o que a pessoa acabou de ver gravado. Devolve quantas faltam salvar. */
  const rebase = (read: readonly LessonAttendanceRow[], ids?: readonly string[]): number => {
    const recorded = savedMarks(read);
    const next = rebaseDraft(latest.current.draft, recorded, ids);
    update({ draft: next });
    return changedEntries(next, recorded, students).length;
  };

  /** Salvas as marcações da tela: o rascunho guardado continua, sem os alunos que acabaram de ser salvos. */
  const finish = () => {
    const { draft: sent, stored: kept } = latest.current;
    const rest = Object.fromEntries(Object.entries(kept?.marks ?? {}).filter(([id]) => !sent[id]?.status));
    update({ draft: NO_MARKS, stored: kept && Object.keys(rest).length > 0 ? { ...kept, marks: rest } : null });
  };
  /** Descartadas as marcações da tela: o rascunho guardado continua como estava. */
  const discard = () => update({ draft: NO_MARKS });

  const recover = () => {
    const { draft: current, stored: kept } = latest.current;
    if (kept) update({ draft: { ...kept.marks, ...keepable(current) }, stored: null });
  };
  const discardStored = () => update({ stored: null });

  return { saved, draft, changed, counts, recoverable, toggle, justify, markAll, rebase, finish, discard, recover, discardStored };
}
