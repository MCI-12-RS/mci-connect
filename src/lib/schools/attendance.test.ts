import { beforeEach, describe, expect, it } from "vitest";
import { enrollmentRow, lessonRow } from "@/test/schools-fixture";
import {
  applyEntries,
  changedEntries,
  countMarks,
  defaultLesson,
  markAllPresent,
  markState,
  savedMarks,
  toggleMark,
  writeJustification,
} from "./attendance";
import {
  ATTENDANCE_DRAFT_MAX_AGE_MS,
  attendanceDraftKey,
  clearAttendanceDrafts,
  readAttendanceDraft,
  writeAttendanceDraft,
} from "./attendance-drafts";

// A Chamada (T9): marcações, o que é enviado, a aula padrão e o rascunho no aparelho.

const ALINE = enrollmentRow("e1", "Aline Moraes");
const LEO = enrollmentRow("e2", "Leo Nunes");
const EU = enrollmentRow("e3", "Eu Mesmo", { is_self: true });
const STUDENTS = [ALINE, LEO, EU];
const SAVED = savedMarks([{ enrollment_id: "e1", status: "absent", justification: "Viagem" }]);

describe("marcações da chamada", () => {
  it("o toque marca e, de novo, desfaz; a presença gravada troca, mas nunca volta a não lançada (ESC-14)", () => {
    const marked = toggleMark({}, SAVED, "e2", "present");
    expect(marked.e2.status).toBe("present");
    expect(toggleMark(marked, SAVED, "e2", "present").e2.status).toBeNull();
    expect(toggleMark({}, SAVED, "e1", "absent")).toEqual({});
    expect(toggleMark({}, SAVED, "e1", "makeup").e1.status).toBe("makeup");
  });

  it("'Marcar todos' só preenche quem está sem marcação e nunca a própria linha (ESC-15)", () => {
    const draft = markAllPresent({}, SAVED, STUDENTS);
    expect(Object.keys(draft)).toEqual(["e2"]);
    const kept = markAllPresent(toggleMark({}, SAVED, "e2", "absent"), SAVED, STUDENTS);
    expect(kept.e2.status).toBe("absent");
  });

  it("envia só quem mudou, com a justificativa só na falta (ESC-18, UX-EE-30)", () => {
    let draft = toggleMark({}, SAVED, "e1", "present");
    expect(changedEntries(draft, SAVED, STUDENTS)).toEqual([{ enrollment_id: "e1", status: "present", justification: null }]);
    // A justificativa fica guardada: voltar a "Ausente" não deixa nada a salvar.
    draft = toggleMark(draft, SAVED, "e1", "absent");
    expect(draft.e1.justification).toBe("Viagem");
    expect(changedEntries(draft, SAVED, STUDENTS)).toEqual([]);
    draft = writeJustification(draft, SAVED, "e1", "  Plantão ");
    expect(changedEntries(draft, SAVED, STUDENTS)).toEqual([{ enrollment_id: "e1", status: "absent", justification: "Plantão" }]);
    expect(changedEntries(writeJustification(draft, SAVED, "e1", " "), SAVED, STUDENTS)[0].justification).toBeNull();
  });

  it("quem saiu da turma e a própria linha não vão no envio", () => {
    const draft = { e9: { status: "present" as const, justification: "" }, e3: { status: "present" as const, justification: "" } };
    expect(changedEntries(draft, SAVED, STUDENTS)).toEqual([]);
  });

  it("conta a turma inteira e diz o estado de cada um", () => {
    expect(countMarks(toggleMark({}, SAVED, "e2", "makeup"), SAVED, STUDENTS)).toEqual({ present: 0, absent: 1, makeup: 1, not_recorded: 1 });
    expect(markState(SAVED.e1)).toBe("absent_justified");
    expect(markState({ status: "present", justification: "Viagem" })).toBe("present");
  });

  it("depois de enviar, as linhas gravadas trocam as de antes", () => {
    const rows = applyEntries([{ enrollment_id: "e1", status: "absent", justification: "Viagem" }], [{ enrollment_id: "e1", status: "present", justification: null }]);
    expect(rows).toEqual([{ enrollment_id: "e1", status: "present", justification: null }]);
  });
});

describe("aula padrão (T9)", () => {
  const past = (position: number, recorded: number) => lessonRow(position, { lesson_date: `2027-02-0${position}`, recorded_count: recorded });
  const future = (position: number) => lessonRow(position, { lesson_date: "2027-03-20", attendance_open: false });
  const open = (lessons: Parameters<typeof defaultLesson>[0], today: string | null = "2027-02-09") => defaultLesson(lessons, today, 2)?.position;

  it("a de hoje; senão a primeira liberada incompleta; senão a última liberada; senão a primeira", () => {
    expect(open([past(1, 0), past(2, 0), future(3)], "2027-02-02")).toBe(2);
    expect(open([past(1, 2), past(2, 1), future(3)])).toBe(2);
    expect(open([past(1, 2), past(2, 2), future(3)])).toBe(2);
    expect(open([future(1), future(2)])).toBe(1);
    expect(open([past(1, 2), past(2, 0)], null)).toBe(2);
    expect(defaultLesson([], null, 2)).toBeNull();
  });
});

describe("rascunho no aparelho (AQ-12)", () => {
  const KEY = attendanceDraftKey("u1", "l1");
  const marks = { e1: { status: "present" as const, justification: "" } };
  beforeEach(() => localStorage.clear());

  it("volta como foi guardado, por pessoa e por aula", () => {
    writeAttendanceDraft(localStorage, KEY, { savedAt: 1000, marks });
    expect(readAttendanceDraft(localStorage, KEY, 2000)).toEqual({ savedAt: 1000, marks });
    expect(readAttendanceDraft(localStorage, attendanceDraftKey("u2", "l1"), 2000)).toBeNull();
  });

  it("com mais de 7 dias ou ilegível, é apagado", () => {
    writeAttendanceDraft(localStorage, KEY, { savedAt: 1000, marks });
    expect(readAttendanceDraft(localStorage, KEY, 1001 + ATTENDANCE_DRAFT_MAX_AGE_MS)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    for (const raw of ["{", "[]", '{"savedAt":1,"marks":{"e1":{"status":"late","justification":""}}}']) {
      localStorage.setItem(KEY, raw);
      expect(readAttendanceDraft(localStorage, KEY, 2)).toBeNull();
      expect(localStorage.getItem(KEY)).toBeNull();
    }
  });

  it("ao sair, apaga os rascunhos de todos e nada mais", () => {
    writeAttendanceDraft(localStorage, KEY, { savedAt: 1, marks });
    writeAttendanceDraft(localStorage, attendanceDraftKey("u2", "l2"), { savedAt: 1, marks });
    localStorage.setItem("outra", "1");
    clearAttendanceDrafts(localStorage);
    expect(Object.keys(localStorage)).toEqual(["outra"]);
  });

  it("um armazenamento que recusa tudo não derruba a tela", () => {
    const refuse = () => {
      throw new Error("denied");
    };
    const broken: Storage = { length: 1, clear: refuse, getItem: refuse, key: refuse, removeItem: refuse, setItem: refuse };
    expect(readAttendanceDraft(broken, KEY, 1)).toBeNull();
    expect(() => writeAttendanceDraft(broken, KEY, { savedAt: 1, marks })).not.toThrow();
    expect(() => clearAttendanceDrafts(broken)).not.toThrow();
  });
});
