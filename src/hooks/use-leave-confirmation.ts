import { useEffect, useRef, useState } from "react";
import { setLeaveBlocker } from "@/lib/navigation/leave-guard";

/**
 * Pergunta antes de sair de uma tela com alterações (ESC.02, T9): a saída pedida espera a resposta.
 * Durante o envio, nada sai (P44).
 */
export function useLeaveConfirmation({ active, busy }: { active: boolean; busy: boolean }) {
  const [waiting, setWaiting] = useState<{ proceed: () => void } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const sending = useRef(busy);
  sending.current = busy;
  const release = useRef<() => void>(() => {});

  useEffect(() => {
    if (!active) return;
    const remove = setLeaveBlocker((proceed, requestedBy) => {
      if (sending.current) return;
      opener.current = requestedBy;
      setWaiting({ proceed });
    });
    release.current = remove;
    return remove;
  }, [active]);

  return {
    asking: waiting !== null,
    stay: () => setWaiting(null),
    /** O foco volta ao controle que pediu a saída ou, se ele sumiu ou não havia um, vai a `fallback`. */
    onCloseAutoFocus: (event: Event, fallback: HTMLElement | null) => {
      if (!opener.current) return;
      event.preventDefault();
      const gone = !opener.current.isConnected || opener.current === document.body;
      (gone ? fallback : opener.current)?.focus();
      opener.current = null;
    },
    /** Segue para onde a pessoa pediu; quem chama já descartou as alterações. */
    leave: () => {
      release.current();
      waiting?.proceed();
      setWaiting(null);
    },
  };
}
