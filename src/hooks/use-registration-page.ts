import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { failureFromError } from "@/lib/registration/outcome";
import { parseRegistrationPage, type RegistrationPage } from "@/lib/registration/types";
import { fetchPublicPage, type RegistrationTarget } from "@/services/registration/public";

/** A raiz das leituras de inscrição: toda gravação de inscrição, turma ou evento a recarrega. */
export const REGISTRATION_QUERY_ROOT = ["registration"] as const;

async function fetchSessionPage({ kind, id }: RegistrationTarget): Promise<RegistrationPage | null> {
  const { data, error } = await supabase.rpc("registration_page", { _kind: kind, _id: id });
  if (error) {
    if (failureFromError(error).kind === "not_found") return null;
    throw error;
  }
  const page = parseRegistrationPage(data);
  if (!page) throw new Error("registration_page: resposta fora do contrato");
  return page;
}

interface RegistrationPageOptions {
  withSession: boolean;
  enabled?: boolean;
  /** Relê ao montar, mesmo com a página no cache: o formulário de edição (`useOpeningRead`). */
  fresh?: boolean;
}

/**
 * A turma ou o evento como a página pública o mostra (INS-24, INS-27). Com sessão, traz também a situação
 * de quem está logado (`self`). `null`: não existe ou foi excluído.
 */
export function useRegistrationPage(target: RegistrationTarget | null, { withSession, enabled = true, fresh = false }: RegistrationPageOptions) {
  return useQuery({
    queryKey: [...REGISTRATION_QUERY_ROOT, "page", target?.kind, target?.id, withSession ? "session" : "public"],
    enabled: enabled && target !== null,
    refetchOnMount: fresh ? "always" : true,
    queryFn: async (): Promise<RegistrationPage | null> => {
      if (!target) return null;
      if (withSession) return fetchSessionPage(target);
      const outcome = await fetchPublicPage(target);
      if (outcome.kind === "ok") return outcome.data;
      if (outcome.kind === "not_found") return null;
      throw new Error("registration_public_page");
    },
  });
}
