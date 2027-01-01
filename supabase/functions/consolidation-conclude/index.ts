// Conclui a consolidação: a pessoa Em Consolidação vira membro, com o líder
// escolhido, a função padrão e uma conta de acesso (CON.01; GER-07, INS-21 e
// DT-EE-13 do spec docs/specs/escolas-e-eventos.md, no repositório apps-mci).
//
// Fluxo (a ordem e o desfazimento estão em lib/flow.ts):
// 1. JWT (`auth.getUser`) e `consolidation_conclude_check`, com a sessão de quem
//    chama: permissão, pessoa, líder e função padrão, antes de existir conta.
// 2. Conta no Auth com `id` = id do membro e o e-mail técnico
//    `member_account_email(id)`, sem senha. Se já existe com os dois, é
//    reaproveitada.
// 3. `set_initial_password` (chave secreta): a senha inicial da D11, com a marca
//    que obriga a trocar no primeiro acesso. `password_already_set` não é erro.
// 4. `conclude_consolidation`, com a sessão de quem chama: uma transação liga a
//    conta, a função e o líder e desliga a marca. A Auditoria registra o autor.
// Se um passo falha, `consolidation_discard_account` apaga a conta criada nesta
// chamada, só se a pessoa continua em consolidação (com a linha dela travada).
//
// Logs: só o resultado, o tempo e um código interno. Nunca o token, a senha, o
// nome, o e-mail nem a mensagem de erro do banco ou do Auth.
//
// `verify_jwt = false` no config.toml, como a `create-user-admin`: o JWT é
// conferido aqui dentro, com as chaves antigas e as novas.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2"
import { type DbError, HttpError, readAppRefusal } from '../_shared/app-error.ts'
import { isHostedSupabaseUrl, resolveServiceKey } from '../_shared/env.ts'
import { bearerToken, jsonReply, preflight, readJsonBody } from '../_shared/http.ts'
import {
  type CheckResult,
  type ConcludeRequest,
  dbErrorToHttp,
  invalidRequest,
  readCheckResult,
  readConcludeRequest,
  serverError,
  unauthenticated,
} from './lib/contract.ts'
import { concludeConsolidation, type ConcludePorts } from './lib/flow.ts'

/** Tempo-limite de cada chamada ao banco e ao Auth. */
const UPSTREAM_TIMEOUT_MS = 10_000

const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })

function log(result: string, startedAt: number, code?: string): void {
  console.log(JSON.stringify({
    fn: 'consolidation-conclude', result, ms: Math.round(performance.now() - startedAt), ...(code ? { code } : {}),
  }))
}

/** Falha de um passo: registra só o passo e o código, e devolve a resposta. */
function stepFailure(step: string, error: DbError): HttpError {
  const http = dbErrorToHttp(error)
  if (http.status === 500) console.error('consolidation-conclude: falha no passo', step, error.code || 'network')
  return http
}

const clientOptions = (token?: string) => ({
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchWithTimeout, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) },
})

function makePorts(admin: SupabaseClient, asCaller: SupabaseClient, request: ConcludeRequest): ConcludePorts {
  const { memberId } = request
  const person = { _member_id: memberId, _leader_id: request.leaderId }

  return {
    async check(): Promise<CheckResult> {
      const { data, error } = await asCaller.rpc('consolidation_conclude_check', person)
      if (error) throw stepFailure('check', error)
      const result = readCheckResult(data)
      if (!result) throw stepFailure('check', { code: 'contract' })
      return result
    },

    async ensureAccount(name: string): Promise<boolean> {
      const { data: email, error: emailError } = await admin.rpc('member_account_email', { _member_id: memberId })
      if (emailError || typeof email !== 'string' || email === '') {
        throw stepFailure('email', { code: emailError?.code ?? 'contract' })
      }
      const { data, error } = await admin.auth.admin.createUser({
        id: memberId,
        email,
        email_confirm: true,
        user_metadata: { name },
      })
      if (!error && data.user?.id === memberId) return true
      if (!error && data.user) {
        // O Auth não aceitou o id: a conta não serve, e só esta chamada a conhece.
        await admin.auth.admin.deleteUser(data.user.id)
        throw stepFailure('account_id', { code: 'contract' })
      }
      const { data: existing, error: getError } = await admin.auth.admin.getUserById(memberId)
      const sameAccount = !getError && (existing.user?.email ?? '').toLowerCase() === email.toLowerCase()
      if (!sameAccount) throw stepFailure('account', { code: error?.code ?? 'contract' })
      return false
    },

    async setInitialPassword(): Promise<void> {
      const { error } = await admin.rpc('set_initial_password', {
        _auth_user_id: memberId,
        _member_id: memberId,
        _password: '', // vazia = a senha inicial da D11
        _cpf: null,
        _mobile: null,
        _birth_date: null,
        _email: null,
      })
      if (error && readAppRefusal(error)?.code !== 'password_already_set') throw stepFailure('password', error)
    },

    async conclude(): Promise<boolean> {
      const { data, error } = await asCaller.rpc('conclude_consolidation', person)
      if (error) throw stepFailure('conclude', error)
      return data === true
    },

    async discardAccount(): Promise<void> {
      // Nunca lança: a resposta do erro original precisa sair. A conta que sobra
      // tem o id da pessoa, e a próxima conclusão a reaproveita.
      const { error } = await admin.rpc('consolidation_discard_account', { _member_id: memberId })
      if (error) console.error('consolidation-conclude: falha ao desfazer a conta', error.code || 'network')
    },
  }
}

async function handle(req: Request): Promise<{ id: string; replayed: boolean }> {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = resolveServiceKey({
    secretKeysJson: Deno.env.get('SUPABASE_SECRET_KEYS'),
    serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    hosted: isHostedSupabaseUrl(url),
  })
  if (!url || !serviceKey) throw stepFailure('config', { code: 'missing_env' })

  const token = bearerToken(req.headers)
  if (!token) throw unauthenticated()
  const admin = createClient(url, serviceKey, clientOptions())
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw unauthenticated()

  const body = await readJsonBody(req)
  if (body.kind === 'too_large') throw invalidRequest(413)
  const request = readConcludeRequest(body.value)

  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', clientOptions(token))
  const { replayed } = await concludeConsolidation(makePorts(admin, asCaller, request))
  return { id: request.memberId, replayed }
}

serve(async (req) => {
  const startedAt = performance.now()
  if (req.method === 'OPTIONS') return preflight()
  try {
    if (req.method !== 'POST') throw invalidRequest(405)
    const { id, replayed } = await handle(req)
    log(replayed ? 'replayed' : 'ok', startedAt)
    return jsonReply(200, { member: { id }, replayed })
  } catch (error) {
    const http = error instanceof HttpError ? error : serverError()
    log('refused', startedAt, error instanceof HttpError ? http.code : 'unexpected')
    return jsonReply(http.status, http.body())
  }
})
