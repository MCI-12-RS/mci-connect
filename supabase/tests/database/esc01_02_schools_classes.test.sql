-- ESC.01: escolas e turmas (ESC-01 a ESC-10, ESC-32, ESC-33, ESC-36, ESC-37; GER-02).
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci), DT-EE-01, DT-EE-02. Cobre cada recusa de save_school,
-- set_school_active, delete_school, save_school_class, save_class_lessons, close_school_class,
-- reopen_school_class e delete_school_class, com o código e o campo, e a permissão de cada uma.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(176);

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

-- ===========================================================================
-- Permissões (GER-02, ESC-28)
-- ===========================================================================
SELECT is(pg_temp.res(NULL, pg_temp.school(NULL, 'X')), '42501', 'anon não chama save_school');
SELECT is(pg_temp.res(n, pg_temp.school(NULL, '')), '42501', 'criar escola: 42501 antes da validação para ' || n)
  FROM unnest(ARRAY[3, 4, 7, 8, 12]) n;
SELECT is(pg_temp.res(n, q), '42501', 'sem Gerenciar Escolas (' || n || '): ' || split_part(q, '(', 1))
  FROM unnest(ARRAY[3, 4, 7, 12]) n, unnest(ARRAY[
    pg_temp.school(pg_temp.m(99)::text, 'X'), 'SELECT public.set_school_active(NULL, NULL)', 'SELECT public.delete_school(NULL)',
    pg_temp.class(NULL, NULL, NULL, '{}'), 'SELECT public.save_class_lessons(NULL, NULL)', 'SELECT public.close_school_class(NULL)',
    'SELECT public.reopen_school_class(NULL)', 'SELECT public.delete_school_class(NULL)', 'SELECT public.enroll_members(NULL, NULL)',
    'SELECT public.remove_enrollment(NULL)', 'SELECT public.set_enrollment_status(NULL, NULL, NULL)',
    'SELECT public.grant_certification(NULL, NULL, NULL)', 'SELECT public.revoke_certification(NULL)',
    'SELECT member_id FROM public.person_options(NULL)']) q;
SELECT is(pg_temp.res(8, 'SELECT public.delete_school(NULL)'), '42501', 'excluir escola: Gerenciar sem Criar não basta');

-- ===========================================================================
-- Escolas
-- ===========================================================================
SELECT is(pg_temp.keep('A', 2, format('SELECT public.save_school(NULL, %L, %L, %L, %L, %L, NULL)',
  E'  Universidade da Vida \n', '   ', ' #AABBCC ', '', '{" Aula um ",NULL,"  "}')), 'ok', 'cria a escola');
SELECT is((SELECT row(name, description, primary_color, secondary_color, is_active)::text FROM public.schools WHERE id = pg_temp.x('A')),
  '("Universidade da Vida",,#aabbcc,,t)', 'ESC-01, ESC-37: textos sem espaços nas pontas, vazio nulo, cor em minúsculas');
SELECT is((SELECT array_agg(coalesce(title, '-') ORDER BY position) FROM public.school_lessons WHERE school_id = pg_temp.x('A')),
  ARRAY['Aula um', '-', '-'], 'ESC-03: aulas de 1 a X, com título opcional');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, E' \t')), 'school_name_required/name', 'nome obrigatório');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, repeat('a', 121))), 'text_too_long/name', 'nome longo');
SELECT is(pg_temp.res(2, format('SELECT public.save_school(NULL, ''N'', %L, NULL, NULL, ''{a}'', NULL)', repeat('a', 2001))), 'text_too_long/description', 'descrição longa');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'N', ARRAY[repeat('a', 201)]::text)), 'text_too_long/lessons', 'título longo');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'N', '{}')), 'lesson_required/lessons', 'ESC-01: pelo menos 1 aula');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'N', array_fill('a'::text, ARRAY[101])::text)), 'too_many_lessons/lessons', 'até 100 aulas');
SELECT is(pg_temp.res(2, 'SELECT public.save_school(NULL, ''N'', NULL, ''vermelho'', NULL, ''{a}'', NULL)'), 'color_invalid/primary_color', 'ESC-37: cor primária');
SELECT is(pg_temp.res(2, 'SELECT public.save_school(NULL, ''N'', NULL, NULL, ''#12345'', ''{a}'', NULL)'), 'color_invalid/secondary_color', 'ESC-37: cor secundária');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, ' UNIVERSIDADE dá vida')), 'school_name_taken/name', 'ESC-02: nome repetido sem acento nem maiúscula');
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.m(99)::text, 'N')), 'school_not_found', 'editar a que não existe');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'N', '{a}', ARRAY[pg_temp.m(99)]::text)), 'prerequisite_not_found/prerequisites', 'pré-requisito que não existe');
SELECT is(pg_temp.keep('B', 2, pg_temp.school(NULL, 'Capacitação 1', '{b1,b2}', ARRAY[pg_temp.x('A'), pg_temp.x('A')]::text)), 'ok', 'com pré-requisito (repetido vale um)');
SELECT is(pg_temp.keep('C', 2, pg_temp.school(NULL, 'Capacitação 2', '{c1}', ARRAY[pg_temp.x('B')]::text)), 'ok', 'em cadeia');
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.x('A')::text, 'Universidade da Vida', '{a}', ARRAY[pg_temp.x('A')]::text)), 'prerequisite_self/prerequisites', 'ESC-04: ela mesma');
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.x('A')::text, 'Universidade da Vida', '{a}', ARRAY[pg_temp.x('C')]::text)), 'prerequisite_cycle/prerequisites', 'ESC-04: ciclo indireto');
SELECT is(pg_temp.res(8, pg_temp.school(pg_temp.x('C')::text, 'Capacitação 2', '{c1}', ARRAY[pg_temp.x('B')]::text)), 'ok', 'GER-02: Gerenciar sozinho edita');
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, NULL)', pg_temp.x('C'))), 'invalid_input/is_active', 'ativa nula');
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, true)', pg_temp.m(99))), 'school_not_found', 'ativar a que não existe');
SELECT is(pg_temp.res(8, format('SELECT public.set_school_active(%L, false)', pg_temp.x('C'))), 'ok', 'desativa');

-- ===========================================================================
-- Turmas
-- ===========================================================================
SELECT is(pg_temp.res(2, pg_temp.class(NULL, NULL, 'T', pg_temp.ms(3))), 'school_required/school_id', 'sem escola');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.m(99), 'T', pg_temp.ms(3))), 'school_not_found/school_id', 'escola que não existe');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('C'), 'T', pg_temp.ms(3))), 'school_inactive/school_id', 'ESC-05: escola inativa');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), ' ', pg_temp.ms(3))), 'class_name_required/name', 'sem nome');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), repeat('t', 61), pg_temp.ms(3))), 'text_too_long/name', 'nome longo');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(3), NULL)), 'period_required/start_date', 'ESC-07: sem início');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(3), '2026-01-01', NULL)), 'period_required/end_date', 'ESC-07: sem fim');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(3), '2026-01-01', 'infinity')), 'period_required/end_date', 'data infinita não vale');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(3), '2026-02-01', '2026-01-31')), 'period_invalid/end_date', 'ESC-07: fim antes');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', '{}')), 'teachers_required/teacher_ids', 'ESC-09: pelo menos um professor');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', (SELECT array_agg(gen_random_uuid())::text FROM generate_series(1, 101)))), 'too_many_teachers/teacher_ids', 'até 100 professores');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(3, 9, 10))), 'batch/teacher_ids:member_inactive,member_not_found', 'ESC-09: inativo e excluído');
SELECT is(pg_temp.api(2, pg_temp.class(NULL, pg_temp.x('A'), 'T', pg_temp.ms(9))) ->> 'msg', 'Este membro está inativo.', 'com um só, a mensagem dele');
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(NULL, %L, ''T'', ''2026-01-01'', ''2026-02-01'', ''Sabado'', NULL, NULL, NULL, %L)', pg_temp.x('A'), pg_temp.ms(3))), 'meeting_day_invalid/meeting_day', 'dia inválido');
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(NULL, %L, ''T'', ''2026-01-01'', ''2026-02-01'', NULL, ''24:00'', NULL, NULL, %L)', pg_temp.x('A'), pg_temp.ms(3))), 'meeting_time_invalid/meeting_time', '24:00 não vale');
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(NULL, %L, ''T'', ''2026-01-01'', ''2026-02-01'', NULL, NULL, %L, NULL, %L)', pg_temp.x('A'), repeat('l', 201), pg_temp.ms(3))), 'text_too_long/location', 'local longo');
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(NULL, %L, ''T'', ''2026-01-01'', ''2026-02-01'', NULL, NULL, NULL, %L, %L)', pg_temp.x('A'), repeat('m', 5001), pg_temp.ms(3))), 'text_too_long/materials', 'material longo');
SELECT is(pg_temp.keep('A1', 8, format('SELECT public.save_school_class(NULL, %L, '' 2026.1 '', ''2026-01-04'', ''2026-12-20'', ''Sábado'', ''19:30:45'', '' Sala 1 '', '' '', %L)', pg_temp.x('A'), pg_temp.ms(3))), 'ok', 'cria a turma');
SELECT is((SELECT row(name, meeting_day, meeting_time, location, materials)::text FROM public.school_classes WHERE id = pg_temp.x('A1')),
  '(2026.1,Sábado,19:30:00,"Sala 1",)', 'ESC-06, ESC-36: gravada, com horário sem segundos e sem material');
SELECT is((SELECT array_agg(position || coalesce(title, '-') || coalesce(lesson_date::text, '') ORDER BY position) FROM public.school_class_lessons WHERE class_id = pg_temp.x('A1')),
  ARRAY['1Aula um', '2-', '3-'], 'ESC-08: a cópia das aulas, sem datas');
SELECT is(pg_temp.res(2, pg_temp.class(NULL, pg_temp.x('A'), '2026.1', pg_temp.ms(3))), 'class_name_taken/name', 'ESC-06: nome repetido na escola');
SELECT is(pg_temp.keep('B1', 2, pg_temp.class(NULL, pg_temp.x('B'), '2026.1', pg_temp.ms(3, 6))), 'ok', 'o mesmo nome em outra escola');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.m(99)::text, pg_temp.x('A'), 'T', pg_temp.ms(3))), 'class_not_found', 'editar a que não existe');

-- A escola mudou: as turmas criadas ficam como estavam (ESC-03)
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.x('A')::text, 'Universidade da Vida', '{Nova,Aula um,Aula dois,Aula três}')), 'ok', 'aulas da escola reordenadas');
SELECT is((SELECT count(*)::int FROM public.school_class_lessons WHERE class_id = pg_temp.x('A1')), 3, 'ESC-03: a turma não muda');

-- Aulas da turma (ESC-08)
CREATE FUNCTION pg_temp.lessons(_d1 text, _d2 text DEFAULT NULL, _d3 text DEFAULT NULL) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('A1'), jsonb_build_array(
     jsonb_build_object('id', pg_temp.les('A1', 1), 'title', ' Um ', 'lesson_date', _d1),
     jsonb_build_object('id', pg_temp.les('A1', 2), 'title', '', 'lesson_date', _d2),
     jsonb_build_object('id', pg_temp.les('A1', 3), 'lesson_date', _d3))) $$;
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('A1'), j)), 'invalid_input/lessons', 'forma das aulas: ' || coalesce(j, 'nula'))
  FROM unnest(ARRAY[NULL, '{}', '[1]', '[{"id": 1}]', '[{"id": "x"}]', '[{"id": "c5c01000-0000-0000-0000-000000000001", "title": 1}]']) j;
SELECT is(pg_temp.res(2, pg_temp.lessons(d)), 'lesson_date_invalid/lessons', 'data da aula: ' || d) FROM unnest(ARRAY['2026-02-30', '01/02/2026', 'today', 'infinity']) d;
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('A1'), '[]')), 'lessons_count_changed/lessons', 'ESC-08: a quantidade é fixa');
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('A1'),
  (SELECT jsonb_agg(jsonb_build_object('id', pg_temp.les('A1', 1))) FROM generate_series(1, 3)))), 'lessons_count_changed/lessons', 'id repetido');
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.m(99), '[]')), 'class_not_found', 'turma que não existe');
SELECT is(pg_temp.res(2, pg_temp.lessons('2026-01-03', '2026-12-21', '2026-05-01')), 'batch/lessons:lesson_outside_period,lesson_outside_period', 'ESC-08: fora do período');
SELECT is(pg_temp.res(2, pg_temp.lessons('2026-02-01', '2026-02-01')), 'ok', 'ESC-08: duas aulas na mesma data');
SELECT is((SELECT array_agg(coalesce(title, '-') || coalesce(lesson_date::text, '') ORDER BY position) FROM public.school_class_lessons WHERE class_id = pg_temp.x('A1')),
  ARRAY['Um2026-02-01', '-2026-02-01', '-'], 'título e data gravados');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3), '2026-02-02')), 'lessons_outside_period/start_date', 'ESC-07: aula antes do novo início');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3), '2026-01-01', '2026-01-31')), 'lessons_outside_period/end_date', 'ESC-07: aula depois do novo fim');

-- Professores (ESC-09, ESC-33)
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), pg_temp.ms(4))), 'ok', 'Bruno é aluno');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3, 4))), 'batch/teacher_ids:student_of_class', 'ESC-09: aluno não vira professor');
SELECT is(pg_temp.api(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(4))) ->> 'msg', 'Este membro é aluno desta turma e não pode ser professor dela.', 'com a mensagem do spec');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3, 13))), 'ok', 'Hugo entra');
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(13);
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3, 13))), 'ok', 'quem ficou inativo continua professor');
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(13);
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3))), 'ok', 'salva sem o excluído');
SELECT is((SELECT count(*)::int FROM public.school_class_teachers WHERE class_id = pg_temp.x('A1')), 2, 'ESC-33: a ligação do excluído fica, para voltar com ele');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(6))), 'ok', 'troca Davi por Lia');
SELECT is((SELECT array_agg(member_id ORDER BY member_id) FROM public.school_class_teachers WHERE class_id = pg_temp.x('A1')), ARRAY[pg_temp.m(6), pg_temp.m(13)], 'Davi saiu');

-- Troca de escola (ESC-08)
SELECT is(pg_temp.keep('S', 2, pg_temp.class(NULL, pg_temp.x('A'), 'Troca', pg_temp.ms(3))), 'ok', 'turma sem alunos');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('S')::text, pg_temp.x('C'), 'Troca', pg_temp.ms(3))), 'school_inactive/school_id', 'ESC-05: não vai para a inativa');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('S')::text, pg_temp.x('B'), 'Troca', pg_temp.ms(3))), 'ok', 'troca');
SELECT is((SELECT array_agg(title ORDER BY position) FROM public.school_class_lessons WHERE class_id = pg_temp.x('S')), ARRAY['b1', 'b2'], 'ESC-08: a troca refaz as aulas');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('S')::text, pg_temp.x('A'), 'Troca', pg_temp.ms(3))), 'ok', 'e volta');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('S'), pg_temp.ms(5))), 'ok', 'Carla entra');
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.enr('S', 5))), 'ok', 'e sai');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('S')::text, pg_temp.x('B'), 'Troca', pg_temp.ms(3))), 'school_locked/school_id', 'ESC-08: o aluno removido conta');

-- Encerrar e reabrir (ESC-10)
SELECT is(pg_temp.res(2, format('SELECT public.close_school_class(%L)', pg_temp.m(99))), 'class_not_found', 'encerrar a que não existe');
SELECT is(pg_temp.res(2, format('SELECT public.reopen_school_class(%L)', pg_temp.m(99))), 'class_not_found', 'reabrir a que não existe');
SELECT is(pg_temp.res(2, format('SELECT public.close_school_class(%L)', pg_temp.x('A1'))), 'students_in_progress', 'ESC-10: aluno em andamento');
SELECT is(pg_temp.res(2, format('SELECT public.reopen_school_class(%L)', pg_temp.x('A1'))), 'class_not_closed', 'reabrir a aberta');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'approved')), 'ok', 'Bruno aprovado');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('A1'))), 'class_has_approved', 'ESC-32: turma com aprovado');
SELECT is(pg_temp.res(2, format('SELECT public.close_school_class(%L)', pg_temp.x('A1'))), 'ok', 'encerra');
SELECT ok((SELECT closed_at IS NOT NULL AND closed_by = pg_temp.m(2) FROM public.school_classes WHERE id = pg_temp.x('A1')), 'com quem encerrou');
SELECT is(pg_temp.res(2, q), 'class_closed', 'ESC-10: encerrada não muda: ' || split_part(q, '(', 1))
  FROM unnest(ARRAY[
    pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), '2026.1', pg_temp.ms(3)), pg_temp.lessons(NULL),
    format('SELECT public.close_school_class(%L)', pg_temp.x('A1')), format('SELECT public.delete_school_class(%L)', pg_temp.x('A1')),
    format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), pg_temp.ms(5)),
    format('SELECT public.remove_enrollment(%L)', pg_temp.enr('A1', 4)), pg_temp.status('A1', 4, 'failed'),
    pg_temp.att('A1', 1, 4, 'present')]) q;
SELECT is(pg_temp.res(2, format('SELECT public.reopen_school_class(%L)', pg_temp.x('A1'))), 'ok', 'reabre');
SELECT ok((SELECT closed_at IS NULL AND closed_by IS NULL FROM public.school_classes WHERE id = pg_temp.x('A1')), 'sem data nem autor do encerramento');

-- Exclusões (ESC-31 a ESC-33)
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))), 'school_has_classes', 'ESC-32: escola com turma');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('B1'))), 'ok', 'exclui a turma');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('B1'))), 'class_not_found', 'excluir de novo');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))), 'school_is_prerequisite', 'ESC-32: pré-requisito de outra');
SELECT is(pg_temp.api(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))) ->> 'msg',
  'Esta escola é pré-requisito de: Capacitação 2. Retire o pré-requisito antes.', 'com o nome dela');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('C'))), 'ok', 'exclui a Capacitação 2');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'')', pg_temp.m(5), pg_temp.x('B'))), 'ok', 'certificação na B');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))), 'school_has_certifications', 'ESC-32: escola com certificação');
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(5);
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))), 'ok', 'ESC-33: a do membro excluído não conta');
SELECT is((SELECT count(*)::int FROM public.member_certifications WHERE school_id = pg_temp.x('B') AND deleted_at IS NULL), 0, 'e sai junto');
SELECT ok((SELECT deleted_by = pg_temp.m(2) AND deleted_by_kind = 'member' FROM public.schools WHERE id = pg_temp.x('B')), 'GER-06: exclusão lógica, com o autor');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school(%L)', pg_temp.x('B'))), 'school_not_found', 'excluir de novo');
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'Capacitação 1')), 'ok', 'ESC-02: o nome da excluída volta a valer');

SELECT * FROM finish();
ROLLBACK;
