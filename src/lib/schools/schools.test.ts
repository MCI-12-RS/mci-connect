import { describe, expect, it } from "vitest";
import { classRow, enrollmentRow, lessonRow, schoolRow } from "@/test/schools-fixture";
import { classDeletionBlock, schoolDeletionBlock } from "./blocks";
import {
  classFormFromRow,
  duplicateClass,
  emptyClassForm,
  isCreatedClass,
  sameClassContent,
  toSaveClassArgs,
  validateClassForm,
} from "./class-form";
import {
  allStatusesDefined,
  bulkConsequences,
  certificationEffect,
  consequenceText,
  countStudents,
  filterStudents,
  inProgressIds,
} from "./enrollments";
import { classifySchoolError, refusalField } from "./errors";
import {
  classFilterChips,
  readClassFilters,
  readClassTab,
  readLessonParam,
  readSchoolStatus,
  readStudentFilter,
  writeClassFilters,
  writeClassTab,
} from "./filters";
import { attendanceSummary, classMeeting, classPeriod, lessonProgress, lessonStates, schoolSummary } from "./labels";
import {
  addLessons,
  classLessonDrafts,
  classLessonsChanged,
  lessonMaxDate,
  moveLesson,
  readLessonQuantity,
  removeLesson,
  toClassLessonsPayload,
  validateClassLessons,
} from "./lessons";
import { enrollBlockReason, enrollNote, toTeacherOption, type PersonOptionRow } from "./person-options";
import { emptySchoolForm, sameSchoolContent, schoolFormFromRow, toSaveSchoolArgs, validateSchoolForm } from "./school-form";

// Regras puras de Escolas e Turmas (ESC.02, T1 a T10).

const key = () => "k";

describe("formulário da escola (T3)", () => {
  it("nasce vazio, com uma aula sem título, e pede só o nome (GER-01)", () => {
    const values = emptySchoolForm(key);
    expect(values.lessons).toHaveLength(1);
    expect(Object.keys(validateSchoolForm(values))).toEqual(["name"]);
  });

  it("aceita cor vazia e recusa a fora de #RRGGBB", () => {
    const values = { ...emptySchoolForm(key), name: "Escola", primaryColor: "azul", secondaryColor: "" };
    expect(Object.keys(validateSchoolForm(values))).toEqual(["primary_color"]);
    expect(validateSchoolForm({ ...values, primaryColor: "#1D4ED8" })).toEqual({});
  });

  it("o prefixo do comprovante é opcional, de 2 a 5 letras ou números; vazio apaga, e a imagem também", () => {
    const values = { ...emptySchoolForm(key), name: "Escola" };
    expect(validateSchoolForm({ ...values, receiptPrefix: "A" })).toHaveProperty("receipt_prefix");
    expect(validateSchoolForm({ ...values, receiptPrefix: "ÇA" })).toHaveProperty("receipt_prefix");
    expect(validateSchoolForm({ ...values, receiptPrefix: "uv1" })).toEqual({});
    expect(toSaveSchoolArgs(null, { ...values, receiptPrefix: "uv1" })).toMatchObject({ _receipt_prefix: "UV1", _image_path: "" });
    expect(toSaveSchoolArgs(null, values)).toMatchObject({ _receipt_prefix: "" });
  });

  it("recusa sem nenhuma aula", () => {
    expect(validateSchoolForm({ ...emptySchoolForm(key), name: "Escola", lessons: [] })).toHaveProperty("lessons");
  });

  it("a linha lida e salva sem mexer não muda nada", () => {
    const row = schoolRow({ primary_color: "#1D4ED8" });
    const args = toSaveSchoolArgs(row.id, schoolFormFromRow(row, key));
    expect(args).toMatchObject({ _id: row.id, _name: "Pré-Encontro", _primary_color: "#1d4ed8", _secondary_color: null });
    expect(args._lesson_titles).toHaveLength(2);
    expect(sameSchoolContent(args, toSaveSchoolArgs(row.id, schoolFormFromRow(row, key)))).toBe(true);
    expect(sameSchoolContent(args, { ...args, _name: "Outro" })).toBe(false);
  });
});

describe("aulas da escola", () => {
  const two = [
    { key: "a", title: "A" },
    { key: "b", title: "B" },
  ];
  it("move, retira e nunca tira a última", () => {
    expect(moveLesson(two, 0, 1).map((l) => l.key)).toEqual(["b", "a"]);
    expect(moveLesson(two, 0, -1)).toEqual(two);
    expect(removeLesson(two, 0).map((l) => l.key)).toEqual(["b"]);
    expect(removeLesson([two[0]], 0)).toHaveLength(1);
  });
  it("inclui várias até 100", () => {
    expect(addLessons(two, 3, key)).toHaveLength(5);
    expect(addLessons(two, 200, key)).toHaveLength(100);
    expect(readLessonQuantity("98", 2)).toBe(98);
    expect(readLessonQuantity("99", 2)).toBeNull();
    expect(readLessonQuantity("0", 2)).toBeNull();
    expect(readLessonQuantity("2,5", 2)).toBeNull();
  });
});

describe("formulário da turma (T5)", () => {
  const facts = { today: "2027-01-10", savedUntil: [], paymentsReady: false };
  const valid = {
    ...emptyClassForm({ id: "s", name: "Escola", lessonsCount: 4 }),
    name: "2027.1",
    startDate: "2027-02-01",
    endDate: "2027-04-30",
    teachers: [{ id: "t1", name: "Paulo" }],
  };
  it("mostra todos os erros de uma vez (P22)", () => {
    expect(Object.keys(validateClassForm(emptyClassForm(), facts)).sort()).toEqual(
      ["end_date", "name", "school_id", "start_date", "teacher_ids"].sort(),
    );
    expect(validateClassForm(valid, facts)).toEqual({});
  });
  it("recusa o fim antes do início e o horário inválido", () => {
    expect(validateClassForm({ ...valid, endDate: "2027-01-31" }, facts)).toHaveProperty("end_date");
    expect(validateClassForm({ ...valid, meetingTime: "25:00" }, facts)).toHaveProperty("meeting_time");
  });
  it("a turma lida e salva sem mexer não muda nada", () => {
    const row = classRow();
    const args = toSaveClassArgs(row.id, classFormFromRow(row, null));
    expect(args).toMatchObject({ _id: row.id, _school_id: row.school_id, _teacher_ids: ["t1"], _location: null });
    expect(sameClassContent(args, toSaveClassArgs(row.id, classFormFromRow(row, null)))).toBe(true);
  });
  it("turma sem inscrições vai só com is_open desligado; ligada, pede como a matrícula acontece", () => {
    expect(toSaveClassArgs(null, valid)._registration).toEqual({ is_open: false });
    const open = { ...valid, enrollment: { ...valid.enrollment, isOpen: true } };
    expect(Object.keys(validateClassForm(open, facts))).toEqual(["enrollment_mode"]);
  });
  it("a turma achada depois de uma queda vale como a enviada, sem olhar as inscrições, que a view não traz", () => {
    const row = classRow();
    const sent = toSaveClassArgs(null, classFormFromRow(row, null));
    expect(isCreatedClass(row, { ...sent, _registration: { is_open: true } })).toBe(true);
    expect(isCreatedClass(row, { ...sent, _name: "Outra" })).toBe(false);
  });
  it("duplicar não copia nome repetido, professor inativo nem período já começado sem avisar (GER-04)", () => {
    const source = classRow({ teacher_ids: ["t1", "t2"], teacher_names: ["Paulo", "Rute"], location: "Sala 3" });
    const { values, dropped } = duplicateClass(source, { today: "2027-05-01", activeTeacherIds: new Set(["t2"]), lessonsCount: 5, settings: null });
    expect(values.teachers).toEqual([{ id: "t2", name: "Rute" }]);
    expect(dropped).toEqual([{ id: "t1", name: "Paulo" }]);
    expect(values.location).toBe("Sala 3");
    expect(values.school?.lessonsCount).toBe(5);
  });
});

describe("aulas da turma (T7)", () => {
  const limits = { start: "2027-02-01", end: "2027-04-30", today: "2027-03-01" };
  const draft = (date: string, hasAttendance = false) => ({ id: "l1", position: 1, title: "", date, hasAttendance });

  it("aceita sem data e recusa fora do período", () => {
    expect(validateClassLessons([draft("")], limits).size).toBe(0);
    expect(validateClassLessons([draft("2027-01-31")], limits).get("l1")?.date).toBeTruthy();
    expect(validateClassLessons([draft("2027-04-30")], limits).size).toBe(0);
  });
  it("com chamada, a data vai até hoje, e a falta dela vale pelo início da turma", () => {
    expect(lessonMaxDate({ hasAttendance: true }, limits)).toBe("2027-03-01");
    expect(lessonMaxDate({ hasAttendance: false }, limits)).toBe("2027-04-30");
    expect(validateClassLessons([draft("2027-03-02", true)], limits).get("l1")?.date).toBeTruthy();
    expect(validateClassLessons([draft("", true)], { ...limits, today: "2027-01-15" }).get("l1")?.date).toBeTruthy();
  });
  it("manda o vazio como nulo e percebe a mudança", () => {
    const opening = classLessonDrafts([lessonRow(1, { title: null })]);
    expect(toClassLessonsPayload(opening)).toEqual([{ id: "lesson-1", title: null, lesson_date: null }]);
    expect(classLessonsChanged(opening, [{ ...opening[0], title: "  " }])).toBe(false);
    expect(classLessonsChanged(opening, [{ ...opening[0], title: "Nova" }])).toBe(true);
  });
  it("o estado da aula", () => {
    expect(lessonProgress({ has_attendance: true, attendance_open: true, lesson_date: null })).toBe("recorded");
    expect(lessonProgress({ has_attendance: false, attendance_open: true, lesson_date: null })).toBe("no_date");
    expect(lessonProgress({ has_attendance: false, attendance_open: false, lesson_date: "2027-03-01" })).toBe("not_happened");
    expect(lessonProgress({ has_attendance: false, attendance_open: true, lesson_date: "2027-03-01" })).toBe("not_recorded");
  });
});

describe("alunos (T8)", () => {
  const ana = enrollmentRow("1", "Ana Luz");
  const bia = enrollmentRow("2", "Bía Reis", { status: "approved", is_certification_source: true });
  const eu = enrollmentRow("3", "Eu Mesmo", { is_self: true });

  it("conta, filtra por situação e busca sem acento", () => {
    expect(countStudents([ana, bia, eu])).toEqual({ all: 3, in_progress: 2, approved: 1, failed: 0 });
    expect(filterStudents([ana, bia, eu], "approved", "")).toEqual([bia]);
    expect(filterStudents([ana, bia, eu], "all", "bia")).toEqual([bia]);
  });
  it("a própria linha não entra na seleção (ESC-20)", () => {
    expect(inProgressIds([ana, bia, eu])).toEqual(["1"]);
  });
  it("todos definidos só com pelo menos um aluno", () => {
    expect(allStatusesDefined([])).toBe(false);
    expect(allStatusesDefined([bia])).toBe(true);
    expect(allStatusesDefined([ana, bia])).toBe(false);
  });
  it("a consequência de cada mudança", () => {
    expect(certificationEffect(ana, "approved")).toBe("grant");
    expect(certificationEffect({ ...ana, member_certified_on: "2025-01-01" }, "approved")).toBe("keep");
    expect(certificationEffect(bia, "failed")).toBe("lose");
    expect(certificationEffect({ ...bia, fallback_class_name: "2026.1" }, "failed")).toBe("move");
    expect(certificationEffect({ ...bia, is_certification_source: false }, "failed")).toBeNull();
    expect(certificationEffect(ana, "failed")).toBeNull();
    expect(consequenceText(ana, "approved", "2027-03-01")).toBe(
      "Ana Luz vai receber a certificação de Pré-Encontro, concluída em 01/03/2027.",
    );
    expect(consequenceText(ana, "approved", null)).toBeNull();
  });
  it("o lote soma quem ganha e quem perde", () => {
    expect(bulkConsequences([ana, bia], "approved", "2027-03-01")).toHaveLength(1);
    expect(bulkConsequences([bia], "in_progress", "2027-03-01")[0]).toContain("deixa de valer");
  });
});

describe("textos das linhas", () => {
  it("período, dia e horário e resumo da escola", () => {
    expect(classPeriod("2027-02-01", "2027-04-30")).toBe("01/02 a 30/04/2027");
    expect(classPeriod("2026-12-01", "2027-02-01")).toBe("01/12/2026 a 01/02/2027");
    expect(classMeeting({ meeting_day: "Quarta", meeting_time: "20:00:00" })).toBe("Quarta, 20:00");
    expect(classMeeting({ meeting_day: null, meeting_time: null })).toBe("");
    expect(schoolSummary({ lessons_count: 4, prerequisite_names: ["Pré-Encontro"] })).toBe("4 aulas · Exige: Pré-Encontro");
  });
  it("presenças: a falta de registro é 'não lançada'", () => {
    expect(attendanceSummary({ present_count: 7, absent_count: 2, not_recorded_count: 1, attendance_rate: 70 })).toBe(
      "7 presenças · 2 faltas · 1 não lançada · 70%",
    );
    expect(attendanceSummary({ present_count: 0, absent_count: 0, not_recorded_count: 0, attendance_rate: null })).toBe(
      "0 presenças · 0 faltas · —",
    );
    expect(lessonStates(3, ["present", null])).toEqual(["present", "not_recorded", "not_recorded"]);
  });
});

describe("URL (P50)", () => {
  const params = (query: string) => new URLSearchParams(query);
  it("valor inválido não vira filtro", () => {
    expect(readSchoolStatus(params("status=x"))).toBeNull();
    expect(readClassFilters(params("school=abc&status=x"))).toEqual({ school: null, status: null });
    expect(readStudentFilter(params("status=x"))).toBe("all");
    expect(readLessonParam(params("lesson=3"))).toBe(3);
    expect(readLessonParam(params("lesson=0"))).toBeNull();
  });
  it("trocar o filtro volta para a página 1 e mantém a busca", () => {
    expect(writeClassFilters(params("q=ana&page=3"), { school: null, status: "open" }).toString()).toBe("q=ana&status=open");
  });
  it("a aba padrão segue o papel, e trocar de aba limpa o que é das outras", () => {
    expect(readClassTab(params(""), "manager")).toBe("students");
    expect(readClassTab(params(""), "teacher")).toBe("attendance");
    expect(writeClassTab(params("tab=students&status=approved"), "attendance", { lesson: 2 }).toString()).toBe("tab=attendance&lesson=2");
  });
  it("os chips", () => {
    expect(classFilterChips({ school: "s", status: "closed" }, "Pré").map((chip) => chip.text)).toEqual([
      "Escola: Pré",
      "Situação: Encerradas",
    ]);
  });
});

describe("recusas do servidor", () => {
  const refusal = (detail: object, message = "Motivo.") => ({
    code: "22023",
    message,
    details: JSON.stringify(detail),
    hint: "app_error",
  });
  it("classifica permissão, registro que sumiu, recusa e conexão", () => {
    expect(classifySchoolError({ code: "42501", message: "x" })).toEqual({ kind: "forbidden" });
    expect(classifySchoolError(refusal({ code: "class_not_found" }))).toEqual({ kind: "gone", message: "Motivo." });
    expect(classifySchoolError(refusal({ code: "school_not_found", field: "school_id" })).kind).toBe("refused");
    expect(classifySchoolError(new TypeError("Failed to fetch"))).toEqual({ kind: "connection" });
  });
  it("lê os itens do lote e o campo", () => {
    const result = classifySchoolError(
      refusal({ code: "batch_refused", items: [{ id: "m1", name: "Ana", code: "already", message: "Já está." }] }),
    );
    expect(result).toMatchObject({ kind: "refused", refusal: { items: [{ id: "m1", name: "Ana", message: "Já está." }] } });
    const named = { code: "school_name_taken", message: "x", field: "name", index: null, items: [], names: [] };
    expect(refusalField(named, ["name"])).toBe("name");
    expect(refusalField({ ...named, field: "outro" }, ["name"])).toBeNull();
  });
});

describe("bloqueios já conhecidos (T16)", () => {
  it("a escola: turmas, dependentes e certificações, nessa ordem", () => {
    expect(schoolDeletionBlock(schoolRow())).toBeNull();
    const all = { closed_classes_count: 1, required_by_names: ["UV"], certifications_count: 2 };
    expect(schoolDeletionBlock(schoolRow(all))?.code).toBe("school_has_classes");
    expect(schoolDeletionBlock(schoolRow({ ...all, closed_classes_count: 0 }))).toMatchObject({
      code: "school_is_prerequisite",
      message: expect.stringContaining("UV"),
    });
    expect(schoolDeletionBlock(schoolRow({ certifications_count: 2 }))?.code).toBe("school_has_certifications");
  });
  it("a turma: encerrada ou com aprovados", () => {
    expect(classDeletionBlock(classRow())).toBeNull();
    expect(classDeletionBlock(classRow({ is_closed: true, approved_count: 1 }))?.code).toBe("class_closed");
    expect(classDeletionBlock(classRow({ approved_count: 1 }))?.code).toBe("class_has_approved");
  });
});

describe("quem pode ser escolhido (P5)", () => {
  const person = (overrides: Partial<PersonOptionRow>): PersonOptionRow => ({
    member_id: "m1",
    name: "Ana",
    already_certified: false,
    already_in_class: false,
    in_consolidation: false,
    block_code: null, block_message: null, registered_elsewhere: false, registration_status: null,
    teacher_of_class: false,
    in_progress_class_name: null,
    missing_prerequisites: [],
    last_failed_class_name: null,
    ...overrides,
  });
  it("o motivo de cada impedimento", () => {
    expect(enrollBlockReason(person({}))).toBeNull();
    expect(enrollBlockReason(person({ already_in_class: true }))).toBe("Já está nesta turma");
    expect(enrollBlockReason(person({ teacher_of_class: true }))).toBe("É professor desta turma");
    expect(enrollBlockReason(person({ in_progress_class_name: "2026.2" }))).toContain("2026.2");
    expect(enrollBlockReason(person({ missing_prerequisites: ["Pré", "UV"] }))).toBe("Falta concluir: Pré, UV");
    expect(enrollNote(person({ last_failed_class_name: "2026.1" }))).toBe("Reprovado(a) na turma 2026.1");
  });
  it("o aluno da turma não pode ser professor dela", () => {
    expect(toTeacherOption(person({ already_in_class: true })).disabledReason).toBeTruthy();
    expect(toTeacherOption(person({})).disabledReason).toBeUndefined();
  });
});
