import { supabase } from "@/integrations/supabase/client";
import { DELETION, useCreateOnce, useSchoolWrite } from "@/hooks/use-school-writes";
import { readBulkCancel } from "@/lib/enrollment/target";
import { isCreatedEvent, sameEventContent, type SaveEventArgs } from "@/lib/events/event-form";
import { refreshAfterEventWrite } from "@/lib/query-refresh";

// As gravações de Eventos (T12), só pelas RPCs, com o mesmo tratamento das de Escolas.

const SEARCH_PAGE = 50;

async function saveEvent(args: SaveEventArgs, signal: AbortSignal): Promise<string> {
  const { data, error } = await supabase.rpc("save_church_event", args).abortSignal(signal);
  if (error) throw error;
  return data;
}

/** O evento que um envio sem resposta pode ter criado. Ele começa no futuro, então está entre os próximos. */
async function findCreatedEvent(sent: SaveEventArgs, signal: AbortSignal): Promise<string | null> {
  for (let offset = 0; ; offset += SEARCH_PAGE) {
    const { data, error } = await supabase
      .rpc("church_events_list", { _ended: false, _limit: SEARCH_PAGE, _offset: offset })
      .abortSignal(signal);
    if (error) throw error;
    const rows = data ?? [];
    const found = rows.find((row) => isCreatedEvent(row, sent));
    if (found) return found.id;
    if (rows.length < SEARCH_PAGE) return null;
  }
}

/** Cria ou edita o evento. Devolve o id. */
export function useSaveEvent() {
  return useSchoolWrite(useCreateOnce(saveEvent, findCreatedEvent, sameEventContent), refreshAfterEventWrite);
}

export function useCancelEvent() {
  return useSchoolWrite(async (eventId: string, signal) => {
    const { data, error } = await supabase.rpc("cancel_church_event", { _id: eventId }).abortSignal(signal);
    if (error) throw error;
    return readBulkCancel(data);
  }, refreshAfterEventWrite);
}

export function useDeleteEvent() {
  return useSchoolWrite(async (eventId: string, signal) => {
    const { error } = await supabase.rpc("delete_church_event", { _id: eventId }).abortSignal(signal);
    if (error) throw error;
  }, refreshAfterEventWrite, DELETION);
}
