import { useRef } from "react";
import { RecordSheet } from "@/components/RecordSheet";
import { LoadFailed } from "@/components/schools/SchoolScreenParts";
import { Skeleton } from "@/components/ui/skeleton";
import { useRegistrationReceipt } from "@/hooks/use-my-registrations";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import { ReceiptView } from "./ReceiptView";

const TEXTS = REGISTRATION_TEXTS.receipt;

interface ReceiptSheetProps {
  /** A inscrição aberta; `null`, fechado. */
  registrationId: string | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O comprovante num painel (P92), em Minhas inscrições e em Inscritos. */
export function ReceiptSheet({ registrationId, onClose, onCloseAutoFocus }: ReceiptSheetProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { data, isPending, refetch } = useRegistrationReceipt(registrationId);
  return (
    <RecordSheet ref={titleRef} open={registrationId !== null} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus} title={TEXTS.title} closeLabel={TEXTS.close}>
      {data ? (
        <ReceiptView receipt={data} />
      ) : isPending ? (
        <Skeleton className="h-64 w-full" aria-busy="true" />
      ) : (
        <LoadFailed what={TEXTS.what} onRetry={() => void refetch()} />
      )}
    </RecordSheet>
  );
}
