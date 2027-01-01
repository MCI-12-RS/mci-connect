import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { DELETION_TEXTS } from "@/lib/deletion/texts";
import type { SchoolRefusal, SchoolWriteResult } from "@/lib/schools/errors";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface ActionHandlers<Value> {
  onDone: (value: Value) => void;
  /** A recusa de uma regra; sem ela, a mensagem do servidor aparece no diálogo. */
  onRefused?: (refusal: SchoolRefusal) => void;
}

/**
 * O que um diálogo de Escolas ou Turmas faz com o resultado da gravação (ESC.02, Estados): feita,
 * segue; sem permissão ou registro que sumiu, avisa e fecha; recusa ou queda de conexão, mostra no
 * próprio diálogo, que continua aberto com o que foi digitado.
 */
export function useSchoolAction(onClose: () => void) {
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);

  const handle = <Value>(result: SchoolWriteResult<Value>, { onDone, onRefused }: ActionHandlers<Value>) => {
    switch (result.kind) {
      case "done":
        onDone(result.value);
        return;
      case "gate":
        onClose();
        return;
      case "forbidden":
        toast({ variant: "destructive", title: DELETION_TEXTS.permissionDenied });
        onClose();
        return;
      case "gone":
        toast({ title: result.message });
        onClose();
        return;
      case "refused":
        if (onRefused) onRefused(result.refusal);
        else setError(result.refusal.message);
        return;
      case "connection":
        setError(SCHOOLS_TEXTS.connectionFailed);
    }
  };

  return { error, setError, handle };
}
