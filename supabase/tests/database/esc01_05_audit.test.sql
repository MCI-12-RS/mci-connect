-- ESC.01: Auditoria e autoria de Escolas (GER-05; DT-EE-31, E2.05).
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). Cobre: um evento por gravação e registro, com os
-- filhos (aulas, pré-requisitos e professores) no evento do pai; o carimbo do pai quando só os filhos
-- mudam; encerrar e reabrir; a chamada, sem o texto da justificativa; a certificação; "sem mudança,
-- sem evento"; o título do histórico.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(70);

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

-- now() é fixo na transação do teste, e cada chamada de api() roda num comando próprio: os eventos são lidos por seq.
CREATE FUNCTION pg_temp.evs(_since bigint) RETURNS TABLE (d text, ch jsonb, e text, a text, l text, who text) LANGUAGE sql STABLE AS
$$ SELECT description, changes, entity::text, action::text, entity_label, actor_label FROM public.events WHERE seq > _since ORDER BY seq $$;
CREATE TEMP TABLE m (k text PRIMARY KEY, s bigint);
CREATE FUNCTION pg_temp.mark() RETURNS void LANGUAGE sql AS
$$ INSERT INTO m SELECT 'x', coalesce(max(seq), 0) FROM public.events ON CONFLICT (k) DO UPDATE SET s = excluded.s $$;
CREATE FUNCTION pg_temp.descs() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT coalesce(array_agg(d), '{}') FROM pg_temp.evs((SELECT s FROM m)) $$;
CREATE FUNCTION pg_temp.ch() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT ch FROM pg_temp.evs((SELECT s FROM m)) LIMIT 1 $$;

-- Escola
SELECT pg_temp.mark();
SELECT is(pg_temp.keep('A', 2, pg_temp.school(NULL, 'Escola A', '{a1,NULL}')), 'ok', 'cria A');
SELECT is(pg_temp.descs(), ARRAY['Cadastrou a escola Escola A'], 'um evento');
SELECT is(pg_temp.ch(), '{"fields": [], "lessons": {"all": [{"position": 1, "title": "a1"}, {"position": 2, "title": null}]}, "prerequisites": {"all": []}}', 'com as aulas');
SELECT ok((SELECT created_by = pg_temp.m(2) AND created_by_kind = 'member' AND updated_at IS NULL FROM public.schools WHERE id = pg_temp.x('A')), 'E2.05: a autoria do cadastro, sem "alterado"');
SELECT is(pg_temp.keep('B', 2, pg_temp.school(NULL, 'Escola B')), 'ok', 'cria B');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.school(pg_temp.x('B')::text, 'Escola B')), 'ok', 'salva igual');
SELECT is(pg_temp.descs(), '{}', 'RN-04: sem mudança, sem evento');
SELECT ok((SELECT updated_at IS NULL FROM public.schools WHERE id = pg_temp.x('B')), 'nem carimbo');
SELECT is(pg_temp.res(8, pg_temp.school(pg_temp.x('B')::text, 'Escola B', '{b1,b2}', ARRAY[pg_temp.x('A')]::text)), 'ok', 'só os filhos mudam');
SELECT is(pg_temp.descs(), ARRAY['Alterou a escola Escola B'], 'um evento da escola');
SELECT is(pg_temp.ch(), jsonb_build_object('fields', '[]'::jsonb,
  'lessons', '{"count": {"from": 1, "to": 2}, "changed": [{"position": 1, "from": {"title": null}, "to": {"title": "b1"}}, {"position": 2, "from": null, "to": {"title": "b2"}}]}'::jsonb,
  'prerequisites', jsonb_build_object('added', jsonb_build_array(jsonb_build_object('id', pg_temp.x('A'), 'name', 'Escola A')), 'removed', '[]'::jsonb)), 'com as aulas e os pré-requisitos');
SELECT ok((SELECT updated_by = pg_temp.m(8) AND updated_at IS NOT NULL FROM public.schools WHERE id = pg_temp.x('B')), 'e o carimbo da escola');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, format('SELECT public.save_school(%L, ''Escola Bê'', ''Nova'', ''#000000'', NULL, ''{b1}'', ''{}'')', pg_temp.x('B'))), 'ok', 'tudo muda');
SELECT is(pg_temp.descs(), ARRAY['Alterou a escola Escola Bê'], 'um evento só');
SELECT is((SELECT array_agg(f ->> 'field' ORDER BY n) FROM jsonb_array_elements(pg_temp.ch() -> 'fields') WITH ORDINALITY t (f, n)), ARRAY['name', 'description', 'primary_color'], 'com os campos');
SELECT ok(pg_temp.ch()::text NOT LIKE '%Nova%', 'a descrição sem o texto');
SELECT ok(pg_temp.ch() ? 'lessons' AND pg_temp.ch() ? 'prerequisites', 'e os filhos');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, true)', pg_temp.x('B'))), 'ok', 'já ativa');
SELECT is(pg_temp.descs(), '{}', 'sem evento');
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, false)', pg_temp.x('B'))), 'ok', 'desativa');
SELECT is(pg_temp.ch() -> 'fields' -> 0 ->> 'field', 'is_active', 'com o campo');

-- Turma
SELECT pg_temp.mark();
SELECT is(pg_temp.keep('A1', 2, pg_temp.class(NULL, pg_temp.x('A'), 'T1', pg_temp.ms(3))), 'ok', 'cria a turma');
SELECT is(pg_temp.descs(), ARRAY['Abriu a turma T1 (Escola A)'], 'um evento');
SELECT is(pg_temp.ch() -> 'teachers', jsonb_build_object('all', jsonb_build_array(jsonb_build_object('id', pg_temp.m(3), 'name', 'Davi Escola'))), 'com os professores');
SELECT is(jsonb_array_length(pg_temp.ch() #> '{lessons,all}'), 2, 'e as aulas');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('A1')::text, pg_temp.x('A'), 'T1', pg_temp.ms(6))), 'ok', 'troca o professor');
SELECT is(pg_temp.ch() -> 'teachers', jsonb_build_object('added', jsonb_build_array(jsonb_build_object('id', pg_temp.m(6), 'name', 'Lia Escola')),
  'removed', jsonb_build_array(jsonb_build_object('id', pg_temp.m(3), 'name', 'Davi Escola'))), 'quem entrou e quem saiu');
SELECT is(pg_temp.ch() -> 'fields', '[]'::jsonb, 'sem campos');
SELECT ok((SELECT updated_by = pg_temp.m(2) FROM public.school_classes WHERE id = pg_temp.x('A1')), 'e o carimbo da turma');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('A1'), jsonb_build_array(
  jsonb_build_object('id', pg_temp.les('A1', 1), 'title', 'a1', 'lesson_date', '2026-03-01'), jsonb_build_object('id', pg_temp.les('A1', 2))))), 'ok', 'data da aula 1');
SELECT is(pg_temp.descs(), ARRAY['Alterou a turma T1 (Escola A)'], 'um evento da turma');
SELECT is(pg_temp.ch() -> 'lessons', '{"count": {"from": 2, "to": 2}, "changed": [{"position": 1, "from": {"title": "a1", "lesson_date": null}, "to": {"title": "a1", "lesson_date": "2026-03-01"}}]}', 'só a aula que mudou');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(%L, %L, ''T1'', ''2026-01-04'', ''2026-12-20'', NULL, NULL, NULL, ''Segredo do material'', %L)', pg_temp.x('A1'), pg_temp.x('A'), pg_temp.ms(6))), 'ok', 'material');
SELECT is(pg_temp.ch() -> 'fields' -> 0 ->> 'field', 'materials', 'o campo do material');
SELECT ok(pg_temp.ch()::text NOT LIKE '%Segredo%', 'DT-EE-31: sem o texto');
SELECT is(pg_temp.keep('S', 2, pg_temp.class(NULL, pg_temp.x('A'), 'Troca', pg_temp.ms(3))), 'ok', 'outra turma');
SELECT is(pg_temp.res(2, format('SELECT public.set_school_active(%L, true)', pg_temp.x('B'))), 'ok', 'B ativa');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('S')::text, pg_temp.x('B'), 'Troca', pg_temp.ms(3))), 'ok', 'troca a escola');
SELECT is(pg_temp.ch() -> 'fields' -> 0, jsonb_build_object('field', 'school_id', 'from', 'Escola A', 'to', 'Escola Bê',
  'from_id', pg_temp.x('A'), 'to_id', pg_temp.x('B')), 'o campo escola, com os nomes de então');
SELECT is(pg_temp.ch() #> '{lessons,count}', '{"from": 2, "to": 1}'::jsonb, 'e as aulas refeitas');

-- Matrícula, situação e certificação
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), pg_temp.ms(4, 5))), 'ok', 'duas matrículas');
SELECT is((SELECT array_agg(x ORDER BY x) FROM unnest(pg_temp.descs()) x), ARRAY['Matriculou Bruno Escola na turma T1 (Escola A)', 'Matriculou Carla Escola na turma T1 (Escola A)'], 'um evento por aluno');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'approved', 'Bom')), 'ok', 'aprova');
SELECT is(pg_temp.descs(), ARRAY['Alterou a situação de Bruno Escola na turma T1 (Escola A)', 'Registrou a certificação de Escola A de Bruno Escola'], 'a situação e a certificação');
SELECT is(pg_temp.ch() -> 'fields', '[{"field": "status", "from": "in_progress", "to": "approved"}, {"field": "status_reason", "from": null, "to": "Bom"}]'::jsonb, 'de e para');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'failed', 'Bom')), 'ok', 'desfaz');
SELECT is(pg_temp.descs(), ARRAY['Alterou a situação de Bruno Escola na turma T1 (Escola A)', 'Retirou a certificação de Escola A de Bruno Escola'], 'e a retirada');
SELECT pg_temp.mark();
SELECT is(pg_temp.keep('M', 2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'', ''Observação sigilosa'')', pg_temp.m(4), pg_temp.x('B'))), 'ok', 'concede');
SELECT is(pg_temp.descs(), ARRAY['Concedeu a certificação de Escola Bê de Bruno Escola'], 'a concessão');
SELECT ok((SELECT row(e.*)::text NOT LIKE '%sigilosa%' FROM public.events e ORDER BY seq DESC LIMIT 1), 'sem a observação');

-- Chamada
SELECT pg_temp.mark();
SELECT is(pg_temp.res(6, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 2), jsonb_build_array(
  jsonb_build_object('enrollment_id', pg_temp.enr('A1', 4), 'status', 'present'),
  jsonb_build_object('enrollment_id', pg_temp.enr('A1', 5), 'status', 'absent', 'justification', 'Consulta médica')))), 'ok', 'a professora lança');
SELECT is(pg_temp.descs(), ARRAY['Lançou a chamada da aula 2 da turma T1 (Escola A)'], 'um evento por aula');
SELECT is(pg_temp.ch(), jsonb_build_object('fields', '[]'::jsonb, 'attendance', jsonb_build_array(
  jsonb_build_object('id', pg_temp.m(4), 'name', 'Bruno Escola', 'from', NULL, 'to', 'present', 'justification_changed', false),
  jsonb_build_object('id', pg_temp.m(5), 'name', 'Carla Escola', 'from', NULL, 'to', 'absent', 'justification_changed', true))), 'com cada aluno, sem o texto da justificativa');
SELECT is((SELECT row(entity, action, entity_id = pg_temp.les('A1', 2), entity_label, actor_label)::text FROM public.events ORDER BY seq DESC LIMIT 1),
  '(school_attendance,update,t,"Aula 2 da turma T1 (Escola A)","Lia Escola")', 'o registro é a aula');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(6, pg_temp.att('A1', 2, 5, 'absent', 'Outra')), 'ok', 'só a justificativa');
SELECT is(pg_temp.ch() #> '{attendance,0}', jsonb_build_object('id', pg_temp.m(5), 'name', 'Carla Escola', 'from', 'absent', 'to', 'absent', 'justification_changed', true), 'aparece como alterada');
SELECT pg_temp.mark();
SELECT is(pg_temp.res(6, pg_temp.att('A1', 2, 5, 'absent', 'Outra')), 'ok', 'igual');
SELECT is(pg_temp.descs(), '{}', 'sem evento');

-- Encerrar, reabrir, remover e excluir
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.enr('A1', 5))), 'ok', 'remove Carla');
SELECT is(pg_temp.res(2, format('SELECT public.close_school_class(%L)', pg_temp.x('A1'))), 'ok', 'encerra');
SELECT is(pg_temp.res(2, format('SELECT public.reopen_school_class(%L)', pg_temp.x('A1'))), 'ok', 'reabre');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('A1'))), 'ok', 'exclui');
SELECT is(pg_temp.descs(), ARRAY['Removeu Carla Escola da turma T1 (Escola A)', 'Encerrou a turma T1 (Escola A)', 'Reabriu a turma T1 (Escola A)',
  'Excluiu a turma T1 (Escola A)', 'Removeu Bruno Escola da turma T1 (Escola A)'], 'cada operação, pelo nome');

-- Uma recusa não deixa evento
SELECT pg_temp.mark();
SELECT is(pg_temp.res(2, pg_temp.school(NULL, 'Escola A')), 'school_name_taken/name', 'recusada');
SELECT is(pg_temp.descs(), '{}', 'sem evento');

-- O título do histórico, só com "Visualizar Auditoria"
INSERT INTO public.role_permissions (role_id, permission) VALUES ('b5c01000-0000-0000-0000-000000000008', 'view_audit_log');
SELECT is(pg_temp.api(8, format('SELECT name || '' '' || deleted FROM public.audit_record_label(%L, %L)', e, i)) ->> 'ok', w, 'título: ' || e)
  FROM (VALUES ('school', pg_temp.x('B'), 'Escola Bê false'), ('school_class', pg_temp.x('A1'), 'T1 (Escola A) true'),
               ('school_enrollment', (SELECT id FROM public.school_enrollments WHERE member_id = pg_temp.m(5)), 'Carla Escola na turma T1 (Escola A) true'),
               ('school_attendance', pg_temp.les('A1', 2), 'Aula 2 da turma T1 (Escola A) true'),
               ('member_certification', pg_temp.x('M'), 'Escola Bê de Bruno Escola false')) v (e, i, w);

SELECT * FROM finish();
ROLLBACK;
