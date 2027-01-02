import { Clock } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useHasPendingPayment } from "@/hooks/use-my-registrations";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";

/** O aviso de uma inscrição aguardando pagamento, em Eventos e em Minhas inscrições (T11, T16). */
export function PendingPaymentNotice() {
  const { data: hasPending } = useHasPendingPayment();
  if (!hasPending) return null;
  return (
    <Alert>
      <Clock className="h-4 w-4" aria-hidden="true" />
      <AlertDescription>{REGISTRATION_TEXTS.mine.awaitingPayment}</AlertDescription>
    </Alert>
  );
}
