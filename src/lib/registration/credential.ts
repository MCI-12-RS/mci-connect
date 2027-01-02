// A credencial da inscrição sem login (DT-EE-18): só em `sessionStorage`, uma por turma ou evento. CPF e
// nascimento nunca são guardados: ao recarregar, a situação volta pela credencial, com `status`.

import type { RegistrationKind } from "./types";

const TOKEN = /^[0-9a-f]{64}$/;

const PREFIX = "mci:registration:";
const keyOf = (kind: RegistrationKind, id: string) => `${PREFIX}${kind}:${id}`;

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readCredential(kind: RegistrationKind, id: string): string | null {
  try {
    const token = store()?.getItem(keyOf(kind, id)) ?? null;
    return token !== null && TOKEN.test(token) ? token : null;
  } catch {
    return null;
  }
}

/** Sem armazenamento (navegação privada), a credencial vale só enquanto a tela está aberta. */
export function saveCredential(kind: RegistrationKind, id: string, token: string): void {
  try {
    store()?.setItem(keyOf(kind, id), token);
  } catch {
    // A tela continua com a credencial em memória.
  }
}

export function clearCredential(kind: RegistrationKind, id: string): void {
  try {
    store()?.removeItem(keyOf(kind, id));
  } catch {
    // Nada guardado.
  }
}

/** Ao sair da conta: a próxima pessoa nesta aba não vê a inscrição consultada antes. */
export function clearAllCredentials(): void {
  try {
    const storage = store();
    for (const key of Object.keys(storage ?? {})) if (key.startsWith(PREFIX)) storage?.removeItem(key);
  } catch {
    // Nada guardado.
  }
}
