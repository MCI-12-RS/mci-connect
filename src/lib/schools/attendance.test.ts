import { beforeEach, describe, expect, it } from "vitest";
import { enrollmentRow, lessonRow } from "@/test/schools-fixture";
import {
  applyEntries,
  changedEntries,
  countMarks,
  defaultLesson,
  markAllPresent,
  markState,
  planSave,
  rebaseDraft,
  savedMarks,
  shownMark,
  toggleMark,
  withExpected,
  withoutReverted,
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
    const draft = toggleMark(toggleMark({}, SAVED, "e9", "present"), SAVED, "e3", "present");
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

describe("conferir antes de enviar", () => {
  const present = (id: string) => ({ enrollment_id: id, status: "present" as const, justification: null });
  const absent = (id: string) => ({ enrollment_id: id, status: "absent" as const, justification: null });
  const saved = (...rows: Parameters<typeof savedMarks>[0][number][]) => savedMarks(rows);

  it("só envia se o servidor ainda tem o que a marcação substituiu", () => {
    const draft = toggleMark({}, {}, "e2", "present");
    expect(planSave(draft, {}, STUDENTS, [])).toMatchObject({ entries: [present("e2")], conflicts: [] });
    expect(planSave(draft, saved(absent("e2")), STUDENTS, []).conflicts).toEqual(["e2"]);
    // Outra pessoa já gravou o mesmo: nada a enviar nem a conferir.
    expect(planSave(draft, saved(present("e2")), STUDENTS, [])).toMatchObject({ entries: [], conflicts: [] });
    // O valor substituído é o da primeira mudança, e não o da última recarga.
    const again = toggleMark(draft, saved(absent("e2")), "e2", "makeup");
    expect(planSave(again, saved(absent("e2")), STUDENTS, []).conflicts).toEqual(["e2"]);
  });

  it("conferido, a marcação feita à mão vale; a de 'Marcar todos' cede à gravada", () => {
    const draft = markAllPresent(toggleMark({}, {}, "e1", "present"), {}, STUDENTS);
    const server = saved(absent("e1"), absent("e2"));
    expect(planSave(draft, server, STUDENTS, []).conflicts).toEqual(["e1", "e2"]);
    const reviewed = rebaseDraft(draft, server);
    expect(Object.keys(reviewed)).toEqual(["e1"]);
    expect(planSave(reviewed, server, STUDENTS, [])).toMatchObject({ entries: [present("e1")], conflicts: [] });
  });

  it("o que esta tela enviou sem resposta não é mudança de outra pessoa", () => {
    const recorded = saved(present("e2"));
    const unanswered = [absent("e2")];
    const back = withoutReverted(toggleMark(toggleMark({}, recorded, "e2", "absent"), recorded, "e2", "present"), unanswered);
    expect(planSave(back, saved(absent("e2")), STUDENTS, unanswered)).toMatchObject({ entries: [present("e2")], conflicts: [] });
    // Sem envio pendente, a marcação que voltou ao gravado sai do rascunho.
    expect(withoutReverted(back, [])).toEqual({});
  });

  it("o envio diz o que estava gravado na leitura, com a justificativa só na falta", () => {
    const expected = (id: string, recorded: Parameters<typeof saved>[0] | null) =>
      withExpected([present(id)], recorded ? saved(recorded) : {})[0];
    expect(expected("e2", null)).toEqual({ ...present("e2"), expected: { status: null, justification: null } });
    expect(expected("e1", absent("e1"))).toEqual({ ...present("e1"), expected: { status: "absent", justification: null } });
    expect(expected("e1", { ...absent("e1"), justification: "Viagem" }).expected).toEqual({ status: "absent", justification: "Viagem" });
    expect(expected("e1", { enrollment_id: "e1", status: "makeup", justification: null }).expected).toEqual({ status: "makeup", justification: null });
  });

  it("a desfeita que já estava gravada é avisada e não esconde a presença (ESC-14)", () => {
    const undone = toggleMark(toggleMark({}, {}, "e2", "present"), {}, "e2", "present");
    const server = saved(present("e2"));
    expect(planSave(undone, server, STUDENTS, [present("e2")])).toEqual({ entries: [], conflicts: [], alreadyRecorded: ["e2"] });
    expect(shownMark(undone, server, "e2").status).toBe("present");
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
  const marks = { e1: { status: "present" as const, justification: "", replaced: { status: null, justification: "" } } };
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
