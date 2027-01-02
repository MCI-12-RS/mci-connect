import { useEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { clearReturnPosition, readReturnPosition, sessionStore, writeReturnPosition } from "@/lib/navigation/return-position";

/**
 * As listas com volta ao registro aberto e o atributo do link de cada registro (P81), que a volta
 * procura. A chave é a tela no `return-position.ts` (o mesmo armazenamento da volta do Dashboard, E2.14).
 */
const LINK_ATTRIBUTES = {
  cells: "data-cell-link",
  schools: "data-school-link",
  classes: "data-class-link",
  church_events: "data-church-event-link",
} as const;

export type ReturnList = keyof typeof LINK_ATTRIBUTES;

/** O estado da navegação de quem volta do detalhe sem o histórico (aberto por link, ou depois de excluir). */
export interface ListReturnState {
  fromDetail: true;
}

export const FROM_DETAIL_STATE: ListReturnState = { fromDetail: true };

/** Grava o id do registro aberto no detalhe: a lista volta a ele (E2.10, UXD-10, AQ-8; ESC.02). */
export function rememberOpened(list: ReturnList, id: string): void {
  writeReturnPosition(sessionStore(), list, { key: id, y: typeof window === "undefined" ? 0 : window.scrollY });
}

function fromDetail(state: unknown): boolean {
  return typeof state === "object" && state !== null && "fromDetail" in state && state.fromDetail === true;
}

/**
 * Na volta do detalhe para a lista (o "Voltar para Células" e o voltar do
 * navegador, pelo histórico; ou depois de excluir o registro), rola até o link
 * do registro aberto e põe o foco nele, quando os dados da lista chegam (AQ-8).
 * A rolagem é instantânea com `prefers-reduced-motion`. Se o registro não está
 * na página (ou foi excluído), o foco vai para o `h1` da lista. Numa entrada
 * pelo menu, a chave é apagada sem mexer no foco.
 *
 * @param ready os dados da página atual chegaram (não é a primeira carga nem a página de antes).
 * @param headingRef o `h1` da lista, com `tabIndex={-1}`.
 */
export function useListReturnFocus(list: ReturnList, ready: boolean, headingRef: RefObject<HTMLElement>): void {
  const navigationType = useNavigationType();
  const location = useLocation();
  const reduced = usePrefersReducedMotion();
  // Lido uma vez, na montagem da lista: só a volta do detalhe vale.
  const pending = useRef<string | null | undefined>(undefined);
  if (pending.current === undefined) {
    const stored = readReturnPosition(sessionStore(), list)?.key ?? null;
    const returning = navigationType === "POP" || fromDetail(location.state);
    pending.current = returning ? stored : null;
    if (stored !== null && !returning) clearReturnPosition(sessionStore(), list);
  }

  useEffect(() => {
    const openedId = pending.current;
    if (!ready || !openedId) return;
    pending.current = null;
    clearReturnPosition(sessionStore(), list);
    const link = Array.from(document.querySelectorAll<HTMLElement>(`[${LINK_ATTRIBUTES[list]}]`)).find(
      (element) => element.getAttribute(LINK_ATTRIBUTES[list]) === openedId,
    );
    if (link) {
      // `scrollIntoView` falta no jsdom dos testes de componente.
      link.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
      link.focus({ preventScroll: true });
    } else {
      headingRef.current?.focus();
    }
  }, [list, ready, reduced, headingRef]);
}
