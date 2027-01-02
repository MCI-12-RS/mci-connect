// INS.02 (tarefa 12): a Edge Function `entity-image` contra o banco, o Auth e o Storage da stack local.
// Spec: docs/specs/escolas-e-eventos.md (apps-mci), ESC-40, EVT-04, PAD-EE-B, DT-EE-29.
//
// Pré-requisitos e variáveis: os mesmos de e203-password.edge.test.mjs (SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, PSQL e, opcional, EDGE_LOGS_CMD), com o storage-api na stack. O bucket é criado
// aqui, pelo mesmo arquivo do "Deploy: banco" (supabase/storage/public-images.sql).
//
//   node --test supabase/tests/edge/ins02-image.edge.test.mjs
//
// Usa só dados fictícios (nomes "INS02 Imagem …") e apaga tudo no fim. Só a stack local. As órfãs de outros
// testes, se houver, também são apagadas.
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { ANON, SERVICE, URL_BASE, resetThrottle, signIn, sql } from './support.mjs'

assert.ok(ANON, 'defina SUPABASE_ANON_KEY (a chave pública da stack local)')
assert.ok(SERVICE, 'defina SUPABASE_SERVICE_ROLE_KEY (só para criar as contas de teste)')

const NAME = 'INS02 Imagem'
const PW = 'Caminho2024'
const BUCKET = 'public-images'
const people = ['davi', 'gil', 'ana', 'caio'] // escolas; eventos; os dois; nenhum
const ids = Object.fromEntries(['pastor', ...people, 'schools', 'events', 'both'].map((who) => [who, randomUUID()]))
const tokens = {}
const fixture = (name) => readFileSync(new URL(`../fixtures/images/${name}`, import.meta.url))

async function account(who) {
  const res = await fetch(`${URL_BASE}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: ids[who], email: `${who}@ins02edge.com`, email_confirm: true }),
  })
  assert.equal(res.status, 200, await res.clone().text())
  sql(`SELECT private.write_password('${ids[who]}'::uuid, NULL, '${PW}', NULL);
       UPDATE public.members SET auth_user_id = id WHERE id = '${ids[who]}'`)
  const r = await signIn(`${who}@ins02edge.com`, PW)
  assert.equal(r.status, 200, r.text)
  tokens[who] = r.body.session.access_token
}

async function send(who, kind, bytes, { method = 'POST', headers = {} } = {}) {
  const res = await fetch(`${URL_BASE}/functions/v1/entity-image${kind === null ? '' : `?kind=${kind}`}`, {
    method,
    headers: { apikey: ANON, 'Content-Type': 'application/octet-stream', ...(who ? { Authorization: `Bearer ${tokens[who] ?? who}` } : {}), ...headers },
    body: method === 'POST' ? bytes : undefined,
  })
  return { status: res.status, body: await res.json() }
}
/** Envia e devolve o caminho. */
async function upload(who, kind, name = 'gps.jpg') {
  const r = await send(who, kind, fixture(name))
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return r.body.image.path
}
const fetchImage = (path) => fetch(`${URL_BASE}/storage/v1/object/public/${BUCKET}/${path}`)
async function rpc(who, name, args) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return { status: res.status, body: await res.json() }
}
const saveSchool = (who, image, id = null, name = `${NAME} ${randomUUID()}`) => rpc(who, 'save_school', {
  _id: id, _name: name, _description: null, _primary_color: '#112233', _secondary_color: '#445566', _lesson_titles: ['Um'], _prerequisite_ids: [],
  _image_path: image,
})
const saveEvent = (who, image) => rpc(who, 'save_church_event', {
  _id: null, _title: `${NAME} Evento`, _description: 'x', _starts_at: '2099-01-01T19:00', _ends_at: null, _location: null,
  _image_path: image, _receipt_prefix: null, _registration: { accepts_guests: true, prices: [{ amount: 0, until: null }] },
})
const registered = (path) => sql(`SELECT count(*) || ' ' || count(discarded_at) FROM private.uploaded_images WHERE path = '${path}'`)
const age = (path) => sql(`UPDATE private.uploaded_images SET created_at = now() - interval '25 hours' WHERE path = '${path}'`)
const stored = () => sql(`SELECT count(*) FROM storage.objects WHERE bucket_id = '${BUCKET}'`)
async function until(check) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.fail('não aconteceu em 5 s')
}

async function cleanup() {
  const paths = sql(`SELECT path FROM private.uploaded_images WHERE uploaded_by IN (SELECT id FROM public.members WHERE name LIKE '${NAME}%')`).split('\n').filter(Boolean)
  if (paths.length > 0) {
    await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: paths }),
    })
  }
  sql(`BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE name LIKE '${NAME}%';
DELETE FROM private.uploaded_images WHERE uploaded_by IN (SELECT id FROM gone);
DELETE FROM public.events WHERE entity_label LIKE '%${NAME}%' OR actor_label LIKE '${NAME}%' OR entity_id IN (SELECT id FROM gone);
DELETE FROM public.registration_prices WHERE settings_id IN (SELECT s.id FROM public.registration_settings s JOIN public.church_events e ON e.id = s.event_id WHERE e.title LIKE '${NAME}%');
DELETE FROM public.registration_settings WHERE event_id IN (SELECT id FROM public.church_events WHERE title LIKE '${NAME}%');
DELETE FROM public.church_events WHERE title LIKE '${NAME}%';
DELETE FROM public.school_lessons WHERE school_id IN (SELECT id FROM public.schools WHERE name LIKE '${NAME}%');
DELETE FROM public.schools WHERE name LIKE '${NAME}%';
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
  sql(readFileSync(new URL('../../storage/public-images.sql', import.meta.url), 'utf8'))
  await cleanup()
  const SCHOOLS = `'manage_schools'::public.permission_action, 'create_schools'`
  const EVENTS = `'manage_events'::public.permission_action, 'create_events'`
  sql(`BEGIN;
INSERT INTO public.roles (id, name) VALUES ('${ids.schools}', '${NAME} Escolas'), ('${ids.events}', '${NAME} Eventos'), ('${ids.both}', '${NAME} Tudo');
INSERT INTO public.role_permissions (role_id, permission)
  SELECT '${ids.schools}'::uuid, unnest(ARRAY[${SCHOOLS}]) UNION ALL SELECT '${ids.events}', unnest(ARRAY[${EVENTS}]) UNION ALL SELECT '${ids.both}', unnest(ARRAY[${SCHOOLS}, ${EVENTS}]);
INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, email) VALUES ('${ids.pastor}', '${NAME} Pastor', 'M', true, false, 'pastor@ins02edge.com');
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, email, role_id) VALUES
  ('${ids.davi}', '${NAME} Davi', 'M', '${ids.pastor}', true, 'davi@ins02edge.com', '${ids.schools}'),
  ('${ids.gil}', '${NAME} Gil', 'M', '${ids.pastor}', true, 'gil@ins02edge.com', '${ids.events}'),
  ('${ids.ana}', '${NAME} Ana', 'F', '${ids.pastor}', true, 'ana@ins02edge.com', '${ids.both}'),
  ('${ids.caio}', '${NAME} Caio', 'M', '${ids.pastor}', true, 'caio@ins02edge.com', public.default_role_id());
COMMIT;`)
  resetThrottle()
  for (const who of people) await account(who)
})
after(cleanup)

describe('envio (ESC-40, EVT-04)', () => {
  for (const [name, type] of [['gps.jpg', 'image/jpeg'], ['gps.png', 'image/png'], ['gps.webp', 'image/webp'], ['rotated.jpg', 'image/jpeg']]) {
    it(`${name}: guardada sem metadados e aberta sem login`, async () => {
      const r = await send('davi', 'school', fixture(name))
      assert.equal(r.status, 200, JSON.stringify(r.body))
      const { path, width, height } = r.body.image
      assert.deepEqual([width, height], [1280, 720])
      assert.match(path, /^schools\/[0-9a-f-]{36}\.(jpg|png|webp)$/)
      assert.equal(registered(path), '1 0')
      const res = await fetchImage(path)
      assert.deepEqual([res.status, res.headers.get('content-type')], [200, type])
      assert.match(res.headers.get('cache-control'), /max-age=31536000/)
      const bytes = Buffer.from(await res.arrayBuffer()).toString('latin1')
      assert.ok(fixture(name).toString('latin1').includes('Secret'), 'a original tem')
      assert.doesNotMatch(bytes, /Secret|GPS/)
    })
  }
  it('a de evento vai para a pasta dos eventos', async () => assert.match(await upload('gil', 'event'), /^events\//))
})

describe('recusas: nada é guardado', () => {
  const refuse = async (bytes, status, code, extra = {}) => {
    const before = [stored(), sql('SELECT count(*) FROM private.uploaded_images')]
    const r = await send('davi', 'school', bytes)
    assert.deepEqual([r.status, r.body.code], [status, code], JSON.stringify(r.body))
    for (const [key, value] of Object.entries(extra)) assert.equal(r.body[key], value)
    assert.deepEqual([stored(), sql('SELECT count(*) FROM private.uploaded_images')], before)
  }
  /** Um PNG com as medidas dadas (o servidor lê as do cabeçalho). */
  const png = (width, height) => {
    const bytes = Buffer.from(fixture('gps.png'))
    bytes.writeUInt32BE(width, 16)
    bytes.writeUInt32BE(height, 20)
    return bytes
  }
  it('tipo falso', () => refuse(Buffer.from('<!doctype html><script>alert(1)</script>'), 422, 'image_type'))
  it('GIF', () => refuse(Buffer.from('GIF89a' + '\0'.repeat(50)), 422, 'image_type'))
  it('vazia', () => refuse(Buffer.alloc(0), 422, 'image_type'))
  it('cortada', () => refuse(fixture('gps.jpg').subarray(0, 4000), 422, 'image_type'))
  it('quadrada', () => refuse(fixture('square.jpg'), 422, 'image_ratio',
    { width: 1000, height: 1000, error: 'A imagem precisa ter proporção 16:9. A sua tem 1000×1000.' }))
  it('15:9', () => refuse(png(1350, 810), 422, 'image_ratio'))
  it('pequena', () => refuse(png(1264, 711), 422, 'image_too_small', { error: 'A imagem precisa ter no mínimo 1280×720. A sua tem 1264×711.' }))
  it('acima de 2 MB', () => refuse(Buffer.concat([fixture('gps.jpg'), Buffer.alloc(2_097_152)]), 413, 'image_too_large'))
  it('o limite exato passa', async () => {
    // Enchimento num bloco de comentário do JPEG, que a limpeza tira
    const jpeg = fixture('gps.jpg')
    const parts = [jpeg.subarray(0, 2)]
    let left = 2_097_152 - jpeg.length
    while (left > 0) {
      const size = left > 65_537 + 4 ? 65_537 : left
      const block = Buffer.alloc(size)
      block.writeUInt16BE(0xfffe, 0)
      block.writeUInt16BE(size - 2, 2)
      parts.push(block)
      left -= size
    }
    const full = Buffer.concat([...parts, jpeg.subarray(2)])
    assert.equal(full.length, 2_097_152)
    const r = await send('davi', 'school', full)
    assert.equal(r.status, 200, JSON.stringify(r.body))
  })
  it('sem o tipo, tipo desconhecido e método', async () => {
    assert.deepEqual([(await send('davi', null, fixture('gps.jpg'))).status, (await send('davi', 'class', fixture('gps.jpg'))).status], [400, 400])
    assert.equal((await send('davi', 'school', null, { method: 'GET' })).status, 405)
  })
})

describe('permissão', () => {
  it('sem sessão e com a chave pública no lugar dela', async () => {
    for (const who of [null, ANON, 'x.y.z']) {
      const r = await send(who, 'school', fixture('gps.jpg'))
      assert.deepEqual([r.status, r.body.code], [401, 'unauthenticated'])
    }
  })
  it('só quem gerencia escolas envia a de escola, e eventos, a de evento', async () => {
    for (const [who, kind] of [['caio', 'school'], ['caio', 'event'], ['gil', 'school'], ['davi', 'event']]) {
      const r = await send(who, kind, fixture('gps.jpg'))
      assert.deepEqual([r.status, r.body.code], [403, 'forbidden'], `${who} ${kind}`)
    }
  })
  it('a permissão vem antes de ler o arquivo', async () => {
    assert.equal((await send('caio', 'school', Buffer.alloc(3_000_000))).status, 403)
  })
  it('conta com a senha a trocar: o código do portão', async () => {
    sql(`UPDATE private.account_passwords SET must_change = true, must_change_reason = 'initial', must_change_since = now() WHERE auth_user_id = '${ids.ana}'`)
    try {
      const r = await send('ana', 'school', fixture('gps.jpg'))
      assert.deepEqual([r.status, r.body.code], [403, 'password_change_required'])
    } finally {
      sql(`UPDATE private.account_passwords SET must_change = false, must_change_reason = NULL, must_change_since = NULL WHERE auth_user_id = '${ids.ana}'`)
    }
  })
  it('pelo Storage, ninguém lista, grava, troca nem apaga', async () => {
    const path = await upload('davi', 'school')
    for (const bearer of [ANON, tokens.davi]) {
      const headers = { apikey: ANON, Authorization: `Bearer ${bearer}` }
      const list = await fetch(`${URL_BASE}/storage/v1/object/list/${BUCKET}`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: 'schools', limit: 100 }),
      })
      const listed = await list.json()
      assert.ok(!Array.isArray(listed) || listed.length === 0, 'não lista')
      for (const method of ['POST', 'PUT']) {
        const target = method === 'POST' ? `schools/${randomUUID()}.jpg` : path
        const res = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${target}`, { method, headers: { ...headers, 'Content-Type': 'image/jpeg' }, body: fixture('gps.jpg') })
        await res.text()
        assert.ok(res.status >= 400, `${method}: ${res.status}`)
      }
      await (await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${path}`, { method: 'DELETE', headers })).text()
    }
    const res = await fetchImage(path)
    await res.arrayBuffer()
    assert.equal(res.status, 200, 'continua lá')
  })
})

describe('usar a imagem e a limpeza das órfãs', () => {
  it('só quem enviou usa; a que já está em uso serve para outro evento', async () => {
    const path = await upload('gil', 'event')
    const other = await saveEvent('ana', path)
    assert.deepEqual([other.status, JSON.parse(other.body.details).code], [400, 'image_not_found'])
    assert.equal((await saveEvent('gil', path)).status, 200)
    assert.equal((await saveEvent('ana', path)).status, 200, 'o duplicado')
  })
  it('a de evento não serve para escola', async () => {
    const r = await saveSchool('ana', await upload('ana', 'event'))
    assert.equal(r.body.code, '23514')
  })
  it('só a órfã de mais de 24 horas sai, no envio seguinte', async () => {
    const [used, orphan, recent] = [await upload('ana', 'school'), await upload('ana', 'school'), await upload('ana', 'school')]
    const school = await saveSchool('ana', used)
    assert.equal(school.status, 200, JSON.stringify(school.body))
    age(used)
    age(orphan)
    await upload('ana', 'school')
    await until(() => registered(orphan) === '0 0')
    for (const [path, status] of [[used, 200], [recent, 200]]) {
      const res = await fetchImage(path)
      await res.arrayBuffer()
      assert.equal(res.status, status)
    }
    assert.equal(sql(`SELECT count(*) FROM storage.objects WHERE bucket_id = '${BUCKET}' AND name = '${orphan}'`), '0')
    const late = await saveSchool('ana', orphan)
    assert.equal(JSON.parse(late.body.details).code, 'image_not_found')
    // A trocada também vira órfã
    assert.equal((await saveSchool('ana', recent, school.body, `${NAME} Trocada`)).status, 200)
    await upload('ana', 'school')
    await until(() => registered(used) === '0 0')
  })
  it('limpeza interrompida depois da marca: a próxima continua', async () => {
    const path = await upload('ana', 'event')
    sql(`UPDATE private.uploaded_images SET created_at = now() - interval '25 hours', discarded_at = now() - interval '1 hour' WHERE path = '${path}'`)
    assert.equal(JSON.parse((await saveEvent('ana', path)).body.details).code, 'image_not_found')
    await upload('ana', 'event')
    await until(() => registered(path) === '0 0')
    assert.equal(sql(`SELECT count(*) FROM storage.objects WHERE bucket_id = '${BUCKET}' AND name = '${path}'`), '0')
  })
})

it('nada da imagem nem da sessão nos logs', { skip: !process.env.EDGE_LOGS_CMD && 'sem EDGE_LOGS_CMD' }, async () => {
  await new Promise((resolve) => setTimeout(resolve, 500))
  const log = execSync(`${process.env.EDGE_LOGS_CMD} 2>&1`, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const lines = log.split('\n').filter((line) => line.includes('"fn":"entity-image"'))
  assert.ok(lines.length > 20, 'os logs desta execução')
  for (const line of lines) {
    assert.deepEqual(Object.keys(JSON.parse(line.slice(line.indexOf('{')))).filter((key) => !['fn', 'result', 'ms', 'code'].includes(key)), [], line)
  }
  assert.doesNotMatch(log, /entity-image: falha/)
  assert.ok(Object.values(tokens).every((token) => !log.includes(token)))
  assert.doesNotMatch(log, /(schools|events)\/[0-9a-f-]{36}/)
})
