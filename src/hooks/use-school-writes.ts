import { useRef, useState } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshAccess } from "@/hooks/use-access";
import { requestGate, requestSessionCheck } from "@/lib/auth/session-check";
import { refreshAfterClassWrite, refreshAfterSchoolWrite } from "@/lib/query-refresh";
import { applyEntries, planSave, savedMarks, withExpected, type AttendanceDraft, type AttendanceEntry } from "@/lib/schools/attendance";
import type { GrantRequest } from "@/lib/schools/certifications";
import { isCreatedClass, sameClassContent, type SaveClassArgs } from "@/lib/schools/class-form";
import { readBulkCancel } from "@/lib/enrollment/target";
import { classifySchoolError, isAttendanceChanged, type SchoolWriteResult } from "@/lib/schools/errors";
import { fetchLessonAttendance, lessonAttendanceKey } from "@/hooks/use-lesson-attendance";
import { CLASS_DETAIL_SELECT, SCHOOL_DETAIL_SELECT, type EnrollmentRow, type EnrollmentStatus, type LessonAttendanceRow } from "@/lib/schools/fields";
import { toClassLessonsPayload, type ClassLessonDraft } from "@/lib/schools/lessons";
import { sameSchoolContent, schoolFormFromRow, toSaveSchoolArgs, type SaveSchoolArgs } from "@/lib/schools/school-form";

// As gravações de Escolas e Turmas (ESC.02), só pelas RPCs: uma chamada, uma transação. Os hooks não
// lançam: resolvem com o resultado classificado (`SchoolWriteResult`).

/** O tempo-limite das gravações, como nas células: passado ele, é uma queda de conexão. */
export const SCHOOL_WRITE_TIMEOUT_MS = 20_000;

/**
 * Uma gravação: o erro é classificado, a recusa de permissão relê a sessão e o acesso, e as telas
 * recarregam. Recarregam também na recusa e na queda de conexão: o que estava na tela pode ter mudado.
 */
export function useSchoolWrite<Args, Value>(
  write: (args: Args, signal: AbortSignal) => Promise<Value>,
  refresh: (queryClient: QueryClient) => Promise<void>,
  { refreshOnDone = true } = {},
) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: async (args: Args): Promise<SchoolWriteResult<Value>> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SCHOOL_WRITE_TIMEOUT_MS);
      try {
        return { kind: "done", value: await write(args, controller.signal) };
      } catch (error) {
        return classifySchoolError(error);
      } finally {
        clearTimeout(timer);
      }
    },
    onSuccess: (result) => {
      if (result.kind === "gate") {
        requestGate(result.code);
        return;
      }
      if (result.kind === "forbidden" || result.kind === "gone") requestSessionCheck();
      if (result.kind === "forbidden") void refreshAccess(queryClient);
      if (result.kind !== "done" || refreshOnDone) void refresh(queryClient);
    },
  });
  return { send: mutation.mutateAsync, isPending: mutation.isPending };
}

/**
 * Um cadastro sem id do cliente (as RPCs devolvem o id): se a chamada ficou sem resposta, a nova
 * tentativa procura antes o que ela pode ter criado. Achado, a gravação vale; se a pessoa corrigiu o
 * formulário depois, as correções vão como edição. Assim a repetição nunca cria um segundo registro.
 */
export function useCreateOnce<Args extends { _id: string }>(
  save: (args: Args, signal: AbortSignal) => Promise<string>,
  findCreated: (sent: Args, signal: AbortSignal) => Promise<string | null>,
  same: (a: Args, b: Args) => boolean,
) {
  const unanswered = useRef<Args | null>(null);
  return async (args: Args, signal: AbortSignal): Promise<string> => {
    if (args._id) return save(args, signal);
    const sent = unanswered.current;
    if (sent) {
      const createdId = await findCreated(sent, signal);
      if (createdId) return same(sent, args) ? createdId : save({ ...args, _id: createdId }, signal);
    }
    unanswered.current = args;
    try {
      const id = await save(args, signal);
      unanswered.current = null;
      return id;
    } catch (error) {
      // Uma recusa do servidor é certa: nada foi gravado.
      if (classifySchoolError(error).kind !== "connection") unanswered.current = null;
      throw error;
    }
  };
}

// --- Escolas ---

async function saveSchool(args: SaveSchoolArgs, signal: AbortSignal): Promise<string> {
  const { data, error } = await supabase.rpc("save_school", args).abortSignal(signal);
  if (error) throw error;
  return data;
}

async function findCreatedSchool(sent: SaveSchoolArgs, signal: AbortSignal): Promise<string | null> {
  const { data, error } = await supabase
    .from("schools_view")
    .select(SCHOOL_DETAIL_SELECT)
    .eq("name", sent._name)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  const found = data && toSaveSchoolArgs(data.id, schoolFormFromRow(data, () => ""));
  return found && sameSchoolContent(found, sent) ? found._id : null;
}

/** Cria ou edita a escola (T3). Devolve o id. */
export function useSaveSchool() {
  return useSchoolWrite(useCreateOnce(saveSchool, findCreatedSchool, sameSchoolContent), refreshAfterSchoolWrite);
}

export function useSetSchoolActive() {
  return useSchoolWrite(async ({ schoolId, active }: { schoolId: string; active: boolean }, signal) => {
    const { error } = await supabase.rpc("set_school_active", { _id: schoolId, _is_active: active }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterSchoolWrite);
}

/** Excluído o registro, a recarga fica com a página, que antes volta para a lista. */
export const DELETION = { refreshOnDone: false };

export function useDeleteSchool() {
  return useSchoolWrite(async (schoolId: string, signal) => {
    const { error } = await supabase.rpc("delete_school", { _id: schoolId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterSchoolWrite, DELETION);
}

// --- Turmas ---

async function saveClass(args: SaveClassArgs, signal: AbortSignal): Promise<string> {
  const { data, error } = await supabase.rpc("save_school_class", args).abortSignal(signal);
  if (error) throw error;
  return data;
}

async function findCreatedClass(sent: SaveClassArgs, signal: AbortSignal): Promise<string | null> {
  const { data, error } = await supabase
    .from("school_classes_view")
    .select(CLASS_DETAIL_SELECT)
    .eq("school_id", sent._school_id)
    .eq("name", sent._name)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return data && isCreatedClass(data, sent) ? data.id : null;
}

/** Cria ou edita a turma (T5). Devolve o id. */
export function useSaveClass() {
  return useSchoolWrite(useCreateOnce(saveClass, findCreatedClass, sameClassContent), refreshAfterClassWrite);
}

export function useSaveClassLessons() {
  return useSchoolWrite(async ({ classId, lessons }: { classId: string; lessons: readonly ClassLessonDraft[] }, signal) => {
    const { error } = await supabase
      .rpc("save_class_lessons", { _class_id: classId, _lessons: toClassLessonsPayload(lessons) })
      .abortSignal(signal);
    if (error) throw error;
  }, refreshAfterClassWrite);
}

export function useCloseClass() {
  return useSchoolWrite(async (classId: string, signal) => {
    const { error } = await supabase.rpc("close_school_class", { _class_id: classId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterClassWrite);
}

/** "Cancelar inscrições da turma" (T7). */
export function useCancelClassRegistrations() {
  return useSchoolWrite(async (classId: string, signal) => {
    const { data, error } = await supabase.rpc("cancel_class_registrations", { _class_id: classId }).abortSignal(signal);
    if (error) throw error;
    return readBulkCancel(data);
  }, refreshAfterClassWrite);
}

export function useReopenClass() {
  return useSchoolWrite(async (classId: string, signal) => {
    const { error } = await supabase.rpc("reopen_school_class", { _class_id: classId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterClassWrite);
}

export function useDeleteClass() {
  return useSchoolWrite(async (classId: string, signal) => {
    const { error } = await supabase.rpc("delete_school_class", { _class_id: classId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterClassWrite, DELETION);
}

// --- Alunos ---

/** Matricula as pessoas, tudo ou nada (ESC-11). Devolve quantas. */
export function useEnrollMembers() {
  return useSchoolWrite(async ({ classId, memberIds }: { classId: string; memberIds: string[] }, signal) => {
    const { data, error } = await supabase
      .rpc("enroll_members", { _class_id: classId, _member_ids: memberIds })
      .abortSignal(signal);
    if (error) throw error;
    return data;
  }, refreshAfterSchoolWrite);
}

export function useRemoveEnrollment() {
  return useSchoolWrite(async (enrollmentId: string, signal) => {
    const { error } = await supabase.rpc("remove_enrollment", { _enrollment_id: enrollmentId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterSchoolWrite);
}

export interface SetStatusRequest {
  classId: string;
  enrollmentIds: string[];
  status: EnrollmentStatus;
  reason: string;
}

/** A situação de um ou vários alunos, tudo ou nada (ESC-19). Devolve quantos mudaram. */
export function useSetEnrollmentStatus() {
  return useSchoolWrite(async ({ classId, enrollmentIds, status, reason }: SetStatusRequest, signal) => {
    const { data, error } = await supabase
      .rpc("set_enrollment_status", {
        _class_id: classId,
        _enrollment_ids: enrollmentIds,
        _status: status,
        ...(reason.trim() ? { _reason: reason.trim() } : {}),
      })
      .abortSignal(signal);
    if (error) throw error;
    return data;
  }, refreshAfterSchoolWrite);
}

// --- Chamada ---

export interface SaveAttendanceRequest {
  lessonId: string;
  draft: AttendanceDraft;
  students: readonly EnrollmentRow[];
}

export interface SaveAttendanceOutcome {
  /** O que o servidor tinha antes deste envio. */
  rows: LessonAttendanceRow[];
  /** Quantos alunos foram enviados. */
  sent: number;
  /** Outra pessoa mudou a presença destes: nada foi enviado. */
  conflicts: string[];
  /** Desfeitas na tela, mas gravadas por um envio que tinha ficado sem resposta. */
  alreadyRecorded: string[];
}

/** Quantas vezes o mesmo "Salvar" lê a aula e envia: a segunda é para quando alguém grava entre as duas coisas. */
const ATTENDANCE_ATTEMPTS = 2;

/**
 * Grava a chamada de uma aula, só com os alunos que mudaram, tudo ou nada (ESC-15). Antes de todo envio,
 * relê a aula: se outra pessoa mudou a presença de alguém marcado, nada vai, e a tela pede para
 * conferir. Se a mudança chega depois da leitura, o servidor recusa o envio, e a aula é relida e
 * comparada de novo. `unanswered` é o que foi enviado e ficou sem resposta: o servidor pode ter gravado ou não.
 */
export function useSaveAttendance() {
  const queryClient = useQueryClient();
  const [unanswered, setUnanswered] = useState<readonly AttendanceEntry[]>([]);
  const write = useSchoolWrite(async ({ lessonId, draft, students }: SaveAttendanceRequest, signal): Promise<SaveAttendanceOutcome> => {
    const key = lessonAttendanceKey(lessonId);
    for (let attempt = 1; ; attempt += 1) {
      // Uma recarga mais antiga que ainda não chegou não passa por cima desta leitura.
      await queryClient.cancelQueries({ queryKey: key });
      const rows = await fetchLessonAttendance(lessonId, signal);
      queryClient.setQueryData<LessonAttendanceRow[]>(key, rows);
      const saved = savedMarks(rows);
      const { entries, conflicts, alreadyRecorded } = planSave(draft, saved, students, unanswered);
      if (conflicts.length > 0 || entries.length === 0) {
        setUnanswered([]);
        return { rows, sent: 0, conflicts, alreadyRecorded };
      }
      setUnanswered([...unanswered, ...entries]);
      const { error } = await supabase
        .rpc("save_attendance", { _class_lesson_id: lessonId, _entries: withExpected(entries, saved) })
        .abortSignal(signal);
      if (!error) {
        queryClient.setQueryData<LessonAttendanceRow[]>(key, applyEntries(rows, entries));
        setUnanswered([]);
        return { rows, sent: entries.length, conflicts, alreadyRecorded };
      }
      // Uma recusa do servidor é certa: este envio não gravou nada.
      const failure = classifySchoolError(error);
      if (failure.kind !== "connection") setUnanswered(unanswered);
      if (!isAttendanceChanged(failure) || attempt === ATTENDANCE_ATTEMPTS) throw error;
    }
  }, refreshAfterSchoolWrite);
  return { ...write, unanswered, forgetUnanswered: () => setUnanswered([]) };
}

// --- Certificações ---

/** A certificação igual a este pedido, se ela já foi gravada. */
async function findGranted(request: GrantRequest, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await supabase
    .from("member_certifications_view")
    .select("completed_on, notes, source")
    .eq("member_id", request.memberId)
    .eq("school_id", request.schoolId)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return data?.source === "manual" && data.completed_on === request.completedOn && data.notes === request.notes;
}

/**
 * Concede a certificação manual (ESC-27). Se a tentativa anterior ficou sem resposta, procura antes o
 * que ela pode ter gravado: a mesma certificação vale como concedida, e não como repetida.
 */
export function useGrantCertification() {
  const unanswered = useRef(false);
  return useSchoolWrite(async (request: GrantRequest, signal) => {
    if (unanswered.current && (await findGranted(request, signal))) {
      unanswered.current = false;
      return;
    }
    unanswered.current = true;
    const { error } = await supabase
      .rpc("grant_certification", {
        _member_id: request.memberId,
        _school_id: request.schoolId,
        _completed_on: request.completedOn,
        ...(request.notes ? { _notes: request.notes } : {}),
      })
      .abortSignal(signal);
    if (error) {
      // Uma recusa do servidor é certa: nada foi gravado.
      if (classifySchoolError(error).kind !== "connection") unanswered.current = false;
      throw error;
    }
    unanswered.current = false;
  }, refreshAfterSchoolWrite);
}

export function useRevokeCertification() {
  return useSchoolWrite(async (certificationId: string, signal) => {
    const { error } = await supabase.rpc("revoke_certification", { _certification_id: certificationId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterSchoolWrite);
}
