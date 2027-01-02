import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ConsolidationPerson, ConsolidationRow } from "@/lib/consolidation/person";
import type { ConsolidationSource } from "@/lib/consolidation/sources";
import { parseAppError, retryUnlessGate } from "@/lib/errors";
import type { ListParams, ListResult } from "@/lib/list-query";
import { toSearchPatterns } from "@/lib/search";
import { OPTIONS_PAGE_SIZE, OPTIONS_STALE_TIME_MS, toOptionsPage, type OptionsPage } from "@/lib/selectors";

// As leituras de "Em Consolidação" (CON.01, T19), só pelas RPCs e só para quem tem "Gerenciar
// Consolidação". Nenhuma tela de membros mostra estas pessoas.

/** A página e o total exato, em paralelo. A ordem (as mais recentes antes) é a da RPC. */
export function useConsolidationList({ page, pageSize, search }: ListParams, sources: readonly ConsolidationSource[]) {
  return useQuery({
    queryKey: ["consolidation", "list", { page, pageSize, search, sources }],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult<ConsolidationRow>> => {
      const patterns = toSearchPatterns(search);
      const args = {
        ...(patterns.length > 0 ? { _search: patterns } : {}),
        ...(sources.length > 0 ? { _registration_sources: [...sources] } : {}),
      };
      const [rows, count] = await Promise.all([
        supabase.rpc("consolidation_list", { ...args, _limit: pageSize, _offset: (page - 1) * pageSize }),
        supabase.rpc("consolidation_list_count", args),
      ]);
      if (rows.error) throw rows.error;
      if (count.error) throw count.error;
      return { rows: rows.data ?? [], total: count.data ?? 0 };
    },
  });
}

/** A pessoa para editar; `null` se ela não está mais Em Consolidação. */
export function useConsolidationPerson(memberId: string) {
  return useQuery({
    queryKey: ["consolidation", "person", memberId],
    // O formulário abre com o gravado agora, e a recarga não troca o que a pessoa digita.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: retryUnlessGate,
    queryFn: async (): Promise<ConsolidationPerson | null> => {
      const { data, error } = await supabase.rpc("consolidation_person", { _member_id: memberId });
      if (parseAppError(error)?.code === "consolidation_person_not_found") return null;
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

export type LeaderOptionRow = Database["public"]["Functions"]["consolidation_leader_options"]["Returns"][number];

/** Os membros ativos da igreja toda que podem ser o líder, 20 por vez, só com o nome (INS-21). */
export function useConsolidationLeaderOptions({ search, enabled }: { search: string; enabled: boolean }) {
  return useInfiniteQuery({
    queryKey: ["consolidation", "leader_options", search],
    enabled,
    staleTime: OPTIONS_STALE_TIME_MS,
    initialPageParam: 0,
    getNextPageParam: (lastPage: OptionsPage<LeaderOptionRow>) => lastPage.nextOffset,
    queryFn: async ({ pageParam }): Promise<OptionsPage<LeaderOptionRow>> => {
      const { data, error } = await supabase.rpc("consolidation_leader_options", {
        _search: toSearchPatterns(search),
        _limit: OPTIONS_PAGE_SIZE + 1,
        _offset: pageParam,
      });
      if (error) throw error;
      return toOptionsPage(data ?? [], pageParam);
    },
  });
}
