import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CERTIFICATION_SELECT, MEMBER_CLASS_SELECT, type CertificationRow, type MemberClassRow } from "@/lib/schools/fields";

// As leituras de "Escolas do membro" (T13), só quando o cadastro ou o painel abre. As views já trazem
// só o que a pessoa vê.

/** As certificações de um membro, a mais recente primeiro. */
export function useMemberCertifications(memberId: string | null) {
  return useQuery({
    queryKey: ["member_certifications", memberId],
    enabled: !!memberId,
    queryFn: async (): Promise<CertificationRow[]> => {
      const { data, error } = await supabase
        .from("member_certifications_view")
        .select(CERTIFICATION_SELECT)
        .eq("member_id", memberId)
        .order("completed_on", { ascending: false })
        .order("id");
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** As turmas em que um membro é ou foi aluno, a mais recente primeiro. */
export function useMemberClasses(memberId: string) {
  return useQuery({
    queryKey: ["school_enrollments", "member", memberId],
    queryFn: async (): Promise<MemberClassRow[]> => {
      const { data, error } = await supabase
        .from("school_enrollments_view")
        .select(MEMBER_CLASS_SELECT)
        .eq("member_id", memberId)
        .order("class_start_date", { ascending: false })
        .order("id");
      if (error) throw error;
      return data ?? [];
    },
  });
}
