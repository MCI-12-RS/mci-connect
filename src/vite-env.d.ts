/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** A chave pública do Cloudflare Turnstile (INS.03); sem ela, a inscrição sem login fica indisponível. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}
