import { useEffect, useRef } from "react";

/**
 * O foco no `h1` ao abrir uma página de registro e quando ela troca de estado (carregando, não
 * encontrada, erro) com o foco perdido; nunca tira o foco de onde a pessoa o pôs.
 */
export function useHeadingFocus(view: string) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedOnce = useRef(false);
  useEffect(() => {
    const active = document.activeElement;
    if (focusedOnce.current && active !== null && active !== document.body) return;
    focusedOnce.current = true;
    headingRef.current?.focus({ preventScroll: true });
  }, [view]);
  return headingRef;
}
