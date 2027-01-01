import { useCallback } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

/**
 * Os parâmetros da URL e a troca deles por uma função pura (`writeClassFilters`, `writeClassTab`…),
 * sem criar entrada no histórico e mantendo o estado da navegação (o "voltar" da lista).
 */
export function useUrlState() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const update = useCallback(
    (change: (current: URLSearchParams) => URLSearchParams) => setParams(change, { replace: true, state }),
    [setParams, state],
  );
  return { params, update };
}
