import { useRef } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshAccess } from "@/hooks/use-access";
import { requestGate, requestSessionCheck } from "@/lib/auth/session-check";
import { refreshAfterClassWrite, refreshAfterSchoolWrite } from "@/lib/query-refresh";
import { classFormFromRow, sameClassContent, toSaveClassArgs, type SaveClassArgs } from "@/lib/schools/class-form";
import { classifySchoolError, type SchoolWriteResult } from "@/lib/schools/errors";
import { CLASS_DETAIL_SELECT, SCHOOL_DETAIL_SELECT, type EnrollmentStatus } from "@/lib/schools/fields";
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
function useSchoolWrite<Args, Value>(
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
function useCreateOnce<Args extends { _id: string }>(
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
const DELETION = { refreshOnDone: false };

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
  const found = data && toSaveClassArgs(data.id, classFormFromRow(data));
  return found && sameClassContent(found, sent) ? found._id : null;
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
