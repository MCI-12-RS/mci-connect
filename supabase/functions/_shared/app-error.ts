// Erros do banco e respostas de erro comuns da `create-user-admin` (E2.04) e da
// `consolidation-conclude` (CON.01). Módulo puro (sem Deno nem import remoto),
// testado pelo Vitest. As mensagens e os status de cada função ficam na dela.
import { isRecord } from './http.ts'

/** `HINT` dos erros de regra do banco (E2.01, "Formato dos erros"). */
export const APP_ERROR_HINT = 'app_error'

/** Erro do PostgREST (INSERT ou RPC), só com o que a tradução lê. */
export interface DbError {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

/** Campos da resposta além de `error` e `code` (`field`, `fields`, `matches`). */
export type ErrorExtra = Readonly<Record<string, unknown>>

/** Erro que vira a resposta HTTP: `{ error: message, code?, ...extra }`. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly extra: ErrorExtra = {},
  ) {
    super(message)
  }

  /** Corpo da resposta. `extra` é montado só pela própria função, nunca vem da entrada. */
  body(): Record<string, unknown> {
    return { error: this.message, ...(this.code ? { code: this.code } : {}), ...this.extra }
  }
}

/** Uma recusa de regra do banco, só com o que pode ir para a resposta. */
export interface AppRefusal {
  code: string
  message: string | null
  field?: string
  fields?: string[]
}

function parseDetail(details: unknown): Record<string, unknown> | null {
  if (typeof details !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(details)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

const messageOf = (error: DbError): string | null =>
  typeof error.message === 'string' && error.message.trim() !== '' ? error.message : null

/**
 * Lê uma recusa de regra (`22023` + `hint: "app_error"` + DETAIL em JSON com
 * `code`). Do DETAIL saem só `code`, `field` e `fields`: o resto (por exemplo o
 * `member_id` de um excluído) nunca vai para a resposta. `null` para qualquer
 * outro erro, ou se o DETAIL não tiver `code`.
 */
export function readAppRefusal(error: DbError): AppRefusal | null {
  if (error.code !== '22023' || error.hint !== APP_ERROR_HINT) return null
  const detail = parseDetail(error.details)
  if (!detail || typeof detail.code !== 'string' || detail.code === '') return null
  const { field, fields } = detail
  return {
    code: detail.code,
    message: messageOf(error),
    ...(typeof field === 'string' ? { field } : {}),
    ...(Array.isArray(fields) && fields.every((f): f is string => typeof f === 'string') ? { fields } : {}),
  }
}

/**
 * Códigos do portão (E2.03, DT-04 e AQ-3): 42501 com `HINT app_error` e o
 * código no DETAIL, de qualquer chamada com a sessão de quem chama.
 */
export const GATE_CODES: readonly string[] = ['session_ended', 'password_change_required']

/** Texto de reserva do 403 do portão, se o banco não mandar mensagem. */
export const GATE_MESSAGE = 'Não foi possível concluir com a sua sessão. Entre de novo.'

/**
 * Recusa do portão → 403 com o `code` (`session_ended`, `password_change_required`),
 * para a tela levar à troca de senha ou ao login. `null` para outro erro.
 */
export function gateErrorToHttp(error: DbError): HttpError | null {
  if (error.code !== '42501' || error.hint !== APP_ERROR_HINT) return null
  const code = parseDetail(error.details)?.code
  if (typeof code !== 'string' || !GATE_CODES.includes(code)) return null
  return new HttpError(403, messageOf(error) ?? GATE_MESSAGE, code)
}
