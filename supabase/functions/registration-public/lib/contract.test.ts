// Vitest (o Deno não é usado nesta máquina). INS.02: INS-24 a INS-27, P-TEC-1, DT-EE-19 a DT-EE-23.
import { describe, expect, it } from 'vitest'
import { dbErrorOutcome, isDateInput, readRequest, REGISTRATION_CORS, rpcOutcome, TOKEN_HEADER, toResponse } from './contract.ts'

const ID = '15010000-0000-4000-8000-00000000000a'
const TOKEN = 'ab'.repeat(32)
const read = (body: unknown, token?: string) => readRequest(body, new Headers(token ? { [TOKEN_HEADER]: token } : {}))

describe('readRequest', () => {
  const target = { kind: 'event', id: ID }

  it('lê cada ação', () => {
    expect(read({ action: 'page', ...target, id: ID.toUpperCase() })).toEqual({ action: 'page', kind: 'event', id: ID })
    expect(read({ action: 'identify', ...target, cpf: '1', birth_date: '2', turnstile_token: 't' }))
      .toEqual({ action: 'identify', ...target, cpf: '1', birthDate: '2', challenge: 't' })
    expect(read({ action: 'options', what: 'couples' }, TOKEN))
      .toEqual({ action: 'options', token: TOKEN, what: 'couples', g12Id: null, patterns: [], limit: null, offset: null })
    expect(read({ action: 'submit', ...target, registration_id: ID, person: { name: 'Ana', declared_guest: true, email: null }, consent_version: 'v1' }, TOKEN))
      .toEqual({ action: 'submit', token: TOKEN, ...target, registrationId: ID, person: { name: 'Ana', declared_guest: true, email: null }, consentVersion: 'v1', challenge: undefined })
    expect(read({ action: 'status', kind: 'class', id: ID }, TOKEN)).toEqual({ action: 'status', token: TOKEN, kind: 'class', id: ID })
  })

  it.each([
    ['nada', null],
    ['lista', []],
    ['ação desconhecida', { action: 'quote', ...target }],
    ['sem ação', target],
    ['sem tipo', { action: 'page', id: ID }],
    ['tipo nulo', { action: 'page', kind: null, id: ID }],
    ['tipo desconhecido', { action: 'page', kind: 'school', id: ID }],
    ['id que não é uuid', { action: 'page', kind: 'event', id: "1' or 1=1" }],
    ['CPF que não é texto', { action: 'identify', ...target, cpf: 1, birth_date: '2000-01-01' }],
    ['CPF com U+0000', { action: 'identify', ...target, cpf: '1\u0000', birth_date: '2000-01-01' }],
    ['sem data', { action: 'identify', ...target, cpf: '1' }],
    ['opção desconhecida', { action: 'options', what: 'members' }],
    ['G12 que não é uuid', { action: 'options', what: 'cells', g12_id: 'x' }],
    ['busca que não é lista', { action: 'options', what: 'cells', patterns: '%a%' }],
    ['página grande demais', { action: 'options', what: 'cells', limit: 1000 }],
    ['página fracionada', { action: 'options', what: 'cells', offset: 1.5 }],
    ['envio sem id', { action: 'submit', ...target, person: null }],
    ['pessoa em lista', { action: 'submit', ...target, registration_id: ID, person: [] }],
    ['pessoa com objeto dentro', { action: 'submit', ...target, registration_id: ID, person: { name: {} } }],
    ['pessoa com meio caractere', { action: 'submit', ...target, registration_id: ID, person: { name: '\ud83d' } }],
    ['aceite que não é texto', { action: 'submit', ...target, registration_id: ID, consent_version: true }],
  ])('recusa: %s', (_, body) => {
    expect(read(body, TOKEN)).toBeNull()
  })

  it.each([undefined, '', 'x', TOKEN.slice(1), TOKEN.toUpperCase(), `${TOKEN}0`])('credencial sem a forma dela (%j) é como a vencida', (token) => {
    expect(read({ action: 'status', ...target }, token)).toMatchObject({ token: null })
  })
})

it('isDateInput', () => {
  expect(['2000-01-31', '2000-02-30'].every(isDateInput)).toBe(true)
  expect(['', '31/01/2000', '2000-1-1', '2000-01-01T00:00', ' 2000-01-01'].some(isDateInput)).toBe(false)
})

describe('rpcOutcome', () => {
  it('o resultado segue inteiro, com o status de cada um', () => {
    const body = { result: 'ok', token: 't', known: false, first_name: null, registration: null, blocked: null }
    expect(rpcOutcome(body)).toEqual({ status: 200, body })
    expect(rpcOutcome({ result: 'invalid', field: 'cpf', message: 'm' }).status).toBe(400)
    expect(rpcOutcome({ result: 'refused', code: 'sold_out', message: 'm' }).status).toBe(422)
    expect(rpcOutcome({ result: 'not_found' })).toMatchObject({ status: 404, body: { message: 'Página não encontrada.' } })
    expect(rpcOutcome({ result: 'session_expired' }).status).toBe(401)
    expect(rpcOutcome({ result: 'locked', retry_after_minutes: 15, message: 'm' }))
      .toMatchObject({ status: 429, headers: { 'Retry-After': '900' } })
  })
  it.each([null, 'ok', [], {}, { result: 'outro' }, { result: 'locked' }])('fora do contrato (%j): 500', (data) => {
    expect(rpcOutcome(data)).toMatchObject({ status: 500, body: { result: 'server_error' }, code: 'rpc_contract' })
  })
})

describe('dbErrorOutcome', () => {
  it.each(['55P03', '40P01', '57014', '40001'])('%s: tente de novo', (code) => {
    expect(dbErrorOutcome({ code, message: 'x' })).toMatchObject({ status: 503, body: { result: 'try_again' }, code: `rpc_${code}` })
  })
  it('sem resposta do banco: tente de novo', () => {
    expect(dbErrorOutcome({ code: '', message: 'TimeoutError' })).toMatchObject({ status: 503, code: 'rpc_network' })
  })
  it('busca inválida: 400', () => {
    expect(dbErrorOutcome({ code: '22023', hint: 'app_error', details: '{"code":"invalid_search","field":"patterns"}', message: 'Busca inválida.' }))
      .toEqual({ status: 400, body: { result: 'invalid', field: 'patterns', message: 'Busca inválida.' } })
    expect(dbErrorOutcome({ code: '22025', message: 'LIKE pattern must not end with escape character' }))
      .toEqual({ status: 400, body: { result: 'invalid', field: 'patterns', message: 'Busca inválida.' } })
  })
  it('a mensagem do banco não sai nem na resposta nem no log', () => {
    const outcome = dbErrorOutcome({ code: '23505', message: 'Key (cpf)=(52998224725) already exists', details: '52998224725' })
    expect(outcome).toMatchObject({ status: 500, code: 'rpc_23505' })
    expect(JSON.stringify(outcome)).not.toContain('52998224725')
    expect(dbErrorOutcome({ code: 'cpf 52998224725', message: '' }).code).toBe('rpc_error')
  })
})

it('a resposta aceita o cabeçalho da credencial e não fica guardada', () => {
  const response = toResponse(rpcOutcome({ result: 'not_found' }))
  expect(response.headers.get('Access-Control-Allow-Headers')).toContain('x-registration-token')
  expect(response.headers.get('Access-Control-Allow-Headers')).toContain('apikey')
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(Object.keys(REGISTRATION_CORS)).toHaveLength(1)
})
