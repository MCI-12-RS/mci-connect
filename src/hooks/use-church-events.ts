import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseAppError } from "@/lib/errors";
import {
  EVENTS_PAGE_SIZE,
  readEventConfig,
  readEventPage,
  type EventConfig,
  type EventListRow,
  type EventPage,
} from "@/lib/events/event";

// As leituras de Eventos (T11 e T12), sempre pelas RPCs, que já trazem o que a pessoa vê.

/** Uma página da lista, na ordem do servidor: os que não terminaram ou, com `ended`, os terminados há até 30 dias. */
export function useChurchEvents({ page, ended, enabled = true }: { page: number; ended: boolean; enabled?: boolean }) {
  return useQuery({
    queryKey: ["church_events", "list", { page, ended }],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: EventListRow[]; total: number }> => {
      const read = async (offset: number, limit: number): Promise<EventListRow[]> => {
        const { data, error } = await supabase.rpc("church_events_list", { _ended: ended, _limit: limit, _offset: offset });
        if (error) throw error;
        return data ?? [];
      };
      const rows = await read((page - 1) * EVENTS_PAGE_SIZE, EVENTS_PAGE_SIZE);
      // O total vem nas linhas: depois do fim da lista, ele é lido na primeira.
      const counted = rows.length === 0 && page > 1 ? await read(0, 1) : rows;
      return { rows, total: counted[0]?.total_count ?? 0 };
    },
  });
}

/** A página de um evento; `null` se ele não existe ou foi excluído. */
export function useChurchEvent(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["church_events", "detail", id],
    enabled,
    queryFn: async (): Promise<EventPage | null> => {
      const { data, error } = await supabase.rpc("registration_page", { _kind: "event", _id: id });
      if (parseAppError(error)?.code === "event_not_found") return null;
      if (error) throw error;
      return readEventPage(data);
    },
  });
}

/** O que o formulário precisa além da página (só o gestor). Sem cache: abre com o que está gravado agora. */
export function useEventConfig(id: string | null) {
  return useQuery({
    queryKey: ["registration_config", "event", id],
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<EventConfig> => {
      const { data, error } = await supabase.rpc("registration_config", { _kind: "event", ...(id ? { _id: id } : {}) });
      if (error) throw error;
      return readEventConfig(data);
    },
  });
}
