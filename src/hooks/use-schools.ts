import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchListPage, withSearch, type ListParams, type ListResult } from "@/lib/list-query";
import { toRange } from "@/lib/pagination";
import { SCHOOL_DETAIL_SELECT, SCHOOL_LIST_SELECT, type SchoolDetailRow, type SchoolListRow } from "@/lib/schools/fields";
import type { SchoolStatusFilter } from "@/lib/schools/filters";
import { toSearchPatterns } from "@/lib/search";
import { optionsPageRange, OPTIONS_STALE_TIME_MS, toOptionsPage, type OptionsPage } from "@/lib/selectors";

// As leituras de Escolas (ESC.02, T1 a T3), sempre pela `schools_view`, que já traz só o que a pessoa vê.

/** As escolas da página, as ativas primeiro e por nome, com o total exato (T1). */
export function useSchoolsList({ page, pageSize, search }: ListParams, status: SchoolStatusFilter | null) {
  return useQuery({
    queryKey: ["schools", "list", { page, pageSize, search, status }],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult<SchoolListRow>> => {
      const patterns = toSearchPatterns(search);
      const [from, to] = toRange(page, pageSize);
      let rows = withSearch(supabase.from("schools_view").select(SCHOOL_LIST_SELECT, { count: "exact" }), patterns);
      if (status) rows = rows.eq("is_active", status === "active");
      return fetchListPage<SchoolListRow>(
        rows.order("is_active", { ascending: false }).order("name").order("id").range(from, to),
        () => {
          let total = withSearch(supabase.from("schools_view").select("id", { count: "exact", head: true }), patterns);
          if (status) total = total.eq("is_active", status === "active");
          return total;
        },
      );
    },
  });
}

/** Uma escola; `null` se ela não existe, foi excluída ou não é visível. */
export function useSchool(schoolId: string | null, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["schools", "detail", schoolId],
    enabled: enabled && !!schoolId,
    queryFn: async (): Promise<SchoolDetailRow | null> => {
      const { data, error } = await supabase
        .from("schools_view")
        .select(SCHOOL_DETAIL_SELECT)
        .eq("id", schoolId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export type SchoolOptionRow = Pick<SchoolListRow, "id" | "name" | "lessons_count" | "is_active">;

interface SchoolOptionsParams {
  search: string;
  enabled: boolean;
  /** Só as ativas: a escola de uma turma nova (T5). */
  activeOnly?: boolean;
  /** A própria escola não é pré-requisito dela mesma (T3). */
  excludeId?: string | null;
}

/** As opções de escola dos seletores, 20 por vez, com a busca no servidor. */
export function useSchoolOptions({ search, enabled, activeOnly = false, excludeId = null }: SchoolOptionsParams) {
  return useInfiniteQuery({
    queryKey: ["schools", "options", { search, activeOnly, excludeId }],
    enabled,
    staleTime: OPTIONS_STALE_TIME_MS,
    initialPageParam: 0,
    getNextPageParam: (lastPage: OptionsPage<SchoolOptionRow>) => lastPage.nextOffset,
    queryFn: async ({ pageParam }): Promise<OptionsPage<SchoolOptionRow>> => {
      const [from, to] = optionsPageRange(pageParam);
      let query = withSearch(
        supabase.from("schools_view").select("id, name, lessons_count, is_active"),
        toSearchPatterns(search),
      );
      if (activeOnly) query = query.eq("is_active", true);
      if (excludeId) query = query.neq("id", excludeId);
      const { data, error } = await query.order("name").order("id").range(from, to);
      if (error) throw error;
      return toOptionsPage(data ?? [], pageParam);
    },
  });
}
