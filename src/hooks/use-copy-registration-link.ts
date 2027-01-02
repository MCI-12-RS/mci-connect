import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { registrationUrl } from "@/lib/registration/paths";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import type { RegistrationKind } from "@/lib/registrations/price-rule";

/** "Copiar link de inscrição" (T7, T12). Sem acesso à área de transferência, `failedUrl` vai para o diálogo. */
export function useCopyRegistrationLink(kind: RegistrationKind, id: string) {
  const { toast } = useToast();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const copy = async () => {
    const url = registrationUrl(kind, id, window.location.origin);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: ENROLLMENT_TEXTS.linkCopied });
    } catch {
      setFailedUrl(url);
    }
  };
  return { copy, failedUrl, dismiss: () => setFailedUrl(null) };
}
