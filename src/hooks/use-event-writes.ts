import { useRef } from "react";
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

/** Os eventos iguais a este envio. Ele começa no futuro, então só podem estar entre os próximos. */
async function matchingEvents(sent: SaveEventArgs, signal: AbortSignal): Promise<string[]> {
  const ids: string[] = [];
  for (let offset = 0; ; offset += SEARCH_PAGE) {
    const { data, error } = await supabase
      .rpc("church_events_list", { _ended: false, _limit: SEARCH_PAGE, _offset: offset })
      .abortSignal(signal);
    if (error) throw error;
    const rows = data ?? [];
    ids.push(...rows.filter((row) => isCreatedEvent(row, sent)).map((row) => row.id));
    if (rows.length < SEARCH_PAGE) return ids;
  }
}

/**
 * Cria ou edita o evento. Devolve o id. O título pode se repetir (EVT-03), e a cópia nasce igual ao
 * original: antes de criar, guarda os que já eram iguais, para a nova tentativa nunca tomar um deles
 * pelo criado (GER-04).
 */
export function useSaveEvent() {
  /** Nulo: o envio nem chegou a sair. */
  const before = useRef<string[] | null>(null);
  const save = async (args: SaveEventArgs, signal: AbortSignal) => {
    if (!args._id) {
      before.current = null;
      before.current = await matchingEvents(args, signal);
    }
    return saveEvent(args, signal);
  };
  const findCreated = async (sent: SaveEventArgs, signal: AbortSignal) => {
    const known = before.current;
    if (!known) return null;
    return (await matchingEvents(sent, signal)).find((id) => !known.includes(id)) ?? null;
  };
  return useSchoolWrite(useCreateOnce(save, findCreated, sameEventContent), refreshAfterEventWrite);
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
