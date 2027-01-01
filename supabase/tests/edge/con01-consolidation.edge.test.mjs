// CON.01 (tarefa 8): a Edge Function `consolidation-conclude` contra o Auth e o banco da stack local.
// Spec: docs/specs/escolas-e-eventos.md (apps-mci), GER-07, INS-21, DT-EE-13.
//
// Pré-requisitos e variáveis: os mesmos de e203-password.edge.test.mjs (SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, PSQL e, opcional, EDGE_LOGS_CMD).
//
//   node --test supabase/tests/edge/con01-consolidation.edge.test.mjs
//
// Usa só dados fictícios (nomes "CON01 Edge …") e apaga tudo no fim. Só a stack local. As falhas de cada
// passo são provocadas por um trigger temporário, apagado no fim de cada teste.
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { ANON, SERVICE, URL_BASE, resetThrottle, signIn, sql } from './support.mjs'

assert.ok(ANON, 'defina SUPABASE_ANON_KEY (a chave pública da stack local)')
assert.ok(SERVICE, 'defina SUPABASE_SERVICE_ROLE_KEY (só para criar as contas de teste)')

const NAME = 'CON01 Edge'
const PW = 'Caminho2024'
const ids = { pastor: randomUUID(), cora: randomUUID(), mara: randomUUID(), turma: randomUUID(), escola: randomUUID(), role: randomUUID() }
const tokens = {}
let seq = 0

async function account(id, email) {
  const res = await fetch(`${URL_BASE}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, email, email_confirm: true }),
  })
  assert.equal(res.status, 200, await res.clone().text())
  sql(`SELECT private.write_password('${id}'::uuid, NULL, '${PW}', NULL);`)
}

/** Uma pessoa em consolidação, com um celular só dela. */
function person() {
  const id = randomUUID()
  const mobile = `519204${String(10000 + seq++)}`
  sql(`INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, in_consolidation, registration_source, registration_source_id)
       VALUES ('${id}', '${NAME} Ana', 'F', false, '${mobile}', true, 'class_registration', '${ids.turma}');`)
  return { id, mobile }
}

async function conclude(token, payload, { rawBody, method = 'POST' } = {}) {
  const res = await fetch(`${URL_BASE}/functions/v1/consolidation-conclude`, {
    method,
    headers: { apikey: ANON, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === 'POST' ? (rawBody ?? JSON.stringify(payload)) : undefined,
  })
  return { status: res.status, body: await res.json() }
}

const state = (id) => sql(`SELECT concat_ws('|', m.in_consolidation, m.auth_user_id = m.id, m.leader_id = '${ids.pastor}', m.role_id = public.default_role_id()) FROM public.members m WHERE id = '${id}'`)
const CONCLUDED = 'f|t|t|t'
const PENDING = 't'   // sem conta, líder nem função (nulos)
const accounts = (id) => sql(`SELECT (SELECT count(*) FROM auth.users WHERE id = '${id}') || ' ' || (SELECT count(*) FROM private.account_passwords WHERE auth_user_id = '${id}')`)

/** Um trigger temporário que faz a gravação falhar num passo. */
function breakStep(table, when) {
  sql(`CREATE OR REPLACE FUNCTION private.con01_edge_break() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha provocada'; END $$;
       CREATE TRIGGER zz_con01_edge_break BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION private.con01_edge_break();`)
}
const repair = () => sql(`DROP FUNCTION IF EXISTS private.con01_edge_break() CASCADE;`)

function cleanup() {
  repair()
  sql(`BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE name LIKE '${NAME}%';
DELETE FROM public.events WHERE entity_label LIKE '%${NAME}%' OR actor_label LIKE '${NAME}%' OR entity_id IN (SELECT id FROM gone);
DELETE FROM public.school_classes WHERE school_id IN (SELECT id FROM public.schools WHERE name LIKE '${NAME}%');
DELETE FROM public.schools WHERE name LIKE '${NAME}%';
UPDATE public.members SET leader_id = NULL, has_leadership = false WHERE id IN (SELECT id FROM gone);
DELETE FROM public.members WHERE id IN (SELECT id FROM gone);
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM public.role_permissions WHERE role_id IN (SELECT id FROM public.roles WHERE name LIKE '${NAME}%');
DELETE FROM public.roles WHERE name LIKE '${NAME}%';
DELETE FROM private.account_passwords WHERE auth_user_id IN (SELECT id FROM gone);
DELETE FROM auth.refresh_tokens WHERE user_id IN (SELECT id::text FROM gone);
DELETE FROM auth.sessions WHERE user_id IN (SELECT id FROM gone);
DELETE FROM auth.identities WHERE user_id IN (SELECT id FROM gone);
DELETE FROM auth.users WHERE id IN (SELECT id FROM gone);
DELETE FROM private.sign_in_throttle;
COMMIT;`)
}

before(async () => {
  cleanup()
  sql(`BEGIN;
INSERT INTO public.roles (id, name) VALUES ('${ids.role}', '${NAME} Consolida');
INSERT INTO public.role_permissions (role_id, permission)
  SELECT '${ids.role}', p FROM unnest(public.role_effective_permissions(public.default_role_id()) || 'manage_consolidation'::public.permission_action) p;
INSERT INTO public.schools (id, name) VALUES ('${ids.escola}', '${NAME} Escola');
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES ('${ids.turma}', '${ids.escola}', 'T1', '2027-01-03', '2027-06-30');
INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, email) VALUES ('${ids.pastor}', '${NAME} Pastor', 'M', true, false, 'pastor@con01edge.com');
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, email, role_id) VALUES
  ('${ids.cora}', '${NAME} Cora', 'F', '${ids.pastor}', true, 'cora@con01edge.com', '${ids.role}'),
  ('${ids.mara}', '${NAME} Mara', 'F', '${ids.pastor}', true, 'mara@con01edge.com', public.default_role_id());
COMMIT;`)
  for (const who of ['cora', 'mara']) {
    await account(ids[who], `${who}@con01edge.com`)
    sql(`UPDATE public.members SET auth_user_id = id WHERE id = '${ids[who]}'`)
    const r = await signIn(`${who}@con01edge.com`, PW)
    assert.equal(r.status, 200, r.text)
    tokens[who] = r.body.session.access_token
  }
})
after(cleanup)
beforeEach(() => resetThrottle())
afterEach(repair)

describe('consolidation-conclude (GER-07, DT-EE-13)', () => {
  it('conclui: conta com o id da pessoa, líder e função padrão; entra com a senha inicial e precisa trocá-la', async () => {
    const { id, mobile } = person()
    assert.deepEqual(await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor }), { status: 200, body: { member: { id }, replayed: false } })
    assert.equal(state(id), CONCLUDED)
    const login = await signIn(mobile, '123456')
    assert.equal(login.status, 200, login.text)
    assert.equal(login.body.must_change_password, true)
    assert.equal(sql(`SELECT lower(email) = lower(public.member_account_email(id)) FROM auth.users WHERE id = '${id}'`), 't')
  })

  it('repetida: o mesmo sucesso, com replayed; com outro líder, 409', async () => {
    const { id } = person()
    await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor })
    assert.deepEqual(await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor }), { status: 200, body: { member: { id }, replayed: true } })
    const other = await conclude(tokens.cora, { memberId: id, leaderId: ids.mara })
    assert.deepEqual([other.status, other.body.code], [409, 'consolidation_already_concluded'])
    assert.equal(state(id), CONCLUDED)
  })

  it('duas ao mesmo tempo: uma conta só, a pessoa concluída, e ninguém fica sem acesso', async () => {
    for (let i = 0; i < 10; i++) {
      const { id, mobile } = person()
      const both = await Promise.all([1, 2].map(() => conclude(tokens.cora, { memberId: id, leaderId: ids.pastor })))
      assert.deepEqual(both.map((r) => r.status), [200, 200], JSON.stringify(both))
      assert.deepEqual(both.map((r) => r.body.replayed).sort(), [false, true])
      assert.equal(state(id), CONCLUDED)
      assert.equal(accounts(id), '1 1')
      assert.equal((await signIn(mobile, '123456')).status, 200)
    }
  })

  it('recusas antes de existir conta', async () => {
    const { id } = person()
    const cases = [
      [tokens.cora, { memberId: id }, 400, 'leader_required', 'leader_id'],
      [tokens.cora, { memberId: id, leaderId: id }, 400, 'leader_not_available', 'leader_id'],
      [tokens.cora, { memberId: ids.mara, leaderId: ids.pastor }, 404, 'consolidation_person_not_found', undefined],
      [tokens.mara, { memberId: id, leaderId: ids.pastor }, 403, 'forbidden', undefined],
      [null, { memberId: id, leaderId: ids.pastor }, 401, 'unauthenticated', undefined],
      ['x.y.z', { memberId: id, leaderId: ids.pastor }, 401, 'unauthenticated', undefined],
      [tokens.cora, { memberId: 'x', leaderId: ids.pastor }, 400, 'invalid_request', undefined],
    ]
    for (const [token, payload, status, code, field] of cases) {
      const r = await conclude(token, payload)
      assert.deepEqual([r.status, r.body.code, r.body.field], [status, code, field])
      assert.equal(typeof r.body.error, 'string')
    }
    assert.equal((await conclude(tokens.cora, null, { rawBody: 'x'.repeat(5000) })).status, 413)
    assert.equal((await conclude(tokens.cora, null, { method: 'GET' })).status, 405)
    assert.equal(accounts(id), '0 0')
    assert.equal(state(id), PENDING)
  })

  for (const [step, table, when] of [
    ['a senha', 'private.account_passwords', 'NEW.password_hash IS NOT NULL'],
    ['a gravação', 'public.members', 'NOT NEW.in_consolidation AND NEW.registration_source_id IS NOT NULL'],
  ]) {
    it(`${step} falha: 500, sem conta sobrando e a pessoa continua em consolidação; a nova tentativa conclui`, async () => {
      const { id } = person()
      breakStep(table, when)
      const r = await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor })
      assert.deepEqual([r.status, r.body.code], [500, 'server_error'])
      assert.equal(accounts(id), '0 0')
      assert.equal(state(id), PENDING)
      repair()
      assert.equal((await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor })).status, 200)
      assert.equal(state(id), CONCLUDED)
    })
  }

  it('a conta de uma chamada interrompida é reaproveitada', async () => {
    const { id } = person()
    const email = sql(`SELECT public.member_account_email('${id}')`)
    await account(id, email)
    sql(`UPDATE private.account_passwords SET password_hash = NULL WHERE auth_user_id = '${id}'`)
    assert.deepEqual(await conclude(tokens.cora, { memberId: id, leaderId: ids.pastor }), { status: 200, body: { member: { id }, replayed: false } })
    assert.equal(state(id), CONCLUDED)
  })

  it('os logs não têm token, senha, nome nem celular', { skip: !process.env.EDGE_LOGS_CMD }, () => {
    const logs = execSync(process.env.EDGE_LOGS_CMD, { encoding: 'utf8' })
    assert.match(logs, /"fn":"consolidation-conclude"/)
    for (const secret of [tokens.cora, tokens.mara, PW, '"123456"', `${NAME} Ana`, '5192041']) assert.ok(!logs.includes(secret))
  })
})
