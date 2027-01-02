import { useEffect, useRef, useState } from "react";
import { DELETION_TEXTS } from "@/lib/deletion/texts";
import { refusalField, type SchoolRefusal, type SchoolWriteResult } from "@/lib/schools/errors";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface FormResultOptions<Field extends string> {
  /** Os campos do formulário e como mostrar a recusa num deles; sem campos, toda recusa vai para o topo. */
  form?: {
    fields: readonly Field[];
    showServerError: (field: Field, message: string) => void;
    /** O campo de uma recusa que não traz o nome dele (a linha de um valor, T6). */
    fieldOf?: (refusal: SchoolRefusal) => Field | null;
  };
  onClose: () => void;
  busy: boolean;
}

/**
 * O que um formulário de Escolas, Turmas ou Eventos faz com a falha da gravação (ESC.02, Estados): a recusa vai
 * para o campo dela ou, sem campo, para o topo; a queda de conexão, para o rodapé, com o foco na ação
 * primária. O que foi digitado fica.
 */
export function useSchoolFormResult<Field extends string = string>({ form, onClose, busy }: FormResultOptions<Field>) {
  const [topMessage, setTopMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (failure && !busy) primaryRef.current?.focus();
  }, [failure, busy]);

  const reset = () => {
    setTopMessage(null);
    setFailure(null);
  };

  const showRefusal = (refusal: SchoolRefusal) => {
    const field = form ? (form.fieldOf?.(refusal) ?? refusalField(refusal, form.fields)) : null;
    if (form && field) form.showServerError(field, refusal.message);
    else setTopMessage(refusal.message);
  };

  /** Segue com o valor gravado ou mostra a falha. */
  const settle = <Value>(result: SchoolWriteResult<Value>, onDone: (value: Value) => void) => {
    switch (result.kind) {
      case "done":
        onDone(result.value);
        return;
      case "gate":
        onClose();
        return;
      case "refused":
        showRefusal(result.refusal);
        return;
      case "gone":
        setTopMessage(result.message);
        return;
      case "forbidden":
        setTopMessage(DELETION_TEXTS.permissionDenied);
        return;
      case "connection":
        setFailure(SCHOOLS_TEXTS.connectionFailed);
    }
  };

  return { topMessage, failure, primaryRef, reset, settle };
}
