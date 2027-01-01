// CON.01 (DT-EE-13): o corpo, as recusas do banco e o retorno da conferência.
import { describe, expect, it } from 'vitest'
import { APP_ERROR_HINT, type HttpError } from '../../_shared/app-error.ts'
import { dbErrorToHttp, FAILED_MESSAGE, readCheckResult, readConcludeRequest } from './contract.ts'

const MEMBER = '0b9d0a2e-5f0c-4b0e-9a55-1f3f1c1d0001'
const LEADER = '0b9d0a2e-5f0c-4b0e-9a55-1f3f1c1d0002'
const refusal = (detail: object, message = 'Mensagem do banco.') => ({ code: '22023', hint: APP_ERROR_HINT, details: JSON.stringify(detail), message })
const reply = (error: HttpError) => [error.status, error.body()]

describe('readConcludeRequest', () => {
  it('lê os dois ids, em minúsculas', () => {
    expect(readConcludeRequest({ memberId: MEMBER.toUpperCase(), leaderId: LEADER, outro: 1 })).toEqual({ memberId: MEMBER, leaderId: LEADER })
  })

  it.each([undefined, null, ''])('líder %s: nulo, e quem recusa é o banco', (leaderId) => {
    expect(readConcludeRequest({ memberId: MEMBER, leaderId })).toEqual({ memberId: MEMBER, leaderId: null })
  })

  it.each([null, [], 'x', {}, { memberId: 'x' }, { memberId: MEMBER, leaderId: 'x' }, { memberId: MEMBER, leaderId: 1 }])('%j é recusado', (body) => {
    expect(() => readConcludeRequest(body)).toThrowError(expect.objectContaining({ status: 400, code: 'invalid_request' }))
  })
})

describe('dbErrorToHttp', () => {
  it.each([
    ['leader_required', 400], ['leader_not_available', 400], ['default_role_not_covered', 403],
    ['consolidation_person_not_found', 404], ['consolidation_already_concluded', 409], ['account_not_ready', 409],
  ])('%s sai com %i e a mensagem do banco', (code, status) => {
    expect(reply(dbErrorToHttp(refusal({ code, field: 'leader_id', member_id: MEMBER })))).toEqual([status, { error: 'Mensagem do banco.', code, field: 'leader_id' }])
  })

  it('42501: falta de permissão, ou o código do portão', () => {
    expect(reply(dbErrorToHttp({ code: '42501' }))).toEqual([403, { error: 'Você não tem permissão para esta ação.', code: 'forbidden' }])
    expect(dbErrorToHttp({ code: '42501', hint: APP_ERROR_HINT, details: '{"code":"session_ended"}' }).code).toBe('session_ended')
  })

  it('outro erro: 500 sem o texto do banco', () => {
    expect(reply(dbErrorToHttp({ code: '23505', message: 'duplicate key (email)=(a@b.c)' }))).toEqual([500, { error: FAILED_MESSAGE, code: 'server_error' }])
  })
})

describe('readCheckResult', () => {
  it('aceita só o contrato', () => {
    expect(readCheckResult({ status: 'ready', name: 'Ana Lima', x: 1 })).toEqual({ status: 'ready', name: 'Ana Lima' })
    for (const value of [null, {}, { status: 'x', name: 'Ana' }, { status: 'ready' }]) expect(readCheckResult(value)).toBeNull()
  })
})
