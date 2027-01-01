// Contrato HTTP da função `consolidation-conclude` (CON.01; GER-07 e DT-EE-13 do
// spec docs/specs/escolas-e-eventos.md, no repositório apps-mci).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.
//
// Corpo: { memberId, leaderId }
// Respostas (sempre com `Cache-Control: no-store`):
//   200 { member: { id }, replayed }        concluída agora, ou antes com o mesmo líder (replayed)
//   400 { error, code, field }              leader_required, leader_not_available
//   400 { error, code: 'invalid_request' }  corpo fora do formato
//   401 { error, code: 'unauthenticated' }
//   403 { error, code }                     forbidden, default_role_not_covered e os códigos do portão
//   404 { error, code }                     consolidation_person_not_found
//   409 { error, code }                     consolidation_already_concluded, account_not_ready
//   500 { error, code: 'server_error' }
//   405, 413 { error, code: 'invalid_request' }
import { type DbError, gateErrorToHttp, HttpError, readAppRefusal } from '../../_shared/app-error.ts'
import { isRecord } from '../../_shared/http.ts'

export const FAILED_MESSAGE = 'Não foi possível concluir a consolidação. Tente de novo.'

export const unauthenticated = (): HttpError => new HttpError(401, 'Não autenticado.', 'unauthenticated')
export const serverError = (): HttpError => new HttpError(500, FAILED_MESSAGE, 'server_error')
export const invalidRequest = (status = 400): HttpError =>
  new HttpError(status, 'Não foi possível ler o pedido enviado. Recarregue a página e tente de novo.', 'invalid_request')

export interface ConcludeRequest {
  memberId: string
  /** Nulo quando o líder não foi escolhido: quem recusa é o banco (`leader_required`). */
  leaderId: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** O pedido conferido. Lança `invalid_request` fora do formato. */
export function readConcludeRequest(body: unknown): ConcludeRequest {
  if (!isRecord(body) || !isUuid(body.memberId)) throw invalidRequest()
  const leaderId = body.leaderId === '' || body.leaderId === undefined ? null : body.leaderId
  if (leaderId !== null && !isUuid(leaderId)) throw invalidRequest()
  return { memberId: body.memberId.toLowerCase(), leaderId: leaderId === null ? null : leaderId.toLowerCase() }
}

// As recusas que não são 400.
const REFUSAL_STATUS: ReadonlyMap<string, number> = new Map([
  ['consolidation_person_not_found', 404],
  ['consolidation_already_concluded', 409],
  ['account_not_ready', 409],
  ['default_role_not_covered', 403],
])

/** Erro de uma RPC → resposta. Erro inesperado: 500 genérico (quem chama registra só o código). */
export function dbErrorToHttp(error: DbError): HttpError {
  const refusal = readAppRefusal(error)
  if (refusal) {
    return new HttpError(REFUSAL_STATUS.get(refusal.code) ?? 400, refusal.message ?? FAILED_MESSAGE, refusal.code,
      refusal.field ? { field: refusal.field } : {})
  }
  const gate = gateErrorToHttp(error)
  if (gate) return gate
  if (error.code === '42501') return new HttpError(403, 'Você não tem permissão para esta ação.', 'forbidden')
  return serverError()
}

export interface CheckResult {
  status: 'ready' | 'concluded'
  name: string
}

/** O `jsonb` da `consolidation_conclude_check`, ou null fora do contrato. */
export function readCheckResult(value: unknown): CheckResult | null {
  if (!isRecord(value) || typeof value.name !== 'string') return null
  if (value.status !== 'ready' && value.status !== 'concluded') return null
  return { status: value.status, name: value.name }
}
