// Proteção contra robôs da página de inscrição: a conferência do Cloudflare
// Turnstile no servidor (INS.02; DT-EE-20 do spec docs/specs/escolas-e-eventos.md,
// no repositório apps-mci).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.
//
// O token da tela vale 5 minutos e uma vez. Além do `success`, conferem-se o
// `hostname` (a página em que o desafio foi resolvido) e a `action` (identificar
// ou enviar): um token de outro site ou de outro passo não serve.
//
// Hospedado: `TURNSTILE_SECRET_KEY` e `TURNSTILE_HOSTNAMES` (nomes separados por
// vírgula) são obrigatórios; sem um dos dois, a função não atende (falha fechada).
// O endereço da conferência é fixo. Só na stack local ele pode ser trocado por
// `TURNSTILE_VERIFY_URL` e, sem nada configurado, aponta para o provedor simulado
// (supabase/tests/edge/turnstile-stub.mjs).
import { isRecord } from '../../_shared/http.ts'

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const LOCAL_VERIFY_URL = 'http://host.docker.internal:57399/siteverify'
const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1']
const MAX_TOKEN_LENGTH = 2048
const TIMEOUT_MS = 5_000

export interface TurnstileConfig {
  secret: string
  hostnames: readonly string[]
  url: string
}

/** A configuração, ou null quando falta algo na função hospedada. */
export function resolveTurnstile(env: {
  secret: string | null | undefined
  hostnames: string | null | undefined
  verifyUrl: string | null | undefined
  hosted: boolean
}): TurnstileConfig | null {
  const hostnames = (env.hostnames ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean)
  const secret = env.secret?.trim()
  if (env.hosted) return secret && hostnames.length > 0 ? { secret, hostnames, url: SITEVERIFY_URL } : null
  return {
    secret: secret || 'local',
    hostnames: hostnames.length > 0 ? hostnames : LOCAL_HOSTNAMES,
    url: env.verifyUrl?.trim() || LOCAL_VERIFY_URL,
  }
}

/** `code` é só para o log. */
export type TurnstileResult =
  | { kind: 'ok' }
  | { kind: 'refused'; code: string }
  | { kind: 'unavailable'; code: string }
  | { kind: 'misconfigured'; code: string }

const errorCodes = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Lê a resposta do siteverify. */
export function readSiteverify(body: unknown, hostnames: readonly string[], action: string): TurnstileResult {
  if (!isRecord(body) || typeof body.success !== 'boolean') return { kind: 'unavailable', code: 'turnstile_contract' }
  if (!body.success) {
    const codes = errorCodes(body['error-codes'])
    if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) {
      return { kind: 'misconfigured', code: 'turnstile_secret' }
    }
    if (codes.includes('internal-error')) return { kind: 'unavailable', code: 'turnstile_internal' }
    return { kind: 'refused', code: codes.includes('timeout-or-duplicate') ? 'turnstile_used' : 'turnstile_refused' }
  }
  if (typeof body.hostname !== 'string' || !hostnames.includes(body.hostname.toLowerCase())) {
    return { kind: 'refused', code: 'turnstile_hostname' }
  }
  if (body.action !== action) return { kind: 'refused', code: 'turnstile_action' }
  return { kind: 'ok' }
}

/** Confere o token da tela. Não lança. */
export async function verifyTurnstile(
  config: TurnstileConfig,
  token: unknown,
  action: string,
  send: typeof fetch = fetch,
): Promise<TurnstileResult> {
  if (typeof token !== 'string' || token === '' || token.length > MAX_TOKEN_LENGTH) {
    return { kind: 'refused', code: 'turnstile_missing' }
  }
  try {
    const response = await send(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: config.secret, response: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    // A recusa também pode vir com 4xx e o corpo de sempre; 5xx é serviço fora do ar.
    if (response.status >= 500) return { kind: 'unavailable', code: `turnstile_${response.status}` }
    return readSiteverify(await response.json(), config.hostnames, action)
  } catch {
    return { kind: 'unavailable', code: 'turnstile_network' }
  }
}
