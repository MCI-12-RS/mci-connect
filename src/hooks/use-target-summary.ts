import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readTargetSummary, type TargetSummary } from "@/lib/enrollment/target";
import type { RegistrationKind } from "@/lib/registrations/price-rule";

/** As contagens das inscrições de uma turma ou de um evento, só para quem cuida dele. */
export function useTargetSummary(kind: RegistrationKind, id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["registration_summary", kind, id],
    enabled,
    queryFn: async (): Promise<TargetSummary> => {
      const { data, error } = await supabase.rpc("registration_target_summary", { _kind: kind, _id: id });
      if (error) throw error;
      return readTargetSummary(data);
    },
  });
}
