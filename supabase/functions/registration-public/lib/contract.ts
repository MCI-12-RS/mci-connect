// Contrato HTTP da função `registration-public` (INS.02; INS-24 a INS-27,
// P-TEC-1 e DT-EE-19 a DT-EE-23 do spec docs/specs/escolas-e-eventos.md, no
// repositório apps-mci).
//
// Módulo puro (sem Deno nem import remoto), testado pelo Vitest.
//
// POST, sempre com JSON, a chave pública em `apikey` e, em options, submit e
// status, a credencial devolvida pela identificação em `X-Registration-Token`.
// `kind` é class ou event; `id`, o da turma ou do evento.
//
//   { action: 'page', kind, id }
//     200 { result: 'ok', page }
//   { action: 'identify', kind, id, cpf, birth_date: 'AAAA-MM-DD', turnstile_token }
//     200 { result: 'ok', token, known, first_name, registration, blocked }
//   { action: 'options', what: 'couples' | 'cells', g12_id?, patterns?, limit?, offset? }
//     200 { result: 'ok', items }
//   { action: 'submit', kind, id, registration_id, person, consent_version, turnstile_token }
//     200 { result: 'ok', created, first_name, registration }
//   { action: 'status', kind, id }
//     200 { result: 'ok', first_name, registration, receipt }
//
// Recusas, todas com `message` pronta para a tela:
//   400 { result: 'invalid', field, message }      o campo a corrigir: cpf, birth_date ou patterns
//   400 { result: 'invalid_request' }              pedido fora do formato; 405 e 413 também
//   401 { result: 'session_expired' }              sem credencial válida para este alvo: identificar de novo
//   403 { result: 'challenge_failed' }             proteção contra robôs: pedir outro token e repetir
//   404 { result: 'not_found' }                    inexistente, excluído ou turma que nunca teve inscrições
//   422 { result: 'refused', code, field, fields } a regra do banco que impediu o envio
//   429 { result: 'locked', retry_after_minutes }  + Retry-After (segundos)
//   503 { result: 'try_again' }                    espera por trava, proteção fora do ar ou banco sem resposta
//   500 { result: 'server_error' }
// O token da proteção vale uma vez: qualquer repetição de identify ou submit
// pede outro. O submit é idempotente pelo `registration_id`.
import { type DbError, readAppRefusal } from '../../_shared/app-error.ts'
import { CORS_HEADERS, isRecord, jsonReply } from '../../_shared/http.ts'
import { isWellFormedText } from '../../_shared/text.ts'

/** O corpo leva o token da proteção (até 2 KB) e os dados da pessoa. */
export const MAX_REQUEST_BYTES = 16_384

export const TOKEN_HEADER = 'X-Registration-Token'

export const REGISTRATION_CORS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Headers': `${CORS_HEADERS['Access-Control-Allow-Headers']}, ${TOKEN_HEADER.toLowerCase()}`,
}

export type TargetKind = 'class' | 'event'

interface Target {
  kind: TargetKind
  id: string
}

/** A credencial é nula quando não veio ou não tem a forma dela: a resposta é a da vencida. */
interface WithToken {
  token: string | null
}

export type RegistrationRequest =
  | ({ action: 'page' } & Target)
  | ({ action: 'identify'; cpf: string; birthDate: string; challenge: unknown } & Target)
  | ({
      action: 'options'
      what: 'couples' | 'cells'
      g12Id: string | null
      patterns: string[]
      limit: number | null
      offset: number | null
    } & WithToken)
  | ({
      action: 'submit'
      registrationId: string
      person: Record<string, string | boolean | null> | null
      consentVersion: string | null
      challenge: unknown
    } & Target & WithToken)
  | ({ action: 'status' } & Target & WithToken)

export type ActionName = RegistrationRequest['action']

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN = /^[0-9a-f]{64}$/
const MAX_LIMIT = 101
const MAX_OFFSET = 100_000

const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
const isText = (value: unknown): value is string => typeof value === 'string' && isWellFormedText(value)
const isIntegerIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

function readTarget(body: Record<string, unknown>): Target | null {
  const { kind, id } = body
  return (kind === 'class' || kind === 'event') && isUuid(id) ? { kind, id: id.toLowerCase() } : null
}

/** Os dados da pessoa, só com textos, sim ou não e vazios. Quem confere os campos é o banco. */
function readPerson(value: unknown): Record<string, string | boolean | null> | null | undefined {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) return undefined
  const person: Record<string, string | boolean | null> = {}
  for (const [key, field] of Object.entries(value)) {
    if (!isText(key) || !(field === null || typeof field === 'boolean' || isText(field))) return undefined
    person[key] = field
  }
  return person
}

/** O pedido conferido, ou null fora do formato. Lê a credencial do cabeçalho. */
export function readRequest(body: unknown, headers: { get(name: string): string | null }): RegistrationRequest | null {
  if (!isRecord(body)) return null
  const header = headers.get(TOKEN_HEADER)?.trim() ?? ''
  const token = TOKEN.test(header) ? header : null

  if (body.action === 'options') {
    const { what, g12_id: g12Id = null, patterns = [], limit = null, offset = null } = body
    if (what !== 'couples' && what !== 'cells') return null
    if (g12Id !== null && !isUuid(g12Id)) return null
    if (!Array.isArray(patterns) || !patterns.every(isText)) return null
    if (limit !== null && !isIntegerIn(limit, 1, MAX_LIMIT)) return null
    if (offset !== null && !isIntegerIn(offset, 0, MAX_OFFSET)) return null
    return { action: 'options', token, what, g12Id, patterns, limit, offset }
  }

  const target = readTarget(body)
  if (!target) return null
  switch (body.action) {
    case 'page':
      return { action: 'page', ...target }
    case 'status':
      return { action: 'status', token, ...target }
    case 'identify': {
      const { cpf, birth_date: birthDate, turnstile_token: challenge } = body
      return isText(cpf) && isText(birthDate) ? { action: 'identify', cpf, birthDate, challenge, ...target } : null
    }
    case 'submit': {
      const { registration_id: registrationId, consent_version: consentVersion = null, turnstile_token: challenge } = body
      const person = readPerson(body.person)
      if (!isUuid(registrationId) || person === undefined) return null
      if (consentVersion !== null && !isText(consentVersion)) return null
      return { action: 'submit', token, registrationId, person, consentVersion, challenge, ...target }
    }
    default:
      return null
  }
}

/** A data no formato da tela (`AAAA-MM-DD`). Se existe e se é plausível, quem diz é o banco. */
export const isDateInput = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value)

/** Uma resposta e o que vai para o log (só o resultado e um código interno). */
export interface Outcome {
  status: number
  body: { result: string } & Record<string, unknown>
  headers?: Record<string, string>
  code?: string
}

const refusal = (status: number, result: string, message: string, code?: string): Outcome => ({
  status,
  body: { result, message },
  ...(code ? { code } : {}),
})

const TRY_AGAIN_MESSAGE = 'Não foi possível continuar agora. Tente de novo em instantes.'

export const invalidRequest = (status = 400): Outcome =>
  refusal(status, 'invalid_request', 'Não foi possível ler o pedido enviado. Recarregue a página e tente de novo.')
export const invalidBirthDate = (): Outcome => ({
  status: 400,
  body: { result: 'invalid', field: 'birth_date', message: 'Confira a data de nascimento.' },
})
export const sessionExpired = (): Outcome =>
  refusal(401, 'session_expired', 'Sua identificação expirou. Informe o CPF e a data de nascimento de novo.')
export const challengeFailed = (code: string): Outcome =>
  refusal(403, 'challenge_failed', 'Não foi possível confirmar que o acesso é de uma pessoa. Tente de novo.', code)
export const tryAgain = (code: string): Outcome => refusal(503, 'try_again', TRY_AGAIN_MESSAGE, code)
export const serverError = (code: string): Outcome => refusal(500, 'server_error', TRY_AGAIN_MESSAGE, code)

/** Espera por trava, *deadlock*, tempo esgotado, e a chamada que não chegou ou não voltou (sem código). */
const TRANSIENT_CODES: readonly string[] = ['55P03', '40P01', '57014', '40001', 'PGRST003', '']

/** O código do banco, para o log: só se tiver a forma de um código. */
const logCode = (code: string | undefined): string =>
  code && /^[A-Z0-9]{3,10}$/.test(code) ? `rpc_${code}` : code ? 'rpc_error' : 'rpc_network'

/** Erro de uma RPC → resposta. A mensagem do banco só sai numa recusa de regra. */
export function dbErrorOutcome(error: DbError): Outcome {
  const refused = readAppRefusal(error)
  // 22025: um padrão de busca terminado em barra invertida. Só a `options` recebe padrões.
  if (refused?.code === 'invalid_search' || error.code === '22025') {
    return { status: 400, body: { result: 'invalid', field: 'patterns', message: refused?.message ?? 'Busca inválida.' } }
  }
  return TRANSIENT_CODES.includes(error.code ?? '') ? tryAgain(logCode(error.code)) : serverError(logCode(error.code))
}

/** O `jsonb` de uma das RPCs → resposta. Fora do contrato: 500. */
export function rpcOutcome(data: unknown): Outcome {
  if (!isRecord(data)) return serverError('rpc_contract')
  const { result } = data
  switch (result) {
    case 'ok':
      return { status: 200, body: { ...data, result } }
    case 'invalid':
      return { status: 400, body: { ...data, result } }
    case 'refused':
      return { status: 422, body: { ...data, result } }
    case 'locked': {
      const minutes = data.retry_after_minutes
      if (typeof minutes !== 'number') return serverError('rpc_contract')
      return { status: 429, body: { ...data, result }, headers: { 'Retry-After': String(minutes * 60) } }
    }
    case 'not_found':
      return refusal(404, 'not_found', 'Página não encontrada.')
    case 'session_expired':
      return sessionExpired()
    default:
      return serverError('rpc_contract')
  }
}

export const toResponse = ({ status, body, headers }: Outcome): Response =>
  jsonReply(status, body, { ...REGISTRATION_CORS, ...headers })
