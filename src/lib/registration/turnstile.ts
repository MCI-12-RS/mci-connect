// O script do Cloudflare Turnstile, carregado só quando a inscrição sem login precisa dele (D-EE-32).

/** O que a inscrição usa da API do Turnstile. */
export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileOptions) => string | undefined;
  remove: (widgetId: string) => void;
}

export interface TurnstileOptions {
  sitekey: string;
  /** Conferida no servidor: `identify` ou `submit`. */
  action: TurnstileAction;
  language: string;
  appearance: "interaction-only";
  size: "flexible";
  retry: "never";
  callback: (token: string) => void;
  "error-callback": () => boolean;
  "timeout-callback": () => void;
  "before-interactive-callback": () => void;
}

export type TurnstileAction = "identify" | "submit";

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SCRIPT_TIMEOUT_MS = 15_000;

/** A chave pública do site; sem ela, a inscrição sem login fica indisponível. */
export function turnstileSiteKey(): string | null {
  return import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || null;
}

let loading: Promise<TurnstileApi> | null = null;

/** Carrega o script uma vez; se falhar, a próxima tentativa carrega de novo. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error("turnstile_unavailable"));
    };
    const timer = setTimeout(fail, SCRIPT_TIMEOUT_MS);
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      if (!window.turnstile) return fail();
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    document.head.appendChild(script);
  });
  return loading;
}
