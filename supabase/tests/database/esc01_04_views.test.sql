-- ESC.01: quem vê o quê nas seis views e o teaches_class da my_access (ESC-16, ESC-20, ESC-25, ESC-29,
-- ESC-30, ESC-33; DT-EE-02, DT-EE-08).
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci).
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(97);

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

-- As colunas de uma linha, como _n; nulo se a linha não aparece.
CREATE FUNCTION pg_temp.row(_n int, _view text, _where text) RETURNS jsonb LANGUAGE sql AS
$$ SELECT coalesce((r ->> 'ok')::jsonb, CASE WHEN r ? 'state' THEN r END)
     FROM pg_temp.api(_n, format('SELECT to_jsonb(v) FROM public.%I v WHERE %s', _view, _where)) r $$;
CREATE FUNCTION pg_temp.names(_n int, _view text, _col text) RETURNS text LANGUAGE sql AS
$$ SELECT coalesce(r ->> 'ok', r ->> 'state', '') FROM pg_temp.api(_n, format('SELECT string_agg(%1$I::text, '','' ORDER BY %1$I) FROM public.%2$I', _col, _view)) r $$;
CREATE FUNCTION pg_temp.nulls(_row jsonb, _keys text[]) RETURNS text[] LANGUAGE sql AS
$$ SELECT coalesce(array_agg(k ORDER BY k), '{}') FROM unnest(_keys) k WHERE _row -> k = 'null'::jsonb $$;
CREATE FUNCTION pg_temp.srt(_a text[]) RETURNS text[] LANGUAGE sql AS $$ SELECT array_agg(x ORDER BY x) FROM unnest(_a) x $$;

-- A (T1 de Davi com Bruno, Carla e Gisele; T2 de Lia, sem alunos) e B, que exige A
SELECT is(pg_temp.keep('A', 2, format('SELECT public.save_school(NULL, ''Escola A'', ''Primeiros passos'', NULL, ''#112233'', ''{a1,NULL,a3}'', NULL)')), 'ok', 'A');
SELECT is(pg_temp.keep('B', 2, pg_temp.school(NULL, 'Escola B', '{b1}', ARRAY[pg_temp.x('A')]::text)), 'ok', 'B');
SELECT is(pg_temp.keep('A1', 2, format('SELECT public.save_school_class(NULL, %L, ''T1'', ''2026-01-04'', ''2026-12-20'', ''Terça'', ''20:00'', ''Sala 1'', ''Apostila'', %L)', pg_temp.x('A'), pg_temp.ms(3, 13))), 'ok', 'T1');
SELECT is(pg_temp.keep('A2', 2, pg_temp.class(NULL, pg_temp.x('A'), 'T2', pg_temp.ms(6))), 'ok', 'T2');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), pg_temp.ms(2, 4, 5, 11))), 'ok', 'alunos da T1');
SELECT is(pg_temp.res(3, pg_temp.att('A1', 1, 4, 'present')), 'ok', 'aula 1');
SELECT is(pg_temp.res(3, pg_temp.att('A1', 2, 4, 'absent', 'Doente')), 'ok', 'aula 2');
SELECT is(pg_temp.res(3, pg_temp.att('A1', 1, 11, 'present')), 'ok', 'Olga');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'approved', 'Dedicado')), 'ok', 'Bruno aprovado');
SELECT is(pg_temp.res(8, pg_temp.status('A1', 2, 'failed', 'Faltou muito')), 'ok', 'Gisele reprovada, por Edu');
SELECT is(pg_temp.keep('M5', 2, format('SELECT public.grant_certification(%L, %L, ''2020-03-01'', ''Ata antiga'')', pg_temp.m(5), pg_temp.x('B'))), 'ok', 'manual de Carla');
-- Olga e Hugo (professor) são excluídos depois: somem de tudo (ESC-33)
UPDATE public.members SET deleted_at = now() WHERE id IN (pg_temp.m(11), pg_temp.m(13));

-- ===========================================================================
-- my_access().teaches_class e viewer_taught_class_ids
-- ===========================================================================
SELECT is(pg_temp.api(n, 'SELECT teaches_class FROM public.my_access()') ->> 'ok', (n IN (3, 6))::text, 'teaches_class de ' || n)
  FROM unnest(ARRAY[2, 3, 4, 6, 7]) n;
SELECT is(pg_temp.api(3, 'SELECT array_agg(c) FROM public.viewer_taught_class_ids() c') ->> 'ok', ARRAY[pg_temp.x('A1')]::text, 'as turmas de Davi');
SELECT is(pg_temp.api(13, 'SELECT count(*) FROM public.viewer_taught_class_ids() c') ->> 'ok', '0', 'o professor excluído não tem turma');

-- ===========================================================================
-- schools_view (ESC-30 a)
-- ===========================================================================
SELECT is(pg_temp.names(n, 'schools_view', 'name'), CASE WHEN n IN (2, 3, 6, 7, 8) THEN 'Escola A,Escola B' ELSE '' END, 'ESC-30 a: o catálogo para ' || n)
  FROM unnest(ARRAY[2, 3, 4, 5, 6, 7, 8, 12]) n;
SELECT is(pg_temp.names(NULL, 'schools_view', 'name'), '42501', 'anon não lê');
SELECT is(pg_temp.row(7, 'schools_view', 'name = ''Escola A''') - ARRAY['id', 'created_at', 'updated_at'],
  '{"name": "Escola A", "description": "Primeiros passos", "primary_color": null, "secondary_color": "#112233", "is_active": true, "lessons_count": 3,
    "lesson_titles": ["a1", null, "a3"], "prerequisite_ids": [], "prerequisite_names": [], "required_by_names": ["Escola B"],
    "open_classes_count": null, "closed_classes_count": null, "certifications_count": null, "search_text": "escola a primeiros passos",
    "created_by_kind": null, "created_by_name": null, "updated_by_kind": null, "updated_by_name": null,
    "image_path": null, "receipt_prefix": null, "has_open_registrations": false}'::jsonb, 'o catálogo de quem só vê: sem os números da gestão nem a autoria');
SELECT is((SELECT row(r ->> 'open_classes_count', r ->> 'closed_classes_count', r ->> 'certifications_count', r ->> 'created_by_name', r ->> 'created_by_kind')::text
             FROM pg_temp.row(2, 'schools_view', 'name = ''Escola A''') r), '(2,0,1,"Gisele Escola",member)', 'e o do gestor');
SELECT is(pg_temp.row(7, 'schools_view', 'name = ''Escola B''') -> 'prerequisite_names', '["Escola A"]'::jsonb, 'pré-requisitos pelo nome');

-- ===========================================================================
-- school_classes_view (ESC-30 b e d)
-- ===========================================================================
SELECT is(pg_temp.names(n, 'school_classes_view', 'name'), e, 'turmas visíveis para ' || n)
  FROM (VALUES (2, 'T1,T2'), (8, 'T1,T2'), (3, 'T1'), (6, 'T2'), (4, 'T1'), (5, 'T1'), (7, ''), (12, ''), (11, ''), (9, '')) v (n, e);
SELECT is((SELECT row(r ->> 'viewer_role', r ->> 'viewer_is_teacher', r ->> 'viewer_status', r ->> 'students_count', r ->> 'in_progress_count', r ->> 'approved_count', r ->> 'failed_count', r ->> 'school_locked', r ->> 'materials')::text
             FROM pg_temp.row(2, 'school_classes_view', 'name = ''T1''') r), '(manager,false,failed,3,1,1,1,true,Apostila)', 'ESC-33: a gestora, com as contagens sem a excluída');
SELECT is((SELECT row(r ->> 'viewer_role', r ->> 'viewer_is_teacher', r ->> 'students_count', r ->> 'school_locked', r ->> 'created_by_name')::text
             FROM pg_temp.row(3, 'school_classes_view', 'true') r), '(teacher,true,3,,)', 'o professor, sem a autoria');
SELECT is((SELECT row(r ->> 'viewer_role', r ->> 'viewer_status', r ->> 'viewer_attendance_rate', r ->> 'materials', r ->> 'teacher_names', r ->> 'meeting_weekday')::text
             FROM pg_temp.row(4, 'school_classes_view', 'true') r), '(student,approved,33,Apostila,"[""Davi Escola""]",2)', 'ESC-20, ESC-36: o aluno, com a frequência dele e sem o professor excluído');
SELECT is(pg_temp.nulls(pg_temp.row(4, 'school_classes_view', 'true'),
  ARRAY['closed_by_name', 'students_count', 'in_progress_count', 'approved_count', 'failed_count', 'school_locked', 'created_by_kind', 'created_by_name', 'updated_by_kind', 'updated_by_name']),
  pg_temp.srt(ARRAY['closed_by_name', 'students_count', 'in_progress_count', 'approved_count', 'failed_count', 'school_locked', 'created_by_kind', 'created_by_name', 'updated_by_kind', 'updated_by_name']),
  'ESC-30 d: o aluno não vê os números da turma');
SELECT is(pg_temp.row(2, 'school_classes_view', 'name = ''T2''') ->> 'school_locked', 'false', 'a T2 ainda troca de escola');

-- ===========================================================================
-- school_class_lessons_view
-- ===========================================================================
SELECT is(pg_temp.api(n, 'SELECT count(*) FROM public.school_class_lessons_view') ->> 'ok', e, 'aulas visíveis para ' || n)
  FROM (VALUES (2, '6'), (3, '3'), (4, '3'), (7, '0')) v (n, e);
SELECT is((SELECT row(r ->> 'opens_on', r ->> 'attendance_open', r ->> 'has_attendance', r ->> 'recorded_count')::text
             FROM pg_temp.row(3, 'school_class_lessons_view', 'position = 1') r), '(2026-01-04,true,true,1)', 'para a equipe, com a contagem sem a excluída');
SELECT is((SELECT row(r ->> 'attendance_open', r ->> 'has_attendance', r ->> 'recorded_count')::text
             FROM pg_temp.row(4, 'school_class_lessons_view', 'position = 1') r), '(true,,)', 'para o aluno, sem ela');

-- ===========================================================================
-- school_enrollments_view (ESC-20, ESC-30)
-- ===========================================================================
SELECT is(pg_temp.names(n, 'school_enrollments_view', 'member_name'), e, 'alunos visíveis para ' || n)
  FROM (VALUES (2, 'Bruno Escola,Carla Escola,Gisele Escola'), (3, 'Bruno Escola,Carla Escola,Gisele Escola'), (4, 'Bruno Escola'), (5, 'Carla Escola'), (6, ''), (7, ''), (1, '')) v (n, e);
SELECT is((SELECT row(r ->> 'status_reason', r ->> 'status_changed_by_name', r ->> 'lessons_count', r ->> 'present_count', r ->> 'absent_count', r ->> 'not_recorded_count', r ->> 'attendance_rate', r ->> 'lesson_states')::text
             FROM pg_temp.row(3, 'school_enrollments_view', 'member_name LIKE ''Bruno%''') r),
  '(Dedicado,"Gisele Escola",3,1,1,1,33,"[""present"", ""absent_justified"", null]")', 'ESC-18, ESC-20: o professor vê motivo, autor e frequência');
SELECT is((SELECT row(r ->> 'status', r ->> 'status_reason', r ->> 'status_changed_by_name', r ->> 'status_changed_at', r ->> 'attendance_rate', r ->> 'is_self', r ->> 'lesson_states')::text
             FROM pg_temp.row(4, 'school_enrollments_view', 'true') r),
  '(approved,,,,33,true,"[""present"", ""absent_justified"", null]")', 'ESC-30 b: o aluno, sem o motivo nem quem definiu');
SELECT is((SELECT row(r ->> 'is_self', r ->> 'status_reason', r ->> 'status_changed_by_name')::text FROM pg_temp.row(2, 'school_enrollments_view', 'member_name LIKE ''Gisele%''') r),
  '(true,,"Edu Escola")', 'ESC-30 b: nem o gestor vê o motivo da própria');
-- Escopo de Membros: Davi vê Carla (discípula), e Bruno (de Lia) só pelo nome
SELECT is((SELECT row(r ->> 'member_gender', r ->> 'member_is_active')::text FROM pg_temp.row(3, 'school_enrollments_view', 'member_name LIKE ''Carla%''') r), '(F,true)', 'dentro do escopo');
SELECT is((SELECT row(r ->> 'member_gender', r ->> 'member_is_active')::text FROM pg_temp.row(3, 'school_enrollments_view', 'member_name LIKE ''Bruno%''') r), '(,)', 'ESC-29: fora do escopo, só o nome');
SELECT is((SELECT row(r ->> 'member_gender', r ->> 'member_is_active')::text FROM pg_temp.row(4, 'school_enrollments_view', 'true') r), '(M,true)', 'a própria');
SELECT is((SELECT row(r ->> 'member_certification_source', r ->> 'is_certification_source', r ->> 'fallback_class_name')::text FROM pg_temp.row(2, 'school_enrollments_view', 'member_name LIKE ''Bruno%''') r), '(enrollment,true,)', 'o gestor vê a certificação');
SELECT is(pg_temp.nulls(pg_temp.row(3, 'school_enrollments_view', 'member_name LIKE ''Bruno%'''),
  ARRAY['member_certified_on', 'member_certification_source', 'is_certification_source', 'fallback_class_name', 'fallback_approved_on']),
  pg_temp.srt(ARRAY['member_certified_on', 'member_certification_source', 'is_certification_source', 'fallback_class_name', 'fallback_approved_on']), 'e o professor não');

-- ===========================================================================
-- school_attendance_view (ESC-18, ESC-30 b)
-- ===========================================================================
SELECT is(pg_temp.api(n, 'SELECT count(*) FROM public.school_attendance_view') ->> 'ok', e, 'presenças visíveis para ' || n)
  FROM (VALUES (2, '2'), (3, '2'), (4, '2'), (5, '0'), (6, '0')) v (n, e);
SELECT is((SELECT row(r ->> 'justification', r ->> 'is_justified', r ->> 'recorded_by_name')::text FROM pg_temp.row(3, 'school_attendance_view', 'status = ''absent''') r), '(Doente,true,"Davi Escola")', 'a equipe vê a justificativa');
SELECT is((SELECT row(r ->> 'justification', r ->> 'is_justified', r ->> 'recorded_by_name', r ->> 'recorded_at')::text FROM pg_temp.row(4, 'school_attendance_view', 'status = ''absent''') r), '(,true,,)', 'o aluno só sabe que foi justificada');

-- ===========================================================================
-- member_certifications_view (ESC-25, ESC-30 c)
-- ===========================================================================
SELECT is(pg_temp.names(n, 'member_certifications_view', 'member_name'), e, 'certificações visíveis para ' || n)
  FROM (VALUES (2, 'Bruno Escola,Carla Escola'), (8, 'Bruno Escola,Carla Escola'), (4, 'Bruno Escola'), (6, 'Bruno Escola'), (3, 'Carla Escola'), (12, '')) v (n, e);
SELECT is((SELECT row(r ->> 'source', r ->> 'completed_on', r ->> 'notes', r ->> 'granted_by_name', r ->> 'class_name')::text FROM pg_temp.row(2, 'member_certifications_view', 'source = ''manual''') r),
  '(manual,2020-03-01,"Ata antiga","Gisele Escola",)', 'o gestor vê a observação e quem concedeu');
SELECT is((SELECT row(r ->> 'source', r ->> 'notes', r ->> 'granted_by_name', r ->> 'created_at')::text FROM pg_temp.row(3, 'member_certifications_view', 'true') r), '(manual,,,)', 'ESC-30 c: o líder não');
SELECT is(pg_temp.row(4, 'member_certifications_view', 'true') ->> 'class_name', 'T1', 'o próprio vê a turma');
SELECT is((SELECT row(r ->> 'class_name', r ->> 'class_id', r ->> 'enrollment_id')::text FROM pg_temp.row(6, 'member_certifications_view', 'true') r), '(,,)', 'e a líder dele não');
SELECT is(pg_temp.row(5, 'member_certifications_view', 'true') ->> 'notes', NULL, 'nem o próprio vê a observação');
-- A manual com uma aprovação por baixo: para onde ela iria (ESC-27)
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2020-03-01'')', pg_temp.m(5), pg_temp.x('A'))), 'ok', 'manual de Carla na A');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 5, 'approved')), 'ok', 'e aprovada na T1');
SELECT is(pg_temp.row(2, 'member_certifications_view', format('member_id = %L AND school_id = %L', pg_temp.m(5), pg_temp.x('A'))) ->> 'revoke_fallback_class_name', 'T1', 'ESC-27: revogada, passa para a T1');

-- Restaurado, tudo volta (ESC-33)
UPDATE public.members SET deleted_at = NULL WHERE id IN (pg_temp.m(11), pg_temp.m(13));
SELECT is(pg_temp.names(3, 'school_enrollments_view', 'member_name'), 'Bruno Escola,Carla Escola,Gisele Escola,Olga Escola', 'ESC-33: a aluna volta');
SELECT is(pg_temp.row(3, 'school_classes_view', 'true') -> 'teacher_names', '["Davi Escola", "Hugo Escola"]'::jsonb, 'ESC-33: e o professor');

-- Turma excluída some de tudo
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('A2'))), 'ok', 'exclui a T2');
SELECT is(pg_temp.api(6, 'SELECT teaches_class FROM public.my_access()') ->> 'ok', 'false', 'Lia deixa de ser professora');
SELECT is(pg_temp.names(6, 'schools_view', 'name'), '', 'e de ver o catálogo');

-- As tabelas, nem para o gestor
SELECT is(pg_temp.res(2, format('SELECT count(*) FROM public.%I', t)), '42501', 'DT-EE-01: sem leitura direta de ' || t)
  FROM unnest(ARRAY['schools', 'school_classes', 'school_enrollments', 'school_attendance', 'member_certifications']) t;

SELECT * FROM finish();
ROLLBACK;
