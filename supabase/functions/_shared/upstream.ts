// Opções comuns do cliente do Supabase das funções do INS.02: sem guardar sessão
// e com tempo-limite em toda chamada ao banco, ao Auth e ao Storage.
//
// Módulo puro (sem Deno nem import remoto), testado pelas próprias funções.

/** Tempo-limite de cada chamada: um serviço travado vira erro, sem prender a função. */
export const UPSTREAM_TIMEOUT_MS = 10_000

export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })

/** Opções do `createClient`. Com `token`, a sessão de quem chama. */
export const clientOptions = (token?: string) => ({
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchWithTimeout, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) },
})
