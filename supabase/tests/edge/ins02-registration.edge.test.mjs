// INS.02 (tarefa 12): a Edge Function `registration-public` contra o banco da stack local.
// Spec: docs/specs/escolas-e-eventos.md (apps-mci), INS-24 a INS-27, P-TEC-1, DT-EE-19 a DT-EE-23.
//
// Pré-requisitos e variáveis: os mesmos de e203-password.edge.test.mjs (SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, PSQL e, opcional, EDGE_LOGS_CMD). A proteção contra robôs é o provedor simulado
// (turnstile-stub.mjs), que este teste sobe: a função local não pode ter TURNSTILE_* configurado, e a porta
// 57399 precisa estar livre.
//
//   node --test supabase/tests/edge/ins02-registration.edge.test.mjs
//
// Usa só dados fictícios (nomes "INS02 Edge …") e apaga tudo no fim. Só a stack local.
import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { ANON, FAILURE_FLOOR_MS, PSQL, URL_BASE, failuresOf, freshOrigin, median, sql } from './support.mjs'
import { startStub, stubToken } from './turnstile-stub.mjs'

assert.ok(ANON, 'defina SUPABASE_ANON_KEY (a chave pública da stack local)')

const NAME = 'INS02 Edge'
const PREFIX = '15020000'
const uuid = (n) => `${PREFIX}-0000-4000-8000-${String(n).padStart(12, '0')}`
const [PASTOR, RUTE, EDU, ZECA, EVENT, OTHER, SCHOOL, NEVER, OFF, CELL] = Array.from({ length: 10 }, (_, i) => uuid(i + 1))
const TOKEN_HEADER = 'X-Registration-Token'
const sent = new Set() // tudo o que é pessoal e passou pela função: nada disso pode estar no log

/** CPF válido e único por número. */
function cpf(n) {
  let base = String(725000000 + n)
  for (const r of [10, 11]) {
    const sum = [...base].reduce((total, digit, i) => total + Number(digit) * (r - i), 0)
    base += String(((sum * 10) % 11) % 10)
  }
  return base
}
let seq = 100
const newCpf = () => cpf(seq++)
const newMobile = () => `519205${String(10000 + seq++)}`

let stub
async function call(body, { token, ip = freshOrigin(), rawBody, method = 'POST', headers = {} } = {}) {
  const t0 = performance.now()
  const res = await fetch(`${URL_BASE}/functions/v1/registration-public`, {
    method,
    headers: { apikey: ANON, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(token ? { [TOKEN_HEADER]: token } : {}), ...headers },
    body: method === 'POST' ? (rawBody ?? JSON.stringify(body)) : undefined,
  })
  const text = await res.text()
  const ms = performance.now() - t0
  for (const value of [ip, token, body?.turnstile_token, body?.cpf, ...Object.values(body?.person ?? {})]) {
    if (typeof value === 'string' && value.length > 5) sent.add(value)
  }
  return { status: res.status, headers: res.headers, text, body: JSON.parse(text), ms }
}
const identify = (who, { event = EVENT, kind = 'event', challenge = { action: 'identify' }, ...options } = {}) =>
  call({ action: 'identify', kind, id: event, cpf: who[0], birth_date: who[1], turnstile_token: challenge && stubToken(challenge) }, options)
async function identified(who, options) {
  const r = await identify(who, options)
  assert.equal(r.status, 200, r.text)
  sent.add(r.body.token)
  return r.body.token
}
const person = ([number, birth], over = {}) => ({ name: 'Nadia Caminho', gender: 'F', cpf: number, birth_date: birth, mobile_whatsapp: newMobile(), ...over })
const submit = (token, data, { event = EVENT, id = randomUUID(), challenge = { action: 'submit' }, consent = 'v1', ...options } = {}) =>
  call({ action: 'submit', kind: 'event', id: event, registration_id: id, person: data, consent_version: consent, turnstile_token: challenge && stubToken(challenge) }, { token, ...options })
const without = ({ token, ...rest }) => rest
const registrations = (event, number) => Number(sql(`SELECT count(*) FROM public.registrations r JOIN public.members m ON m.id = r.member_id WHERE r.event_id = '${event}' AND public.normalize_digits(m.cpf) = '${number}'`))
const membersWith = (number) => Number(sql(`SELECT count(*) FROM public.members WHERE public.normalize_digits(cpf) = '${number}'`))

const RUTE_ID = [cpf(1), '1995-06-20']
const EDU_ID = [cpf(2), '1990-01-01'] // o cadastro dele não tem data
const ZECA_ID = [cpf(3), '1997-01-01'] // excluído

function cleanup() {
  sql(`BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE id::text LIKE '${PREFIX}%' OR registration_source_id::text LIKE '${PREFIX}%';
CREATE TEMP TABLE regs ON COMMIT DROP AS SELECT id FROM public.registrations WHERE event_id::text LIKE '${PREFIX}%' OR class_id::text LIKE '${PREFIX}%';
DELETE FROM public.events WHERE entity_id IN (SELECT id FROM gone UNION SELECT id FROM regs) OR entity_id::text LIKE '${PREFIX}%';
DELETE FROM private.registration_sessions WHERE event_id::text LIKE '${PREFIX}%' OR class_id::text LIKE '${PREFIX}%';
DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM regs);
DELETE FROM private.receipt_counters WHERE prefix = 'ZZEDG';
DELETE FROM public.registrations WHERE id IN (SELECT id FROM regs);
DELETE FROM public.registration_prices WHERE settings_id::text LIKE '${PREFIX}%';
DELETE FROM public.registration_settings WHERE id::text LIKE '${PREFIX}%';
DELETE FROM public.church_events WHERE id::text LIKE '${PREFIX}%';
DELETE FROM public.school_classes WHERE id::text LIKE '${PREFIX}%';
DELETE FROM public.schools WHERE id::text LIKE '${PREFIX}%';
DELETE FROM public.cells WHERE id::text LIKE '${PREFIX}%';
DELETE FROM private.cell_active_periods p WHERE NOT EXISTS (SELECT 1 FROM public.cells c WHERE c.id = p.cell_id);
DELETE FROM public.members WHERE id IN (SELECT id FROM gone);
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM private.sign_in_throttle;
COMMIT;`)
}

before(async () => {
  cleanup()
  stub = await startStub()
  sql(`BEGIN;
INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp) VALUES ('${PASTOR}', '${NAME} Pastor', 'M', true, false, '51920500001');
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp, cpf, birth_date) VALUES
  ('${RUTE}', 'Rute ${NAME}', 'F', '${PASTOR}', true, '51920500002', '${RUTE_ID[0]}', '${RUTE_ID[1]}'),
  ('${EDU}', 'Edu ${NAME}', 'M', '${PASTOR}', true, '51920500003', '${EDU_ID[0]}', NULL),
  ('${ZECA}', 'Zeca ${NAME}', 'M', '${PASTOR}', true, '51920500004', '${ZECA_ID[0]}', '${ZECA_ID[1]}');
UPDATE public.members SET deleted_at = now() WHERE id = '${ZECA}';
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, neighborhood, street)
  VALUES ('${CELL}', '${RUTE}', '${EDU}', '${EDU}', 'Evangelística', 'Quarta', '20:00', 'Centro', 'Rua Secreta');
INSERT INTO public.church_events (id, title, description, starts_at, receipt_prefix) VALUES
  ('${EVENT}', '${NAME} Um', 'Descrição', now() + interval '10 days', 'ZZEDG'), ('${OTHER}', '${NAME} Dois', 'Descrição', now() + interval '10 days', 'ZZEDG');
INSERT INTO public.schools (id, name) VALUES ('${SCHOOL}', '${NAME} Escola');
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
  ('${NEVER}', '${SCHOOL}', 'Turma Interna', public.sp_today() + 10, public.sp_today() + 40), ('${OFF}', '${SCHOOL}', 'Turma Desligada', public.sp_today() + 10, public.sp_today() + 40);
INSERT INTO public.registration_settings (id, class_id, event_id, is_open, enrollment_mode, accepts_guests, capacity) VALUES
  ('${uuid(21)}', NULL, '${EVENT}', true, NULL, true, NULL), ('${uuid(22)}', NULL, '${OTHER}', true, NULL, true, NULL),
  ('${uuid(23)}', '${OFF}', NULL, false, 'automatic', true, NULL);
INSERT INTO public.registration_prices (settings_id, position, amount) SELECT id, 1, 0 FROM public.registration_settings WHERE id::text LIKE '${PREFIX}%';
COMMIT;`)
})
after(async () => { await stub?.stop(); cleanup() })
beforeEach(() => sql('DELETE FROM private.sign_in_throttle;'))

describe('page (INS-24)', () => {
  const page = (kind, id) => call({ action: 'page', kind, id })

  it('abre sem login, só com a divulgação', async () => {
    const r = await page('event', EVENT)
    assert.equal(r.status, 200, r.text)
    assert.equal(r.body.page.name, `${NAME} Um`)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.doesNotMatch(r.text, /cpf|member|mobile/)
  })
  it('turma que nunca teve inscrições responde igual à inexistente', async () => {
    const [never, missing, event] = [await page('class', NEVER), await page('class', randomUUID()), await page('event', randomUUID())]
    assert.equal(never.status, 404)
    assert.deepEqual([missing.status, missing.text, event.text], [never.status, never.text, never.text])
    assert.doesNotMatch(never.text, /Turma Interna/)
  })
  it('turma com inscrições desligadas: fica só o nome', async () => {
    const r = await page('class', OFF)
    assert.deepEqual([r.status, r.body.page.name, r.body.page.details], [200, 'Turma Desligada', false])
  })
})

describe('identify (INS-25, P-TEC-1)', () => {
  it('CPF sem cadastro, data errada, cadastro sem data e excluído: a mesma resposta', async () => {
    const cases = [[newCpf(), '2000-01-15'], [RUTE_ID[0], '1995-06-21'], EDU_ID, ZECA_ID]
    const rs = []
    for (const who of cases) rs.push(await identify(who))
    for (const r of rs) {
      assert.equal(r.status, 200, r.text)
      assert.deepEqual(without(r.body), { result: 'ok', known: false, first_name: null, registration: null, blocked: null })
      assert.match(r.body.token, /^[0-9a-f]{64}$/)
      assert.equal(r.text.length, rs[0].text.length)
      assert.deepEqual([...r.headers.keys()].sort(), [...rs[0].headers.keys()].sort())
    }
  })
  it('conferem: só o primeiro nome', async () => {
    const r = await identify(RUTE_ID)
    assert.deepEqual(without(r.body), { result: 'ok', known: true, first_name: 'Rute', registration: null, blocked: null })
  })
  it('o piso de tempo, sem diferença entre os casos', async () => {
    const times = { novo: [], errada: [], certa: [] }
    for (let i = 0; i < 8; i++) {
      sql('DELETE FROM private.sign_in_throttle;')
      times.novo.push((await identify([newCpf(), '2000-01-15'])).ms)
      times.errada.push((await identify([RUTE_ID[0], '1995-06-21'])).ms)
      times.certa.push((await identify(RUTE_ID)).ms)
    }
    const all = Object.values(times)
    assert.ok(Math.min(...all.flat()) >= FAILURE_FLOOR_MS, `menor tempo: ${Math.min(...all.flat())} ms`)
    const medians = all.map(median)
    assert.ok(Math.max(...medians) - Math.min(...medians) < 100, `medianas: ${medians.map(Math.round)}`)
  })
  it('a forma dos dados, sem contar nos limites', async () => {
    const r = await identify(['123', '2000-01-15'])
    assert.deepEqual([r.status, r.body.result, r.body.field], [400, 'invalid', 'cpf'])
    for (const birth of ['15/01/2000', '2000-1-5', '2000-02-30', '2999-01-01']) {
      const d = await identify([RUTE_ID[0], birth])
      assert.deepEqual([d.status, d.body], [400, { result: 'invalid', field: 'birth_date', message: 'Confira a data de nascimento.' }], birth)
    }
    assert.equal(failuresOf('registration_cpf', RUTE_ID[0]), null)
  })
  it('alvo inexistente e turma que nunca teve inscrições: iguais', async () => {
    const [never, missing] = [await identify(RUTE_ID, { kind: 'class', event: NEVER }), await identify(RUTE_ID, { event: randomUUID() })]
    assert.equal(never.status, 404)
    assert.equal(missing.text, never.text)
  })
})

describe('proteção contra robôs (DT-EE-20)', () => {
  const sessions = () => Number(sql(`SELECT count(*) FROM private.registration_sessions WHERE event_id = '${EVENT}'`))
  const refused = async (challenge, status, result) => {
    const before = sessions()
    const r = await identify(RUTE_ID, { challenge })
    assert.deepEqual([r.status, r.body.result], [status, result], r.text)
    assert.ok(r.ms >= FAILURE_FLOOR_MS, 'também espera o piso')
    assert.equal(sessions(), before, 'nenhuma credencial')
    assert.equal(failuresOf('registration_cpf', RUTE_ID[0]), null, 'nem chega ao banco')
  }
  it('ausente', () => refused(null, 403, 'challenge_failed'))
  it('recusado', () => refused({ success: false }, 403, 'challenge_failed'))
  it('vencido', () => refused({ success: false, codes: ['timeout-or-duplicate'] }, 403, 'challenge_failed'))
  it('de outra ação', () => refused({ action: 'submit' }, 403, 'challenge_failed'))
  it('de outra página', () => refused({ action: 'identify', hostname: 'outro.exemplo.com' }, 403, 'challenge_failed'))
  it('serviço fora do ar: tente de novo', () => refused({ status: 503 }, 503, 'try_again'))
  it('resposta ilegível: tente de novo', () => refused({ body: '<html>' }, 503, 'try_again'))
  it('segredo errado: erro do servidor', () => refused({ success: false, codes: ['invalid-input-secret'] }, 500, 'server_error'))
  it('serviço que não responde: tente de novo', async () => {
    await stub.stop()
    try {
      await refused({ action: 'identify' }, 503, 'try_again')
    } finally {
      stub = await startStub()
    }
  })
  it('usado uma vez, não serve de novo', async () => {
    const turnstile = stubToken({ action: 'identify' })
    const body = { action: 'identify', kind: 'event', id: EVENT, cpf: RUTE_ID[0], birth_date: RUTE_ID[1], turnstile_token: turnstile }
    assert.equal((await call(body)).status, 200)
    assert.equal((await call(body)).status, 403)
  })
  it('o envio também pede, e o da identificação não serve', async () => {
    const token = await identified(RUTE_ID, { event: OTHER })
    for (const challenge of [null, { action: 'identify' }]) {
      assert.equal((await submit(token, null, { event: OTHER, challenge })).status, 403)
    }
    assert.equal(registrations(OTHER, RUTE_ID[0]), 0)
  })
  it('o serviço recebe só o segredo e o token', () => {
    assert.ok(stub.calls.every((sentBody) => Object.keys(sentBody).sort().join() === 'response,secret'))
  })
})

describe('limites (DT-EE-21)', () => {
  it('o 5º erro do mesmo CPF bloqueia, de qualquer origem, e a contagem fica', async () => {
    const who = [RUTE_ID[0], '1995-06-21']
    for (let i = 1; i <= 4; i++) assert.equal((await identify(who)).status, 200)
    assert.equal(failuresOf('registration_cpf', RUTE_ID[0]), 4)
    const fifth = await identify(who)
    assert.deepEqual([fifth.status, fifth.body.result, fifth.body.retry_after_minutes, fifth.headers.get('retry-after')], [429, 'locked', 15, '900'])
    assert.ok(fifth.ms >= FAILURE_FLOOR_MS)
    const right = await identify(RUTE_ID)
    assert.equal(right.status, 429, 'nem com a data certa')
    assert.match(right.body.message, /^Muitas tentativas\. Aguarde 15 minutos e tente de novo\.$/)
  })
  it('erros simultâneos contam um a um', async () => {
    const number = newCpf()
    const rs = await Promise.all(Array.from({ length: 9 }, () => identify([number, '2000-01-15'])))
    assert.deepEqual([rs.filter((r) => r.status === 200).length, rs.filter((r) => r.status === 429).length], [4, 5])
  })
  it('o 50º CPF sem correspondência da mesma origem bloqueia só ela', async () => {
    const ip = freshOrigin()
    const rs = []
    for (let i = 0; i < 5; i++) rs.push(...await Promise.all(Array.from({ length: 10 }, () => identify([newCpf(), '2000-01-15'], { ip }))))
    assert.deepEqual([rs.filter((r) => r.status === 200).length, rs.filter((r) => r.status === 429).length], [49, 1])
    assert.equal((await identify(RUTE_ID, { ip })).status, 429)
    assert.equal((await identify(RUTE_ID)).status, 200)
  })
  it('a origem é só o CF-Connecting-IP', async () => {
    const ip = freshOrigin()
    await identify([newCpf(), '2000-01-15'], { ip, headers: { 'X-Forwarded-For': '198.51.100.9', 'X-Real-IP': '198.51.100.9' } })
    assert.equal(failuresOf('registration_lookup', sql(`SELECT private.registration_origin_key('${ip}')`)), 1)
    assert.equal(failuresOf('registration_lookup', sql(`SELECT private.registration_origin_key('198.51.100.9')`)), null)
  })
})

describe('submit, options e status (INS-12, INS-21, INS-25 a INS-27)', () => {
  it('a pessoa nova: cadastro, inscrição, reenvio e situação', async () => {
    const who = [newCpf(), '2000-01-15']
    const token = await identified(who)
    const id = randomUUID()
    const data = person(who)
    const r = await submit(token, data, { id })
    assert.deepEqual([r.status, r.body.result, r.body.created, r.body.first_name, r.body.registration.status], [200, 'ok', true, 'Nadia', 'confirmed'], r.text)
    assert.ok(r.ms >= FAILURE_FLOOR_MS)
    const again = await submit(token, data, { id })
    assert.deepEqual([again.status, again.body.created], [200, false])
    assert.deepEqual([membersWith(who[0]), registrations(EVENT, who[0])], [1, 1])
    const status = await call({ action: 'status', kind: 'event', id: EVENT }, { token })
    assert.deepEqual([status.status, status.body.first_name, status.body.registration.status, status.body.receipt.person_name], [200, 'Nadia', 'confirmed', 'Nadia'])
    assert.ok(!status.text.includes(who[0]) && !status.text.includes(data.mobile_whatsapp))
  })
  it('dados que não conferem: um texto só, e nada é criado', async () => {
    const texts = []
    for (const who of [[RUTE_ID[0], '1995-06-21'], EDU_ID, ZECA_ID]) {
      const r = await submit(await identified(who), person(who))
      assert.equal(r.status, 422, r.text)
      texts.push(r.text)
    }
    assert.equal(new Set(texts).size, 1)
    assert.deepEqual(JSON.parse(texts[0]), {
      result: 'refused', code: 'not_confirmed', field: null, fields: null,
      message: 'Não foi possível continuar com estes dados. Entre com a sua conta ou procure a secretaria da igreja.',
    })
    assert.equal(registrations(EVENT, RUTE_ID[0]), 0)
  })
  it('celular de outro cadastro: no campo, sem dizer de quem, e a recusa fica contada', async () => {
    const who = [newCpf(), '2000-01-15']
    const ip = freshOrigin()
    const token = await identified(who, { ip })
    const r = await submit(token, person(who, { mobile_whatsapp: '51920500002' }), { ip })
    assert.deepEqual([r.status, r.body.code, r.body.field], [422, 'value_in_use', 'mobile_whatsapp'])
    assert.doesNotMatch(r.text, /Rute/)
    assert.equal(membersWith(who[0]), 0)
    assert.equal(failuresOf('registration_origin', sql(`SELECT private.registration_origin_key('${ip}')`)), 1)
  })
  it('sem o aceite, não envia', async () => {
    const r = await submit(await identified(RUTE_ID), null, { consent: null })
    assert.deepEqual([r.status, r.body.code, r.body.field], [422, 'consent_required', 'consent'])
  })
  it('a credencial é só daquela pessoa naquele alvo, e vence', async () => {
    const who = [newCpf(), '2000-01-15']
    const token = await identified(who)
    const expired = { result: 'session_expired', message: 'Sua identificação expirou. Informe o CPF e a data de nascimento de novo.' }
    const check = (r) => assert.deepEqual([r.status, r.body], [401, expired])
    check(await submit(token, person(who), { event: OTHER }))
    check(await call({ action: 'status', kind: 'event', id: OTHER }, { token }))
    check(await submit(token, person([newCpf(), '2000-01-15'])))
    check(await submit(undefined, person(who)))
    check(await submit('f'.repeat(64), person(who)))
    check(await call({ action: 'options', what: 'couples' }))
    sql(`UPDATE private.registration_sessions SET created_at = now() - interval '61 minutes', expires_at = now() - interval '1 minute' WHERE token_hash = sha256(convert_to('${token}', 'UTF8'))`)
    check(await submit(token, person(who)))
    check(await call({ action: 'status', kind: 'event', id: EVENT }, { token }))
    assert.equal(membersWith(who[0]), 0)
  })
  it('duas abas: a mesma pessoa nova envia nos dois eventos', async () => {
    const who = [newCpf(), '2000-01-15']
    const [one, two] = [await identified(who), await identified(who, { event: OTHER })]
    const data = person(who)
    assert.equal((await submit(one, data)).status, 200)
    const second = await submit(two, data, { event: OTHER })
    assert.deepEqual([second.status, second.body.created, second.body.first_name], [200, true, 'Nadia'], second.text)
    assert.deepEqual([membersWith(who[0]), registrations(EVENT, who[0]), registrations(OTHER, who[0])], [1, 1, 1])
  })
  it('duas abas ao mesmo tempo', async () => {
    const who = [newCpf(), '2000-01-15']
    const tokens = [await identified(who), await identified(who, { event: OTHER })]
    const data = person(who)
    const rs = await Promise.all([submit(tokens[0], data), submit(tokens[1], data, { event: OTHER })])
    assert.deepEqual(rs.map((r) => r.status), [200, 200], rs.map((r) => r.text).join())
    assert.equal(membersWith(who[0]), 1)
  })
  it('os casais e as células, com a credencial', async () => {
    const token = await identified([newCpf(), '2000-01-15'])
    const couples = await call({ action: 'options', what: 'couples', patterns: ['%rute ins02%'] }, { token })
    assert.deepEqual([couples.status, couples.body.items], [200, [{ g12_id: RUTE, name: `Rute ${NAME}` }]], couples.text)
    const cells = await call({ action: 'options', what: 'cells', g12_id: RUTE, limit: 5, offset: 0 }, { token })
    assert.deepEqual(cells.body.items, [{ cell_id: CELL, leader_name: `Rute ${NAME}`, meeting_day: 'Quarta', neighborhood: 'Centro' }])
    for (const patterns of [Array(6).fill('%a%'), ['%rute\\']]) {
      const search = await call({ action: 'options', what: 'couples', patterns }, { token })
      assert.deepEqual([search.status, search.body], [400, { result: 'invalid', field: 'patterns', message: 'Busca inválida.' }])
    }
  })
  it('espera por trava além de 3 s: tente de novo, e o mesmo envio serve depois', async () => {
    const who = [newCpf(), '2000-01-15']
    const token = await identified(who)
    const [id, data] = [randomUUID(), person(who)]
    const [command, ...args] = PSQL.split(' ')
    const holder = spawn(command, [...args, '-X', '-q'], { stdio: ['pipe', 'pipe', 'inherit'] })
    holder.stdin.end(`BEGIN; SELECT 'travado' FROM public.church_events WHERE id = '${EVENT}' FOR UPDATE; SELECT pg_sleep(6); ROLLBACK;\n`)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const r = await submit(token, data, { id })
    assert.deepEqual([r.status, r.body], [503, { result: 'try_again', message: 'Não foi possível continuar agora. Tente de novo em instantes.' }])
    await new Promise((resolve) => holder.once('close', resolve))
    const again = await submit(token, data, { id })
    assert.deepEqual([again.status, again.body.created], [200, true], again.text)
  })
})

describe('o pedido', () => {
  it('fora do formato, método e tamanho', async () => {
    assert.equal((await call(null, { rawBody: '{' })).status, 400)
    assert.equal((await call({ action: 'page', id: EVENT })).status, 400, 'sem o tipo')
    assert.equal((await call({ action: 'quote', kind: 'event', id: EVENT })).status, 400)
    assert.equal((await call(null, { rawBody: JSON.stringify({ x: 'a'.repeat(20_000) }) })).status, 413)
    assert.equal((await call(null, { method: 'GET' })).status, 405)
  })
  it('o navegador pode mandar a credencial', async () => {
    const res = await fetch(`${URL_BASE}/functions/v1/registration-public`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://exemplo.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': TOKEN_HEADER },
    })
    await res.text()
    assert.equal(res.status, 200)
    assert.match(res.headers.get('access-control-allow-headers'), /x-registration-token/i)
  })
})

it('nada pessoal nos logs da função', { skip: !process.env.EDGE_LOGS_CMD && 'sem EDGE_LOGS_CMD' }, async () => {
  await new Promise((resolve) => setTimeout(resolve, 500))
  const log = execSync(`${process.env.EDGE_LOGS_CMD} 2>&1`, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const lines = log.split('\n').filter((line) => line.includes('"fn":"registration-public"'))
  assert.ok(lines.length > 50, 'os logs desta execução')
  for (const line of lines) {
    const entry = JSON.parse(line.slice(line.indexOf('{')))
    assert.deepEqual(Object.keys(entry).filter((key) => !['fn', 'action', 'result', 'ms', 'code'].includes(key)), [], line)
  }
  assert.ok(sent.size > 100)
  assert.deepEqual([...sent].filter((value) => log.includes(value)), [])
  assert.doesNotMatch(log, /Nadia|Rute|Turma Interna/)
})
