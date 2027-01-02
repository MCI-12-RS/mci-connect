// Vitest (o Deno não é usado nesta máquina). INS.02: DT-EE-20.
import { describe, expect, it, vi } from 'vitest'
import { readSiteverify, resolveTurnstile, verifyTurnstile } from './turnstile.ts'

const SECRET = 'segredo-de-teste'

// O jsdom não tem AbortSignal.timeout.
AbortSignal.timeout ??= () => new AbortController().signal

describe('resolveTurnstile', () => {
  const hosted = { secret: SECRET, hostnames: 'app.exemplo.com, Previa.exemplo.com ', verifyUrl: null, hosted: true }

  it('hospedado: endereço fixo, mesmo com TURNSTILE_VERIFY_URL', () => {
    expect(resolveTurnstile({ ...hosted, verifyUrl: 'http://host.docker.internal:57399/siteverify' })).toEqual({
      secret: SECRET,
      hostnames: ['app.exemplo.com', 'previa.exemplo.com'],
      url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    })
  })
  it.each([
    ['sem segredo', { secret: undefined }],
    ['segredo vazio', { secret: ' ' }],
    ['sem nomes', { hostnames: undefined }],
    ['nomes vazios', { hostnames: ' , ' }],
  ])('hospedado, %s: não atende', (_, missing) => {
    expect(resolveTurnstile({ ...hosted, ...missing })).toBeNull()
  })
  it('local: o provedor simulado, sem configurar nada', () => {
    const env = { secret: undefined, hostnames: undefined, verifyUrl: undefined, hosted: false }
    expect(resolveTurnstile(env)).toEqual({
      secret: 'local', hostnames: ['localhost', '127.0.0.1'], url: 'http://host.docker.internal:57399/siteverify',
    })
    expect(resolveTurnstile({ ...env, verifyUrl: 'http://outro:1/x' })?.url).toBe('http://outro:1/x')
  })
})

describe('readSiteverify', () => {
  const ok = { success: true, hostname: 'app.exemplo.com', action: 'identify' }
  const check = (body: unknown) => readSiteverify(body, ['app.exemplo.com'], 'identify')

  it('confere também a página e a ação', () => {
    expect(check(ok)).toEqual({ kind: 'ok' })
    expect(check({ ...ok, hostname: 'APP.exemplo.com' })).toEqual({ kind: 'ok' })
    expect(check({ ...ok, hostname: 'outro.com' })).toEqual({ kind: 'refused', code: 'turnstile_hostname' })
    expect(check({ success: true, action: 'identify' })).toEqual({ kind: 'refused', code: 'turnstile_hostname' })
    expect(check({ ...ok, action: 'submit' })).toEqual({ kind: 'refused', code: 'turnstile_action' })
    expect(check({ success: true, hostname: 'app.exemplo.com' })).toEqual({ kind: 'refused', code: 'turnstile_action' })
  })
  it.each([
    [['invalid-input-response'], 'refused', 'turnstile_refused'],
    [['timeout-or-duplicate'], 'refused', 'turnstile_used'],
    [undefined, 'refused', 'turnstile_refused'],
    [['internal-error'], 'unavailable', 'turnstile_internal'],
    [['invalid-input-secret'], 'misconfigured', 'turnstile_secret'],
    [['missing-input-secret'], 'misconfigured', 'turnstile_secret'],
  ])('recusado com %j: %s', (codes, kind, code) => {
    expect(check({ success: false, 'error-codes': codes })).toEqual({ kind, code })
  })
  it.each([null, [], 'ok', {}, { success: 'true' }])('fora do contrato (%j) não libera', (body) => {
    expect(check(body)).toEqual({ kind: 'unavailable', code: 'turnstile_contract' })
  })
})

describe('verifyTurnstile', () => {
  const config = { secret: SECRET, hostnames: ['app.exemplo.com'], url: 'https://x.test/siteverify' }
  const answer = (status: number, body: string) => vi.fn(async () => new Response(body, { status }))
  const OK = JSON.stringify({ success: true, hostname: 'app.exemplo.com', action: 'submit' })

  it('manda só o segredo e o token', async () => {
    const send = answer(200, OK)
    expect(await verifyTurnstile(config, 'token', 'submit', send)).toEqual({ kind: 'ok' })
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(config.url)
    expect(JSON.parse(String(init.body))).toEqual({ secret: SECRET, response: 'token' })
  })
  it.each([undefined, null, '', 7, 'x'.repeat(2049)])('token ausente ou impossível nem chama o serviço', async (token) => {
    const send = answer(200, OK)
    expect(await verifyTurnstile(config, token, 'submit', send)).toEqual({ kind: 'refused', code: 'turnstile_missing' })
    expect(send).not.toHaveBeenCalled()
  })
  it('a recusa com 400 é recusa', async () => {
    const send = answer(400, JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }))
    expect((await verifyTurnstile(config, 'token', 'submit', send)).kind).toBe('refused')
  })
  it('fora do ar nunca libera', async () => {
    expect(await verifyTurnstile(config, 'token', 'submit', answer(503, OK))).toEqual({ kind: 'unavailable', code: 'turnstile_503' })
    expect((await verifyTurnstile(config, 'token', 'submit', answer(200, '<html>'))).kind).toBe('unavailable')
    const down = vi.fn(async () => { throw new TypeError('sem rede') })
    expect(await verifyTurnstile(config, 'token', 'submit', down)).toEqual({ kind: 'unavailable', code: 'turnstile_network' })
  })
})
