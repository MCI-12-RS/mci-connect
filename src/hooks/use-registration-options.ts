import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { RegistrationOutcome } from "@/lib/registration/outcome";
import { parseCells, parseCouples, type CellOption, type CoupleOption } from "@/lib/registration/types";
import { toSearchPatterns } from "@/lib/search";
import { OPTIONS_PAGE_SIZE, toOptionsPage, type OptionsPage } from "@/lib/selectors";
import { fetchPublicCells, fetchPublicCouples } from "@/services/registration/public";

/** De onde vêm os casais G12 e as células (INS-12): a sessão ou a credencial da inscrição sem login. */
export type RegistrationOptionsSource = { kind: "session" } | { kind: "public"; credential: string };

interface OptionsParams {
  source: RegistrationOptionsSource;
  search: string;
  enabled: boolean;
}

const nextPage = <T,>(page: OptionsPage<T>) => page.nextOffset;

function unwrap<T>(outcome: RegistrationOutcome<T>): T {
  if (outcome.kind !== "ok") throw new Error(`registration_options: ${outcome.kind}`);
  return outcome.data;
}

/** Os casais G12, 20 por vez, com a busca no servidor. A credencial não entra na chave do cache. */
export function useCoupleOptions({ source, search, enabled }: OptionsParams) {
  return useInfiniteQuery({
    queryKey: ["registration_options", "couples", source.kind, search],
    enabled,
    initialPageParam: 0,
    getNextPageParam: nextPage<CoupleOption>,
    queryFn: async ({ pageParam }): Promise<OptionsPage<CoupleOption>> => {
      const page = { patterns: toSearchPatterns(search), limit: OPTIONS_PAGE_SIZE + 1, offset: pageParam };
      if (source.kind === "public") return toOptionsPage(unwrap(await fetchPublicCouples(page, source.credential)), pageParam);
      const { data, error } = await supabase.rpc("g12_couple_options", { _patterns: page.patterns, _limit: page.limit, _offset: page.offset });
      if (error) throw error;
      return toOptionsPage(parseCouples(data), pageParam);
    },
  });
}

/** As células de toda a hierarquia do casal G12 escolhido. */
export function useCellOptionsOfCouple({ source, search, enabled, g12Id }: OptionsParams & { g12Id: string | null }) {
  return useInfiniteQuery({
    queryKey: ["registration_options", "cells", source.kind, g12Id, search],
    enabled: enabled && g12Id !== null,
    initialPageParam: 0,
    getNextPageParam: nextPage<CellOption>,
    queryFn: async ({ pageParam }): Promise<OptionsPage<CellOption>> => {
      if (g12Id === null) return { items: [], nextOffset: null };
      const page = { patterns: toSearchPatterns(search), limit: OPTIONS_PAGE_SIZE + 1, offset: pageParam };
      if (source.kind === "public") return toOptionsPage(unwrap(await fetchPublicCells(g12Id, page, source.credential)), pageParam);
      const { data, error } = await supabase.rpc("g12_cell_options", {
        _g12_id: g12Id,
        _patterns: page.patterns,
        _limit: page.limit,
        _offset: page.offset,
      });
      if (error) throw error;
      return toOptionsPage(parseCells(data), pageParam);
    },
  });
}
