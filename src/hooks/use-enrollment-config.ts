import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readEnrollmentConfig, type EnrollmentConfig } from "@/lib/enrollment/config";

/**
 * A configuração das inscrições de uma turma, para o formulário (T6), só para o gestor. Sem `classId`
 * (a criação), só diz se já dá para cobrar. Sem cache: o formulário abre sempre com o que está gravado
 * agora. A do evento vem com mais dados, pela `useEventConfig`.
 */
export function useClassEnrollmentConfig(classId: string | null) {
  return useQuery({
    queryKey: ["registration_config", "class", classId],
    gcTime: 0,
    // A releitura ao voltar para a aba não muda o que a pessoa está digitando.
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<EnrollmentConfig> => {
      const { data, error } = await supabase.rpc("registration_config", { _kind: "class", ...(classId ? { _id: classId } : {}) });
      if (error) throw error;
      return readEnrollmentConfig(data);
    },
  });
}
