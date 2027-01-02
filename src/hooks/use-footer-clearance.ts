import { useCallback, useEffect, useRef } from "react";

/** A folga entre o campo em foco e o rodapé: cabe o contorno do foco e a borda em volta do campo. */
const CLEARANCE_PX = 16;

/** O fim do campo na tela, com as mensagens ligadas a ele: o erro também precisa aparecer. */
function bottomWithMessages(field: Element): number {
  const messages = (field.getAttribute("aria-describedby") ?? "").split(" ").map((id) => (id ? document.getElementById(id) : null));
  return Math.max(...[field, ...messages].map((element) => element?.getBoundingClientRect().bottom ?? 0));
}

/**
 * Mantém o campo em foco acima de um rodapé fixo (WCAG 2.4.11). O navegador não rola um campo que já está
 * na janela, mesmo coberto, e o rodapé cresce com o resumo dos erros: por isso a conta é pela altura real,
 * ao receber o foco e quando o corpo ou o rodapé mudam de tamanho.
 */
export function useFooterClearance() {
  const bodyRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  const pressing = useRef(false);

  const reveal = useCallback(() => {
    if (pressing.current) return;
    const field = document.activeElement;
    const footer = footerRef.current;
    if (!field || !footer || !bodyRef.current?.contains(field)) return;
    const { top, bottom } = field.getBoundingClientRect();
    // Quem rolou a página para longe do campo não é puxado de volta.
    if (bottom < 0 || top > window.innerHeight) return;
    const hidden = bottomWithMessages(field) + CLEARANCE_PX - footer.getBoundingClientRect().top;
    // O começo do campo nunca sai pelo topo.
    const distance = Math.min(hidden, top - CLEARANCE_PX);
    if (distance > 0) window.scrollBy(0, distance);
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(reveal);
    for (const element of [bodyRef.current, footerRef.current]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [reveal]);

  /** Depois da rolagem do próprio navegador e do que o foco fez aparecer. */
  const onFocus = useCallback(() => {
    requestAnimationFrame(reveal);
  }, [reveal]);

  /** Rolar entre o apertar e o soltar faria o clique cair em outro lugar: espera soltar. */
  const onPointerDown = useCallback(() => {
    pressing.current = true;
    const release = (event: PointerEvent) => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      pressing.current = false;
      // O toque cancelado é a pessoa rolando a página: não a puxa de volta.
      if (event.type === "pointerup") requestAnimationFrame(reveal);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }, [reveal]);

  return { bodyRef, footerRef, onFocus, onPointerDown };
}
