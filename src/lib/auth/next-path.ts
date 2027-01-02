// Para onde o login volta (`/login?next=`, INS.03): só um caminho deste site. Sem React.

export const NEXT_PARAM = "next";

const MAX_LENGTH = 500;
/** O login e a troca de senha não são destinos: a pessoa ficaria presa neles. */
const NOT_A_DESTINATION = ["/login", "/change-password"];
const BASE = "https://interno.invalid";

/** Controles (o navegador os tira e "/\t/host" viraria "//host"), espaços e a barra invertida (lida como "/"). */
function hasUnsafeCharacter(value: string): boolean {
  return [...value].some((char) => char <= " " || char === "\\" || (char >= "\u007f" && char <= "\u009f"));
}

/**
 * O caminho interno de `next`, ou `null`. Recusa endereço completo, "//host", "\\host", esquemas
 * ("javascript:") e caracteres de controle, também quando vêm codificados no começo do caminho.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_LENGTH || !raw.startsWith("/") || hasUnsafeCharacter(raw)) return null;
  if (/^\/(?:\/|%2f|%5c|%0|%1)/i.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return null;
  }
  // Os "." e ".." já resolvidos não podem formar outro host.
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (NOT_A_DESTINATION.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`))) return null;
  return url.pathname + url.search + url.hash;
}

/** O destino depois do login, pela URL do login; sem um válido, o início. */
export function nextPathFrom(search: string): string {
  return safeNextPath(new URLSearchParams(search).get(NEXT_PARAM)) ?? "/";
}

/** O `?next=` a levar adiante, ou vazio. */
export function nextSearch(path: string): string {
  const next = safeNextPath(path);
  return next && next !== "/" ? `?${new URLSearchParams({ [NEXT_PARAM]: next })}` : "";
}

export const loginPathWithNext = (path: string): string => `/login${nextSearch(path)}`;

/** O destino dispensa a sessão (a página pública): "Continuar sem conta" volta para lá. */
export function opensWithoutSession(path: string): boolean {
  return path.startsWith("/register/");
}
