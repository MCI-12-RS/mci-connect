import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshAccess } from "@/hooks/use-access";
import { classifyUpdateError, type MemberSaveResult } from "@/hooks/use-member-save";
import { SCHOOL_WRITE_TIMEOUT_MS, useSchoolWrite } from "@/hooks/use-school-writes";
import { requestSessionCheck } from "@/lib/auth/session-check";
import { concludeErrorFromBody } from "@/lib/consolidation/errors";
import { parseAppError, readFunctionErrorBody } from "@/lib/errors";
import type { MemberWrite } from "@/lib/members/fields";
import { refreshAfterConsolidationWrite, refreshAfterMemberWrite } from "@/lib/query-refresh";

// As gravações de "Em Consolidação" (CON.01, T19). Não lançam: resolvem com o resultado classificado.

export interface ConcludeRequest {
  memberId: string;
  leaderId: string;
}

/**
 * Conclui a consolidação pela Edge Function: a mesma pessoa, com a conta de acesso e o líder (GER-07).
 * Repetir com o mesmo líder não faz nada de novo (`replayed`), então a nova tentativa depois de uma
 * queda de conexão é segura.
 */
export function useConcludeConsolidation() {
  return useSchoolWrite(async (request: ConcludeRequest, signal) => {
    const { error } = await supabase.functions.invoke("consolidation-conclude", { body: request, signal });
    if (error) throw concludeErrorFromBody(await readFunctionErrorBody(error)) ?? error;
  }, refreshAfterMemberWrite);
}

export function useDeleteConsolidationPerson() {
  return useSchoolWrite(async (memberId: string, signal) => {
    const { error } = await supabase.rpc("delete_consolidation_person", { _member_id: memberId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterConsolidationWrite);
}

export type ConsolidationSaveResult = MemberSaveResult;

interface SaveRequest {
  memberId: string;
  patch: MemberWrite;
}

/**
 * Edita os dados pessoais, só com o que mudou, pelas mesmas regras e recusas do cadastro de membro
 * (INS-22). Sem mudança, nada é enviado.
 */
export function useSaveConsolidationPerson() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: async ({ memberId, patch }: SaveRequest): Promise<boolean> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SCHOOL_WRITE_TIMEOUT_MS);
      try {
        const { data, error } = await supabase
          .rpc("save_consolidation_person", { _member_id: memberId, _person: patch })
          .abortSignal(controller.signal);
        if (error) throw error;
        return data === true;
      } finally {
        clearTimeout(timer);
      }
    },
  });

  const save = async (request: SaveRequest): Promise<ConsolidationSaveResult> => {
    if (Object.keys(request.patch).length === 0) return { kind: "unchanged" };
    const result = await mutation.mutateAsync(request).then(
      (changed): ConsolidationSaveResult => ({ kind: changed ? "saved" : "unchanged" }),
      (error: unknown): ConsolidationSaveResult =>
        parseAppError(error)?.code === "consolidation_person_not_found" ? { kind: "gone" } : classifyUpdateError(error),
    );
    if (result.kind === "gone") requestSessionCheck();
    if (result.kind === "refused" && result.refusal.rereadAccess) void refreshAccess(queryClient);
    if (result.kind === "saved" || result.kind === "gone" || result.kind === "failed") void refreshAfterConsolidationWrite(queryClient);
    return result;
  };

  return { save, isPending: mutation.isPending };
}
