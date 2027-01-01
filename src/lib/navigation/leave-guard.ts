// A saída de uma tela com alterações não salvas (ESC.02, T9): a tela registra quem pergunta antes de
// sair, e toda saída passa por `requestLeave`. Um registro por vez, fora do React, como o
// `session-check.ts`: o menu, as abas e o roteador não precisam conhecer a tela.

/** Recebe a saída pedida e a executa, ou não, depois de perguntar. */
export type LeaveBlocker = (proceed: () => void) => void;

let blocker: LeaveBlocker | null = null;

/** Registra quem pergunta; devolve como tirar. */
export function setLeaveBlocker(next: LeaveBlocker): () => void {
  blocker = next;
  return () => {
    if (blocker === next) blocker = null;
  };
}

export const hasLeaveBlocker = (): boolean => blocker !== null;

/** Executa a saída, ou entrega-a a quem pergunta antes. */
export function requestLeave(proceed: () => void): void {
  if (blocker) blocker(proceed);
  else proceed();
}

/** A posição que o roteador grava em cada entrada do histórico do navegador. */
export function historyIndex(state: unknown): number | null {
  return typeof state === "object" && state !== null && "idx" in state && typeof state.idx === "number" ? state.idx : null;
}
