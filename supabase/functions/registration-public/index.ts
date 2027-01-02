// Página pública de inscrição em turma ou evento, a única porta sem login
// (INS.02; INS-24 a INS-27, P-TEC-1 e DT-EE-19 a DT-EE-23 do spec
// docs/specs/escolas-e-eventos.md, no repositório apps-mci). O contrato, com os
// corpos e os códigos, está em lib/contract.ts.
//
// Fluxo:
// 1. Corpo JSON conferido (lib/contract.ts): ação, tipo, id e forma dos campos.
// 2. identify e submit: a origem, só pelo `CF-Connecting-IP` (_shared/client-ip.ts;
//    hospedado sem ele, 500), e a proteção contra robôs (lib/turnstile.ts).
// 3. A RPC `registration_public_*`, só da service_role. Os limites, a credencial
//    e todas as regras são do banco; a função traduz o resultado em HTTP.
// 4. identify e submit esperam o piso de 700 ms em qualquer resposta: o tempo não
//    diz se existe cadastro.
//
// P-TEC-1: CPF sem cadastro e dados que não conferem recebem da RPC o mesmo
// resultado, que aqui segue inteiro. A diferença só aparece na recusa do envio.
//
// Logs: só a ação, o resultado, o tempo e um código interno. Nunca o corpo, o
// CPF, a data, a credencial, o token da proteção, a origem nem a mensagem de erro
// do banco.
//
// `verify_jwt = false` no config.toml: a página abre sem login, só com a chave
// pública, que não é um JWT.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { clientIpFrom } from '../_shared/client-ip.ts'
import { isHostedSupabaseUrl, resolveServiceKey } from '../_shared/env.ts'
import { waitForFloor } from '../_shared/floor.ts'
import { preflight, readJsonBody } from '../_shared/http.ts'
import { clientOptions } from '../_shared/upstream.ts'
import {
  challengeFailed,
  dbErrorOutcome,
  invalidBirthDate,
  invalidRequest,
  isDateInput,
  MAX_REQUEST_BYTES,
  type Outcome,
  readRequest,
  REGISTRATION_CORS,
  type RegistrationRequest,
  rpcOutcome,
  serverError,
  sessionExpired,
  toResponse,
  tryAgain,
} from './lib/contract.ts'
import { resolveTurnstile, verifyTurnstile } from './lib/turnstile.ts'

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Outcome>
type Guarded = Extract<RegistrationRequest, { challenge: unknown }>

/** As ações protegidas: a origem e o robô antes do banco. */
async function guarded(request: Guarded, headers: Headers, hosted: boolean, rpc: Rpc): Promise<Outcome> {
  const origin = clientIpFrom(headers, { hosted })
  if (!origin) return serverError('origin')
  const turnstile = resolveTurnstile({
    secret: Deno.env.get('TURNSTILE_SECRET_KEY'),
    hostnames: Deno.env.get('TURNSTILE_HOSTNAMES'),
    verifyUrl: Deno.env.get('TURNSTILE_VERIFY_URL'),
    hosted,
  })
  if (!turnstile) return serverError('turnstile_config')

  // O que dispensa o banco responde antes de gastar o token da proteção.
  if (request.action === 'identify' && !isDateInput(request.birthDate)) return invalidBirthDate()
  if (request.action === 'submit' && !request.token) return sessionExpired()

  const challenge = await verifyTurnstile(turnstile, request.challenge, request.action)
  if (challenge.kind === 'refused') return challengeFailed(challenge.code)
  if (challenge.kind === 'unavailable') return tryAgain(challenge.code)
  if (challenge.kind === 'misconfigured') return serverError(challenge.code)

  const target = { _kind: request.kind, _id: request.id, _origin: origin }
  return request.action === 'identify'
    ? rpc('registration_public_identify', { ...target, _cpf: request.cpf, _birth_date: request.birthDate })
    : rpc('registration_public_submit', {
        ...target,
        _token: request.token,
        _registration_id: request.registrationId,
        _person: request.person,
        _consent_version: request.consentVersion,
      })
}

async function open(request: Exclude<RegistrationRequest, Guarded>, rpc: Rpc): Promise<Outcome> {
  if (request.action === 'page') return rpc('registration_public_page', { _kind: request.kind, _id: request.id })
  if (!request.token) return sessionExpired()
  if (request.action === 'status') {
    return rpc('registration_public_status', { _token: request.token, _kind: request.kind, _id: request.id })
  }
  return rpc('registration_public_options', {
    _token: request.token,
    _what: request.what,
    _g12_id: request.g12Id,
    _patterns: request.patterns,
    ...(request.limit === null ? {} : { _limit: request.limit }),
    ...(request.offset === null ? {} : { _offset: request.offset }),
  })
}

serve(async (req) => {
  const startedAt = performance.now()
  if (req.method === 'OPTIONS') return preflight(REGISTRATION_CORS)

  let action = 'none'
  let outcome: Outcome
  let floor = false
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const hosted = isHostedSupabaseUrl(url)
    const key = resolveServiceKey({
      secretKeysJson: Deno.env.get('SUPABASE_SECRET_KEYS'),
      serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
      hosted,
    })
    const body = req.method === 'POST' ? await readJsonBody(req, MAX_REQUEST_BYTES) : null
    const request = body?.kind === 'ok' ? readRequest(body.value, req.headers) : null
    if (!body) outcome = invalidRequest(405)
    else if (body.kind === 'too_large') outcome = invalidRequest(413)
    else if (!request) outcome = invalidRequest()
    else if (!url || !key) outcome = serverError('config')
    else {
      action = request.action
      const admin = createClient(url, key, clientOptions())
      const rpc: Rpc = async (name, args) => {
        const { data, error } = await admin.rpc(name, args)
        return error ? dbErrorOutcome(error) : rpcOutcome(data)
      }
      if ('challenge' in request) {
        floor = true
        outcome = await guarded(request, req.headers, hosted, rpc)
      } else {
        outcome = await open(request, rpc)
      }
    }
  } catch {
    outcome = serverError('exception')
  }

  if (floor) await waitForFloor(startedAt)
  const ms = Math.round(performance.now() - startedAt)
  console.log(JSON.stringify({
    fn: 'registration-public', action, result: outcome.body.result, ms, ...(outcome.code ? { code: outcome.code } : {}),
  }))
  return toResponse(outcome)
})
