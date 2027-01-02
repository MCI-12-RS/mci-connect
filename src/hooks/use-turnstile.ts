import { useCallback, useEffect, useRef, type RefObject } from "react";
import { loadTurnstile, turnstileSiteKey, type TurnstileAction } from "@/lib/registration/turnstile";

/** Sem resposta nem desafio à vista neste tempo, a tentativa falha. */
const CHALLENGE_TIMEOUT_MS = 30_000;

export interface Turnstile {
  /** Falso sem a chave do site: a inscrição sem login está indisponível. */
  available: boolean;
  /** Onde o desafio aparece, só quando pede uma ação da pessoa. */
  containerRef: RefObject<HTMLDivElement>;
  /** Um token novo a cada chamada (ele vale uma vez); `null` se o desafio falhar. */
  getToken: (action: TurnstileAction) => Promise<string | null>;
}

/** A proteção contra robôs antes de identificar e de enviar (PAD-EE-G, INS-25). */
export function useTurnstile(): Turnstile {
  const containerRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const siteKey = turnstileSiteKey();

  useEffect(() => () => cancelRef.current?.(), []);

  const getToken = useCallback(
    async (action: TurnstileAction): Promise<string | null> => {
      cancelRef.current?.();
      if (!siteKey) return null;
      const api = await loadTurnstile().catch(() => null);
      const container = containerRef.current;
      if (!api || !container) return null;
      return new Promise<string | null>((resolve) => {
        // O Turnstile guarda o widget no elemento: cada tentativa usa um novo.
        const holder = document.createElement("div");
        container.replaceChildren(holder);
        let settled = false;
        const finish = (token: string | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cancelRef.current = null;
          resolve(token);
          // Depois do retorno do Turnstile: remover durante o aviso dele o faz reclamar.
          setTimeout(() => {
            if (widgetId) api.remove(widgetId);
            holder.remove();
          });
        };
        const timer = setTimeout(() => finish(null), CHALLENGE_TIMEOUT_MS);
        cancelRef.current = () => finish(null);
        const widgetId = api.render(holder, {
          sitekey: siteKey,
          action,
          language: "pt-br",
          appearance: "interaction-only",
          size: "flexible",
          retry: "never",
          callback: finish,
          "error-callback": () => {
            finish(null);
            return true;
          },
          "timeout-callback": () => finish(null),
          // A pessoa vai responder ao desafio: o tempo passa a ser o do próprio Turnstile.
          "before-interactive-callback": () => clearTimeout(timer),
        });
        if (!widgetId) finish(null);
      });
    },
    [siteKey],
  );

  return { available: siteKey !== null, containerRef, getToken };
}
