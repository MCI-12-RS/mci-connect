-- ESC.01 (QA): complementa os esc01_01 a 05. Matriz RPC x função (cada permissão isolada e a
-- Administrador), tabelas sem acesso direto, colunas nulas por papel, limites de data, ESC-04, ESC-05,
-- ESC-12, ESC-26, ESC-32, ESC-33 (pelas RPCs delete_member e restore_member) e ESC-37.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci).
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT * FROM no_plan();

-- Ids fixos: m = membros (e contas, com o mesmo id), x = registros de Escolas.
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c5c01000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE TEMP TABLE ids (k text PRIMARY KEY, v uuid);
CREATE FUNCTION pg_temp.x(_k text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT v FROM ids WHERE k = _k $$;

-- Executa _sql (um SELECT de um valor) como o membro _n, pela API. Devolve { "ok": valor } ou
-- { state, msg, code, field, items }. Nulo em _n: anon.
CREATE FUNCTION pg_temp.api(_n int, _sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _out text; _state text; _detail text; _msg text; _d jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN _n IS NULL THEN '{"role": "anon"}' ELSE
    json_build_object('sub', pg_temp.m(_n), 'role', 'authenticated', 'session_id', pg_temp.m(_n))::text END, true);
  EXECUTE 'SET LOCAL ROLE ' || CASE WHEN _n IS NULL THEN 'anon' ELSE 'authenticated' END;
  BEGIN
    EXECUTE _sql INTO _out;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN jsonb_build_object('ok', _out);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL, _msg = MESSAGE_TEXT;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    _d := CASE WHEN _detail LIKE '{%' THEN _detail::jsonb ELSE '{}' END;
    RETURN jsonb_build_object('state', _state, 'msg', _msg, 'code', _d -> 'code', 'field', _d -> 'field', 'items', _d -> 'items');
  END;
END $$;
-- O resultado curto: "ok", o SQLSTATE, ou "code/field" da recusa (nos lotes, os códigos dos itens).
CREATE FUNCTION pg_temp.res(_n int, _sql text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN 'ok'
              WHEN r ->> 'code' = 'batch_refused' THEN
                'batch/' || (r ->> 'field') || ':' || (SELECT string_agg(i ->> 'code', ',' ORDER BY i ->> 'name', i ->> 'code') FROM jsonb_array_elements(r -> 'items') i)
              WHEN r ->> 'code' IS NOT NULL THEN (r ->> 'code') || coalesce('/' || (r ->> 'field'), '')
              ELSE r ->> 'state' END
    FROM pg_temp.api(_n, _sql) r $$;
-- Guarda em ids o uuid devolvido.
CREATE FUNCTION pg_temp.keep(_k text, _n int, _sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _r jsonb := pg_temp.api(_n, _sql);
BEGIN
  IF NOT _r ? 'ok' THEN RETURN _r::text; END IF;
  INSERT INTO ids VALUES (_k, (_r ->> 'ok')::uuid) ON CONFLICT (k) DO UPDATE SET v = excluded.v;
  RETURN 'ok';
END $$;
CREATE FUNCTION pg_temp.role(_name text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.roles WHERE name = _name $$;

-- ---------------------------------------------------------------------------
-- Massa
--  1 Samuel (pastor, sem função)            2 Gisele (Diretor de escolas: a gestora)
--  3 Davi (Líder, professor)                4 Bruno (Membro, de Lia)      5 Carla (Membro, de Davi)
--  6 Lia (Líder)                            7 Nina (Professor, sem turma) 8 Edu (só "Gerenciar Escolas")
--  9 Ivo (Membro, inativo)                 10 Ester (Membro, excluída)   11 Olga (Membro, de Lia)
-- 12 Cris (só "Criar Escolas")             13 Hugo (Membro, de Davi)
-- ---------------------------------------------------------------------------
INSERT INTO public.roles (id, name) VALUES ('b5c01000-0000-0000-0000-000000000008', 'Esc só gerencia'),
                                           ('b5c01000-0000-0000-0000-000000000012', 'Esc só cria');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  ('b5c01000-0000-0000-0000-000000000008', 'manage_schools'), ('b5c01000-0000-0000-0000-000000000012', 'create_schools');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, is_active, mobile_whatsapp, role_id)
SELECT pg_temp.m(p.n), p.name, p.gender, p.n = 1, pg_temp.m(p.leader), p.n <> 1, p.n <> 9, '5192038' || lpad(p.n::text, 4, '0'), p.role_id
  FROM (VALUES
    (1, 'Samuel Escola', 'M', NULL::int, pg_temp.role('Membro')), (2, 'Gisele Escola', 'F', 1, pg_temp.role('Diretor de escolas')),
    (3, 'Davi Escola', 'M', 1, pg_temp.role('Líder')), (6, 'Lia Escola', 'F', 1, pg_temp.role('Líder')),
    (4, 'Bruno Escola', 'M', 6, pg_temp.role('Membro')), (5, 'Carla Escola', 'F', 3, pg_temp.role('Membro')),
    (7, 'Nina Escola', 'F', 1, pg_temp.role('Professor')), (8, 'Edu Escola', 'M', 1, 'b5c01000-0000-0000-0000-000000000008'),
    (9, 'Ivo Escola', 'M', 6, pg_temp.role('Membro')), (10, 'Ester Escola', 'F', 6, pg_temp.role('Membro')),
    (11, 'Olga Escola', 'F', 6, pg_temp.role('Membro')), (12, 'Cris Escola', 'F', 1, 'b5c01000-0000-0000-0000-000000000012'),
    (13, 'Hugo Escola', 'M', 3, pg_temp.role('Membro'))
  ) p (n, name, gender, leader, role_id)
 ORDER BY p.leader NULLS FIRST, p.n;
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'esc01-' || n || '@teste.invalid', now() FROM generate_series(1, 13) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(1, 13) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(1, 13) n);
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(10);

-- Atalhos das RPCs (rodam como a gestora).
CREATE FUNCTION pg_temp.school(_id text, _name text, _lessons text DEFAULT '{NULL}', _req text DEFAULT '{}') RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_school(%L, %L, NULL, NULL, NULL, %L, %L)', _id, _name, _lessons, _req) $$;
CREATE FUNCTION pg_temp.class(_id text, _school uuid, _name text, _teachers text, _start date DEFAULT '2026-01-04', _end date DEFAULT '2026-12-20')
RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_school_class(%L, %L, %L, %L, %L, NULL, NULL, NULL, NULL, %L)', _id, _school, _name, _start, _end, _teachers) $$;
CREATE FUNCTION pg_temp.ms(VARIADIC _n int[]) RETURNS text LANGUAGE sql AS
$$ SELECT coalesce(array_agg(pg_temp.m(n)), '{}')::text FROM unnest(_n) n $$;
CREATE FUNCTION pg_temp.enr(_class text, _n int) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT id FROM public.school_enrollments WHERE class_id = pg_temp.x(_class) AND member_id = pg_temp.m(_n) AND deleted_at IS NULL $$;
CREATE FUNCTION pg_temp.les(_class text, _p int) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT id FROM public.school_class_lessons WHERE class_id = pg_temp.x(_class) AND position = _p $$;
CREATE FUNCTION pg_temp.status(_class text, _n int, _s text, _reason text DEFAULT NULL) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.set_enrollment_status(%L, %L, %L, %L)', pg_temp.x(_class), ARRAY[pg_temp.enr(_class, _n)], _s, _reason) $$;
CREATE FUNCTION pg_temp.att(_class text, _p int, _n int, _s text, _j text DEFAULT NULL) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_attendance(%L, %L)', pg_temp.les(_class, _p),
     jsonb_build_array(jsonb_build_object('enrollment_id', pg_temp.enr(_class, _n), 'status', _s, 'justification', _j))) $$;
CREATE FUNCTION pg_temp.cert(_school text, _n int) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT mc.source || ' ' || mc.completed_on || coalesce(' ' || c.name, '') FROM public.member_certifications mc
     LEFT JOIN public.school_enrollments e ON e.id = mc.enrollment_id LEFT JOIN public.school_classes c ON c.id = e.class_id
    WHERE mc.school_id = pg_temp.x(_school) AND mc.member_id = pg_temp.m(_n) AND mc.deleted_at IS NULL $$;

CREATE FUNCTION pg_temp.enroll(_class text, VARIADIC _n int[]) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.enroll_members(%L, %L)', pg_temp.x(_class), pg_temp.ms(VARIADIC _n)) $$;
CREATE FUNCTION pg_temp.grant_cert(_n int, _school text, _on date, _notes text DEFAULT NULL) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.grant_certification(%L, %L, %L, %L)', pg_temp.m(_n), pg_temp.x(_school), _on, _notes) $$;


CREATE FUNCTION pg_temp.row(_n int, _view text, _where text) RETURNS jsonb LANGUAGE sql AS
$$ SELECT coalesce((r ->> 'ok')::jsonb, CASE WHEN r ? 'state' THEN r END)
     FROM pg_temp.api(_n, format('SELECT to_jsonb(v) FROM public.%I v WHERE %s', _view, _where)) r $$;
CREATE FUNCTION pg_temp.count(_n int, _view text, _where text DEFAULT 'true') RETURNS text LANGUAGE sql AS
$$ SELECT pg_temp.api(_n, format('SELECT count(*) FROM public.%I WHERE %s', _view, _where)) ->> 'ok' $$;

-- 14 (só "Ver Escolas"), 15 ("Ver" + "Criar"), 16 ("Criar" + "Gerenciar"), 17 (Administrador)
INSERT INTO public.roles (id, name) VALUES ('b5c01000-0000-0000-0000-000000000014', 'Esc só vê'),
  ('b5c01000-0000-0000-0000-000000000015', 'Esc vê e cria'), ('b5c01000-0000-0000-0000-000000000016', 'Esc cria e gerencia');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  ('b5c01000-0000-0000-0000-000000000014', 'view_schools'),
  ('b5c01000-0000-0000-0000-000000000015', 'view_schools'), ('b5c01000-0000-0000-0000-000000000015', 'create_schools'),
  ('b5c01000-0000-0000-0000-000000000016', 'create_schools'), ('b5c01000-0000-0000-0000-000000000016', 'manage_schools');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, mobile_whatsapp, role_id)
SELECT pg_temp.m(p.n), p.name, 'M', false, pg_temp.m(1), true, '5192039' || lpad(p.n::text, 4, '0'), p.role_id
  FROM (VALUES (14, 'Vitor Escola', 'b5c01000-0000-0000-0000-000000000014'::uuid),
               (15, 'Vasco Escola', 'b5c01000-0000-0000-0000-000000000015'::uuid),
               (16, 'Caio Escola', 'b5c01000-0000-0000-0000-000000000016'::uuid),
               (17, 'Alda Escola', (SELECT id FROM public.roles WHERE is_system))) p (n, name, role_id);
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'esc01-' || n || '@teste.invalid', now() FROM generate_series(14, 17) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(14, 17) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(14, 17) n);

-- ===========================================================================
-- Matriz RPC x função (GER-02, ESC-28). Sem permissão: 42501 antes de qualquer validação.
-- ===========================================================================
CREATE TEMP TABLE rpc (name text, q text, needs_create boolean);
INSERT INTO rpc VALUES
  ('save_school (criar)', 'SELECT public.save_school(NULL, NULL, NULL, NULL, NULL, NULL, NULL)', true),
  ('save_school (editar)', format('SELECT public.save_school(%L, NULL, NULL, NULL, NULL, NULL, NULL)', gen_random_uuid()), false),
  ('set_school_active', 'SELECT public.set_school_active(NULL, NULL)', false),
  ('delete_school', 'SELECT public.delete_school(NULL)', true),
  ('save_school_class', 'SELECT public.save_school_class(NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)', false),
  ('save_class_lessons', 'SELECT public.save_class_lessons(NULL, NULL)', false),
  ('close_school_class', 'SELECT public.close_school_class(NULL)', false),
  ('reopen_school_class', 'SELECT public.reopen_school_class(NULL)', false),
  ('delete_school_class', 'SELECT public.delete_school_class(NULL)', false),
  ('enroll_members', 'SELECT public.enroll_members(NULL, NULL)', false),
  ('remove_enrollment', 'SELECT public.remove_enrollment(NULL)', false),
  ('set_enrollment_status', 'SELECT public.set_enrollment_status(NULL, NULL, NULL)', false),
  ('save_attendance', 'SELECT public.save_attendance(NULL, NULL)', false),
  ('grant_certification', 'SELECT public.grant_certification(NULL, NULL, NULL)', false),
  ('revoke_certification', 'SELECT public.revoke_certification(NULL)', false),
  ('person_options', 'SELECT member_id FROM public.person_options(NULL)', false);
CREATE TEMP TABLE persona (n int, label text, manages boolean, creates boolean);
INSERT INTO persona VALUES
  (NULL, 'anon', false, false), (14, 'só Ver', false, false), (12, 'só Criar', false, true), (8, 'só Gerenciar', true, false),
  (15, 'Ver e Criar', false, true), (16, 'Criar e Gerenciar', true, true), (17, 'Administrador', true, true),
  (2, 'Diretor de escolas', true, true), (7, 'Professor', false, false), (6, 'Líder', false, false), (4, 'Membro', false, false);
SELECT is(pg_temp.res(p.n, r.q) = '42501', NOT (p.manages AND (p.creates OR NOT r.needs_create)),
          format('matriz: %s / %s', p.label, r.name))
  FROM persona p CROSS JOIN rpc r ORDER BY p.n NULLS FIRST, r.name;
SELECT is(pg_temp.count(14, 'schools_view'), '0', 'só "Ver Escolas": lê o catálogo (vazio)');

-- ===========================================================================
-- Tabelas: sem acesso direto (DT-EE-01), nem para a Administrador
-- ===========================================================================
SELECT is(pg_temp.res(n, format(s.q, t)), '42501', format('%s: %s em %s', coalesce(n::text, 'anon'), s.op, t))
  FROM (VALUES (NULL::int), (17)) p (n),
       unnest(ARRAY['schools', 'school_lessons', 'school_prerequisites', 'school_classes', 'school_class_teachers',
                    'school_class_lessons', 'school_enrollments', 'school_attendance', 'member_certifications']) t,
       (VALUES ('SELECT', 'SELECT count(*) FROM public.%I'), ('INSERT', 'INSERT INTO public.%I DEFAULT VALUES RETURNING 1'),
               ('DELETE', 'DELETE FROM public.%I RETURNING 1')) s (op, q);

-- ===========================================================================
-- ESC-37: cores
-- ===========================================================================
CREATE FUNCTION pg_temp.color(_id text, _p text, _s text) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_school(%L, %L, NULL, %L, %L, %L, NULL)', _id, 'Cores', _p, _s, '{NULL}') $$;
SELECT is(pg_temp.res(17, pg_temp.color(NULL, c, NULL)), 'color_invalid/primary_color', 'ESC-37: primária ' || c)
  FROM unnest(ARRAY['00ab82', '#0a8', '#00ab82ff', 'verde']) c;
SELECT is(pg_temp.res(17, pg_temp.color(NULL, NULL, c)), 'color_invalid/secondary_color', 'ESC-37: secundária ' || c)
  FROM unnest(ARRAY['00ab82', '#0a8', '#00ab82ff']) c;
SELECT is(pg_temp.api(17, pg_temp.color(NULL, '00ab82', NULL)) ->> 'msg', 'Informe a cor no formato #RRGGBB.', 'ESC-37: a mensagem');
SELECT is(pg_temp.keep('K', 17, pg_temp.color(NULL, '#00AB82', '#101010')), 'ok', 'as duas cores');
SELECT is(pg_temp.res(17, pg_temp.color(pg_temp.x('K')::text, '#00ab82', NULL)), 'ok', 'limpa a secundária');
SELECT is((SELECT row(primary_color, secondary_color)::text FROM public.schools WHERE id = pg_temp.x('K')), '(#00ab82,)', 'ESC-37: a primária não muda');

-- ===========================================================================
-- Limites de data (ESC-07, ESC-08, ESC-17, ESC-27)
-- ===========================================================================
SELECT is(pg_temp.keep('A', 2, pg_temp.school(NULL, 'Escola A', '{a1,a2}')), 'ok', 'escola A');
SELECT is(pg_temp.keep('D', 2, pg_temp.class(NULL, pg_temp.x('A'), 'Um dia', pg_temp.ms(3), public.sp_today(), public.sp_today())), 'ok', 'ESC-07: início e fim no mesmo dia');
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('D'), jsonb_build_array(
  jsonb_build_object('id', pg_temp.les('D', 1), 'lesson_date', public.sp_today()),
  jsonb_build_object('id', pg_temp.les('D', 2), 'lesson_date', public.sp_today())))), 'ok', 'ESC-08: nos limites do período');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('D'), pg_temp.ms(5))), 'ok', 'Carla');
SELECT is(pg_temp.res(3, pg_temp.att('D', 1, 5, 'present')), 'ok', 'ESC-17: aula com a data de hoje já recebe chamada');
SELECT is(pg_temp.keep('H', 2, pg_temp.class(NULL, pg_temp.x('A'), 'Hoje', pg_temp.ms(3), public.sp_today() - 10, public.sp_today() + 10)), 'ok', 'turma em curso');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('H'), pg_temp.ms(4))), 'ok', 'Bruno');
SELECT is(pg_temp.res(3, pg_temp.att('H', 1, 4, 'present')), 'ok', 'chamada sem data');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('H')::text, pg_temp.x('A'), 'Hoje', pg_temp.ms(3), public.sp_today(), public.sp_today() + 10)), 'ok', 'ESC-17: o início pode vir até hoje');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, %L)', pg_temp.m(13), pg_temp.x('A'), public.sp_today())), 'ok', 'ESC-27: conclusão hoje');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, %L)', pg_temp.m(12), pg_temp.x('A'), '1900-01-01')), 'ok', 'limite antigo aceito');

-- ===========================================================================
-- ESC-05 (escola inativa) e ESC-12 (inativo no meio da turma)
-- ===========================================================================
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, false)', pg_temp.x('A'))), 'ok', 'desativa A');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('H'), pg_temp.ms(11))), 'ok', 'ESC-05: a turma existente ainda matricula');
SELECT is(pg_temp.res(3, pg_temp.att('H', 2, 11, 'present')), 'ok', 'ESC-05: e recebe chamada');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'')', pg_temp.m(6), pg_temp.x('A'))), 'ok', 'ESC-05: concessão manual continua');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'Nova', pg_temp.ms(3))), 'school_inactive/school_id', 'ESC-05: turma nova não');
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, true)', pg_temp.x('A'))), 'ok', 'reativa A');
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(11);
SELECT is(pg_temp.res(3, pg_temp.att('H', 1, 11, 'absent')), 'ok', 'ESC-12: inativo continua na chamada');
SELECT is(pg_temp.res(2, pg_temp.status('H', 11, 'failed', 'Desistiu')), 'ok', 'ESC-12, ESC-19: e recebe situação');
UPDATE public.members SET is_active = true WHERE id = pg_temp.m(11);

-- ===========================================================================
-- ESC-04: certificação excluída não conta; pré-requisito novo não desfaz matrícula
-- ===========================================================================
SELECT is(pg_temp.keep('P', 2, pg_temp.school(NULL, 'Escola Pre', '{p1}')), 'ok', 'pré');
SELECT is(pg_temp.keep('N2', 2, pg_temp.school(NULL, 'Escola Nivel 2', '{n1}', ARRAY[pg_temp.x('P')]::text)), 'ok', 'nível 2');
SELECT is(pg_temp.keep('N2T', 2, pg_temp.class(NULL, pg_temp.x('N2'), 'N2', pg_temp.ms(3))), 'ok', 'turma do nível 2');
SELECT is(pg_temp.keep('CP', 2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'')', pg_temp.m(4), pg_temp.x('P'))), 'ok', 'Bruno tem a pré');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', pg_temp.x('CP'))), 'ok', 'revoga');
SELECT is(pg_temp.api(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('N2T'), pg_temp.ms(4))) ->> 'msg', 'Falta concluir: Escola Pre.', 'ESC-04: a excluída não conta');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'')', pg_temp.m(4), pg_temp.x('P'))), 'ok', 'concede de novo');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('N2T'), pg_temp.ms(4))), 'ok', 'entra no nível 2');
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.x('N2')::text, 'Escola Nivel 2', '{n1}', ARRAY[pg_temp.x('P'), pg_temp.x('A')]::text)), 'ok', 'nível 2 passa a exigir A');
SELECT ok(pg_temp.enr('N2T', 4) IS NOT NULL, 'ESC-04: a matrícula continua');

-- ===========================================================================
-- ESC-26: passa para a aprovada mais antiga, pela data
-- ===========================================================================
SELECT is(pg_temp.keep('R', 2, pg_temp.school(NULL, 'Escola R', '{r1}')), 'ok', 'R');
SELECT is(pg_temp.keep(k, 2, pg_temp.class(NULL, pg_temp.x('R'), k, pg_temp.ms(3))), 'ok', k) FROM unnest(ARRAY['R1', 'R2', 'R3']) k;
CREATE FUNCTION pg_temp.approve(_k text, _day date) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _r text;
BEGIN
  IF pg_temp.enr(_k, 5) IS NULL THEN
    _r := pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x(_k), pg_temp.ms(5)));
    IF _r <> 'ok' THEN RETURN _r; END IF;
  END IF;
  _r := pg_temp.res(2, pg_temp.status(_k, 5, 'approved'));
  UPDATE public.school_enrollments SET approved_on = _day WHERE id = pg_temp.enr(_k, 5);
  UPDATE public.member_certifications SET completed_on = _day WHERE enrollment_id = pg_temp.enr(_k, 5) AND deleted_at IS NULL;
  RETURN _r;
END $$;
SELECT is(pg_temp.approve('R1', '2027-03-10'), 'ok', 'aprovada na R1');
SELECT is(pg_temp.approve('R3', '2028-03-20'), 'ok', 'na R3, matriculada antes da R2');
SELECT is(pg_temp.approve('R2', '2027-09-15'), 'ok', 'na R2');
SELECT is(pg_temp.cert('R', 5), 'enrollment 2027-03-10 R1', 'ESC-24: a original');
SELECT is(pg_temp.res(2, pg_temp.status('R2', 5, 'failed')), 'ok', 'desfaz a que não é a origem');
SELECT is(pg_temp.cert('R', 5), 'enrollment 2027-03-10 R1', 'ESC-26: nada muda');
SELECT is(pg_temp.approve('R2', '2027-09-15'), 'ok', 'reaprova a R2');
SELECT is(pg_temp.res(2, pg_temp.status('R1', 5, 'in_progress')), 'ok', 'desfaz a origem');
SELECT is(pg_temp.cert('R', 5), 'enrollment 2027-09-15 R2', 'ESC-26: a mais antiga pela data, não pela criação');
SELECT is(pg_temp.res(2, pg_temp.status('R2', 5, 'failed')), 'ok', 'desfaz a R2');
SELECT is(pg_temp.cert('R', 5), 'enrollment 2028-03-20 R3', 'ESC-26: sobra a R3');
SELECT is((SELECT count(*)::int FROM public.member_certifications WHERE member_id = pg_temp.m(5) AND school_id = pg_temp.x('R')), 1, 'sempre a mesma linha');

-- ===========================================================================
-- Colunas nulas por papel (ESC-30 b, c, d)
-- ===========================================================================
SELECT is(pg_temp.row(4, 'school_enrollments_view', format('class_id = %L', pg_temp.x('H')))
            - ARRAY(SELECT jsonb_object_keys(pg_temp.row(4, 'school_enrollments_view', format('class_id = %L', pg_temp.x('H'))))
                    EXCEPT SELECT unnest(ARRAY['status_reason', 'status_changed_at', 'status_changed_by_name', 'member_certified_on',
                      'member_certification_source', 'is_certification_source', 'fallback_class_name', 'fallback_approved_on'])),
  '{"status_reason": null, "status_changed_at": null, "status_changed_by_name": null, "member_certified_on": null,
    "member_certification_source": null, "is_certification_source": null, "fallback_class_name": null, "fallback_approved_on": null}'::jsonb,
  'ESC-30 b: as colunas de equipe e de gestor nulas para o aluno');
-- A própria linha da gestora: nem motivo nem justificativa
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('H'), pg_temp.ms(2))), 'ok', 'a gestora vira aluna');
SELECT is(pg_temp.res(3, pg_temp.att('H', 1, 2, 'absent', 'Segredo')), 'ok', 'falta justificada dela');
SELECT is((SELECT row(r ->> 'justification', r ->> 'is_justified')::text FROM pg_temp.row(2, 'school_attendance_view', format('enrollment_id = %L', pg_temp.enr('H', 2))) r),
  '(,true)', 'ESC-30 b: nem a gestora vê a própria justificativa');
-- Professor de uma turma e aluno de outra: só a própria linha na outra
SELECT is(pg_temp.keep('W', 2, pg_temp.class(NULL, pg_temp.x('R'), 'W', pg_temp.ms(6))), 'ok', 'turma de Lia');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('W'), pg_temp.ms(3, 4))), 'ok', 'Davi e Bruno alunos');
SELECT is(pg_temp.res(2, pg_temp.status('W', 3, 'failed', 'Motivo de Davi')), 'ok', 'motivo');
SELECT is(pg_temp.count(3, 'school_enrollments_view', format('class_id = %L', pg_temp.x('W'))), '1', 'ESC-30 d: professor em outra turma não vê os colegas');
SELECT is(pg_temp.row(3, 'school_enrollments_view', format('class_id = %L', pg_temp.x('W'))) ->> 'status_reason', NULL, 'nem o próprio motivo');
SELECT is((SELECT row(r ->> 'viewer_role', r ->> 'students_count')::text FROM pg_temp.row(3, 'school_classes_view', format('id = %L', pg_temp.x('W'))) r), '(student,)', 'é só aluno nela');
-- Certificações: o próprio e o líder dele
CREATE FUNCTION pg_temp.nonnull(_row jsonb, _keys text[]) RETURNS text[] LANGUAGE sql AS
$$ SELECT coalesce(array_agg(k ORDER BY k), '{}') FROM unnest(_keys) k WHERE NOT (_row ? k) OR _row -> k <> 'null'::jsonb $$;
SELECT is(pg_temp.nonnull(pg_temp.row(n, 'member_certifications_view', format('member_id = %L AND school_id = %L', pg_temp.m(5), pg_temp.x('R'))),
  ARRAY['notes', 'granted_by_name', 'created_at', 'revoke_fallback_class_name', 'revoke_fallback_approved_on']), '{}'::text[],
  'ESC-30 c: só o gestor vê as colunas de gestão (' || n || ')') FROM unnest(ARRAY[5, 3]) n;
SELECT is(pg_temp.nonnull(pg_temp.row(3, 'member_certifications_view', format('member_id = %L AND school_id = %L', pg_temp.m(5), pg_temp.x('R'))),
  ARRAY['enrollment_id', 'class_id', 'class_name']), '{}'::text[], 'o líder não vê a turma de origem');
SELECT is(pg_temp.count(6, 'member_certifications_view', format('member_id = %L', pg_temp.m(5))), '0', 'ESC-30 c: líder de outro ministério não vê');
SELECT is(pg_temp.count(14, 'school_enrollments_view'), '0', 'só "Ver Escolas": nenhum aluno');
SELECT is(pg_temp.count(14, 'school_attendance_view'), '0', 'nenhuma presença');
SELECT is(pg_temp.count(14, 'school_classes_view'), '0', 'nenhuma turma nesta fase');

-- ===========================================================================
-- ESC-32: escola só com turma encerrada também não é excluída
-- ===========================================================================
SELECT is(pg_temp.keep('E', 2, pg_temp.school(NULL, 'Escola E', '{e1}')), 'ok', 'E');
SELECT is(pg_temp.keep('E1', 2, pg_temp.class(NULL, pg_temp.x('E'), 'E1', pg_temp.ms(3))), 'ok', 'turma');
SELECT is(pg_temp.res(2, format('SELECT public.close_school_class(%L)', pg_temp.x('E1'))), 'ok', 'encerrada sem alunos');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('E'))), 'school_has_classes', 'ESC-32: turma encerrada conta');

-- ===========================================================================
-- ESC-33: excluir e restaurar pelas RPCs de membro
-- ===========================================================================
SELECT is(pg_temp.api(2, format('SELECT certifications_count FROM public.schools_view WHERE id = %L', pg_temp.x('R'))) ->> 'ok', '1', 'uma certificação');
SELECT is(pg_temp.res(17, format('SELECT public.delete_member(%L)', pg_temp.m(5))), 'ok', 'delete_member: a aluna');
SELECT is(pg_temp.count(2, 'school_enrollments_view', format('member_id = %L', pg_temp.m(5))), '0', 'matrículas somem');
SELECT is(pg_temp.count(2, 'school_attendance_view', format('member_id = %L', pg_temp.m(5))), '0', 'presenças somem');
SELECT is(pg_temp.count(2, 'member_certifications_view', format('member_id = %L', pg_temp.m(5))), '0', 'certificações somem');
SELECT is(pg_temp.api(2, format('SELECT certifications_count FROM public.schools_view WHERE id = %L', pg_temp.x('R'))) ->> 'ok', '0', 'e não contam');
SELECT is(pg_temp.res(17, format('SELECT public.restore_member(%L)', pg_temp.m(5))), 'ok', 'restore_member');
SELECT is(pg_temp.count(2, 'school_attendance_view', format('member_id = %L', pg_temp.m(5))), '1', 'ESC-33: a presença volta');
SELECT is(pg_temp.cert('R', 5), 'enrollment 2028-03-20 R3', 'ESC-33: a certificação volta');
SELECT is(pg_temp.count(2, 'member_certifications_view', format('member_id = %L', pg_temp.m(5))), '1', 'visível de novo');
SELECT is(pg_temp.res(17, format('SELECT public.delete_member(%L)', pg_temp.m(6))), 'batch/none', 'controle') WHERE false;
UPDATE public.members SET leader_id = pg_temp.m(1) WHERE leader_id = pg_temp.m(3);
SELECT is(pg_temp.res(17, format('SELECT public.delete_member(%L)', pg_temp.m(3))), 'ok', 'delete_member: o professor');
SELECT is(pg_temp.res(3, pg_temp.att('H', 2, 4, 'present')), 'session_ended', 'ESC-33: o professor excluído não lança mais (42501 do portão)');
SELECT is(pg_temp.api(2, format('SELECT cardinality(teacher_ids) FROM public.school_classes_view WHERE id = %L', pg_temp.x('H'))) ->> 'ok', '0', 'e some dos professores');

SELECT * FROM finish();
ROLLBACK;
