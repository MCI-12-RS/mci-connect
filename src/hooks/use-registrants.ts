import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSchoolWrite } from "@/hooks/use-school-writes";
import { REGISTRATION_QUERY_ROOT } from "@/hooks/use-registration-page";
import type { ListParams, ListResult } from "@/lib/list-query";
import { refreshAfterRegistrationWrite } from "@/lib/query-refresh";
import type { RegistrantFilters } from "@/lib/registrants/filters";
import { fromManagerRow, fromTeacherRow, type Registrant } from "@/lib/registrants/registrant";
import { toSearchPatterns } from "@/lib/search";
import type { RegistrationTarget } from "@/services/registration/public";

// Os inscritos de uma turma ou de um evento (T17) e o que o gestor faz com eles, só pelas RPCs. A ordem
// (as mais recentes antes) é a do servidor.

interface RegistrantsParams {
  target: RegistrationTarget;
  isManager: boolean;
  params: ListParams;
  filters: RegistrantFilters;
}

interface PageArgs extends Pick<RegistrantsParams, "target" | "filters"> {
  patterns: string[];
  limit: number;
  offset: number;
}

const filterArgs = ({ patterns, filters }: PageArgs) => ({
  ...(patterns.length > 0 ? { _patterns: patterns } : {}),
  ...(filters.statuses.length > 0 ? { _statuses: [...filters.statuses] } : {}),
  ...(filters.steps.length > 0 ? { _steps: [...filters.steps] } : {}),
});

async function readForManager(args: PageArgs): Promise<ListResult<Registrant>> {
  const { target, filters, limit, offset } = args;
  const shared = { _kind: target.kind, _id: target.id, ...filterArgs(args), ...(filters.cellId ? { _cell_ids: [filters.cellId] } : {}) };
  const [rows, count] = await Promise.all([
    supabase.rpc("registrations_list", { ...shared, _limit: limit, _offset: offset }),
    supabase.rpc("registrations_list_count", shared),
  ]);
  if (rows.error) throw rows.error;
  if (count.error) throw count.error;
  return { rows: (rows.data ?? []).map(fromManagerRow), total: count.data ?? 0 };
}

async function readForTeacher(args: PageArgs): Promise<ListResult<Registrant>> {
  const read = async (limit: number, offset: number) => {
    const { data, error } = await supabase.rpc("class_registrations_teacher_list", {
      _class_id: args.target.id,
      ...filterArgs(args),
      _limit: limit,
      _offset: offset,
    });
    if (error) throw error;
    return data ?? [];
  };
  const rows = await read(args.limit, args.offset);
  // O total vem nas linhas: depois do fim da lista, ele é lido na primeira.
  const counted = rows.length === 0 && args.offset > 0 ? await read(1, 0) : rows;
  return { rows: rows.map(fromTeacherRow), total: counted[0]?.total_count ?? 0 };
}

export function useRegistrants({ target, isManager, params, filters }: RegistrantsParams) {
  const { page, pageSize, search } = params;
  return useQuery({
    queryKey: [...REGISTRATION_QUERY_ROOT, "registrants", target.kind, target.id, { isManager, page, pageSize, search, filters }],
    placeholderData: keepPreviousData,
    queryFn: () =>
      (isManager ? readForManager : readForTeacher)({
        target,
        filters,
        patterns: toSearchPatterns(search),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
  });
}

/** Aprova a matrícula de uma ou várias inscrições, tudo ou nada (ESC-39). Devolve quantas. */
export const useApproveRegistrations = () =>
  useSchoolWrite(async (ids: readonly string[], signal) => {
    const { data, error } = await supabase.rpc("registration_approve", { _ids: [...ids] }).abortSignal(signal);
    if (error) throw error;
    return data;
  }, refreshAfterRegistrationWrite);

/** Recusa a matrícula, com o motivo, e cancela a inscrição (ESC-39). */
export const useRefuseRegistration = () =>
  useSchoolWrite(async ({ id, reason }: { id: string; reason: string }, signal) => {
    const { error } = await supabase.rpc("registration_refuse", { _id: id, _reason: reason }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterRegistrationWrite);

/** Cancela a inscrição; a do aluno o tira da turma (INS-15). */
export const useCancelRegistration = () =>
  useSchoolWrite(async (id: string, signal) => {
    const { error } = await supabase.rpc("registration_cancel", { _id: id }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterRegistrationWrite);
