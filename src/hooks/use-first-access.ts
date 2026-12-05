import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { retryDashboard, type DashboardQueryOptions } from "@/hooks/use-dashboard";
import { readFirstAccess, type FirstAccessNumbers } from "@/lib/dashboard/first-access";

// O card "Primeiro acesso" (spec E3, RN-14, DT-09): duas contagens da
// `dashboard_first_access`, sem nomes nem hash. Só quem tem `view_all_church`
// consulta (a página passa `enabled`); sem ela, o banco responde 42501, que
// não é repetido e, para o card, vale o mesmo que "sem pendentes".

/**
 * Dentro de `["dashboard"]`: as gravações de membro (exclusão e restauração,
 * RN-14 d) recarregam o card com o resto do Dashboard (`query-refresh.ts`), e a
 * redefinição de senha (RN-14 e) o recarrega pela própria chave.
 */
export const DASHBOARD_FIRST_ACCESS_KEY = ["dashboard", "first_access"] as const;

export function useDashboardFirstAccess({ enabled = true }: DashboardQueryOptions = {}) {
  return useQuery({
    enabled,
    queryKey: DASHBOARD_FIRST_ACCESS_KEY,
    retry: retryDashboard,
    queryFn: async (): Promise<FirstAccessNumbers> => {
      const { data, error } = await supabase.rpc("dashboard_first_access");
      if (error) throw error;
      return readFirstAccess(data?.[0]);
    },
  });
}
