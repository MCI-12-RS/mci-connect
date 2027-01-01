// A saída de uma tela com alterações não salvas (ESC.02, T9): a tela registra quem pergunta antes de
// sair, e toda saída passa por `requestLeave`. Um registro por vez, fora do React, como o
// `session-check.ts`: o menu, as abas e o roteador não precisam conhecer a tela.

/** Recebe a saída pedida e a executa, ou não, depois de perguntar. `opener` é o controle que a pediu. */
export type LeaveBlocker = (proceed: () => void, opener: HTMLElement | null) => void;

let blocker: LeaveBlocker | null = null;

/** Registra quem pergunta; devolve como tirar. */
export function setLeaveBlocker(next: LeaveBlocker): () => void {
  blocker = next;
  return () => {
    if (blocker === next) blocker = null;
  };
}

export const hasLeaveBlocker = (): boolean => blocker !== null;

/**
 * Executa a saída, ou entrega-a a quem pergunta antes. O controle que a pediu é o que tem o foco, a não
 * ser que ele suma ao pedir (a aula escolhida numa gaveta): nesse caso, quem chama diz qual é.
 */
export function requestLeave(proceed: () => void, opener?: HTMLElement | null): void {
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (blocker) blocker(proceed, opener ?? focused);
  else proceed();
}

/** A posição que o roteador grava em cada entrada do histórico do navegador. */
export function historyIndex(state: unknown): number | null {
  return typeof state === "object" && state !== null && "idx" in state && typeof state.idx === "number" ? state.idx : null;
}
