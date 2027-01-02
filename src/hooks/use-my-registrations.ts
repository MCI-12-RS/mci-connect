import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ListResult } from "@/lib/list-query";
import { parseReceipt, type EnrollmentStep, type Receipt, type ReceiptMethod, type RegistrationKind, type RegistrationMadeBy, type RegistrationStatus } from "@/lib/registration/types";

type MyRegistrationsRow = Database["public"]["Functions"]["my_registrations"]["Returns"][number];

/** Uma linha de "Minhas inscrições": o `types.ts` não diz o que a RPC devolve nulo. */
export interface MyRegistration {
  /** Nulo na matrícula direta, que não tem inscrição. */
  registration_id: string | null;
  enrollment_id: string | null;
  kind: RegistrationKind;
  target_id: string;
  name: string;
  school_name: string | null;
  starts_at: string | null;
  start_date: string | null;
  end_date: string | null;
  is_self: boolean;
  person_name: string | null;
  made_by: RegistrationMadeBy | null;
  status: RegistrationStatus | null;
  amount: number | null;
  expires_at: string | null;
  enrollment_step: EnrollmentStep | null;
  receipt_number: string | null;
  receipt_method: ReceiptMethod | null;
  is_direct: boolean;
}

const MADE_BY: readonly RegistrationMadeBy[] = ["organization", "other", "self"];

const toMyRegistration = (row: MyRegistrationsRow): MyRegistration => ({
  ...row,
  made_by: MADE_BY.find((value) => value === row.made_by) ?? null,
});

const MY_REGISTRATIONS_KEY = ["registration", "mine"] as const;

/** As inscrições de quem está logado e as que fez para outros, com as matrículas diretas (T16). */
export function useMyRegistrations({ page, pageSize }: { page: number; pageSize: number }, status: RegistrationStatus | null) {
  return useQuery({
    queryKey: [...MY_REGISTRATIONS_KEY, "list", { page, pageSize, status }],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult<MyRegistration>> => {
      const filter = status ? { _statuses: [status] } : {};
      const [rows, total] = await Promise.all([
        supabase.rpc("my_registrations", { ...filter, _limit: pageSize, _offset: (page - 1) * pageSize }),
        supabase.rpc("my_registrations_count", filter),
      ]);
      if (rows.error) throw rows.error;
      if (total.error) throw total.error;
      return { rows: rows.data.map(toMyRegistration), total: total.data };
    },
  });
}

/** Há uma inscrição esperando o pagamento? O aviso no topo de Minhas inscrições e de Eventos. */
export function useHasPendingPayment({ enabled = true } = {}) {
  return useQuery({
    queryKey: [...MY_REGISTRATIONS_KEY, "pending"],
    enabled,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc("my_registrations_count", { _statuses: ["pending_payment"] });
      if (error) throw error;
      return data > 0;
    },
  });
}

/** O comprovante de uma inscrição; `null` se ela não tem um ou não é visível. */
export function useRegistrationReceipt(registrationId: string | null) {
  return useQuery({
    queryKey: ["registration", "receipt", registrationId],
    enabled: registrationId !== null,
    queryFn: async (): Promise<Receipt | null> => {
      if (!registrationId) return null;
      const { data, error } = await supabase.rpc("registration_receipt", { _id: registrationId });
      if (error) throw error;
      return parseReceipt(data);
    },
  });
}
