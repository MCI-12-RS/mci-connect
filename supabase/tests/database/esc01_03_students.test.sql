-- ESC.01: alunos, situação, certificações, chamada e o seletor de pessoas (ESC-04, ESC-09 a ESC-27,
-- ESC-29, ESC-31 a ESC-33).
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci), DT-EE-01, DT-EE-02, DT-EE-32. Cobre cada recusa de
-- enroll_members, remove_enrollment, set_enrollment_status, save_attendance, grant_certification,
-- revoke_certification e person_options, e os caminhos da certificação.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(153);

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

SELECT is(pg_temp.keep('A', 2, pg_temp.school(NULL, 'Escola A', '{a1,a2,a3}')), 'ok', 'escola A');
SELECT is(pg_temp.keep('Z', 2, pg_temp.school(NULL, 'Escola Z', '{z1}')), 'ok', 'escola Z');
SELECT is(pg_temp.keep('B', 2, pg_temp.school(NULL, 'Escola B', '{b1}', ARRAY[pg_temp.x('A'), pg_temp.x('Z')]::text)), 'ok', 'escola B exige A e Z');
SELECT is(pg_temp.keep('A1', 2, pg_temp.class(NULL, pg_temp.x('A'), 'T1', pg_temp.ms(3))), 'ok', 'turma A/T1, de Davi');
SELECT is(pg_temp.keep('A2', 2, pg_temp.class(NULL, pg_temp.x('A'), 'T2', pg_temp.ms(3, 2))), 'ok', 'turma A/T2, de Davi e Gisele');
SELECT is(pg_temp.keep('B1', 2, pg_temp.class(NULL, pg_temp.x('B'), 'T1', pg_temp.ms(3))), 'ok', 'turma B/T1');

-- ===========================================================================
-- Matrícula
-- ===========================================================================
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, NULL)', pg_temp.x('A1'))), 'members_required/member_ids', 'ninguém escolhido');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, ''{NULL}'')', pg_temp.x('A1'))), 'members_required/member_ids', 'só nulos');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), (SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 1001)))), 'too_many_members/member_ids', 'até 1000');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.m(99), pg_temp.ms(4))), 'class_not_found', 'turma que não existe');
SELECT is(pg_temp.api(2, pg_temp.enroll('A1', 4, 4, 5)) ->> 'ok', '2', 'ESC-11: dois matriculados; o repetido vale um');
SELECT is(pg_temp.res(2, pg_temp.enroll('A1', 3, 4, 9, 10, 11)),
  'batch/member_ids:already_in_class,teacher_of_class,member_inactive,member_not_found', 'ESC-09, ESC-11, ESC-12: todos os problemas, em ordem de nome');
SELECT is(pg_temp.enr('A1', 11), NULL, 'ESC-11: tudo ou nada: Olga não entrou');
SELECT is(pg_temp.api(2, pg_temp.enroll('A1', 3)) ->> 'msg', 'Esta pessoa é professor(a) desta turma e não pode ser aluno(a) dela.', 'mensagem de um só');
SELECT is(pg_temp.api(2, pg_temp.enroll('A1', 3, 9)) ->> 'msg',
  E'Nenhum membro foi matriculado.\nDavi Escola: esta pessoa é professor(a) desta turma e não pode ser aluno(a) dela.\nIvo Escola: este membro está inativo.', 'mensagem do lote');
SELECT is((pg_temp.api(2, pg_temp.enroll('A1', 3)) -> 'items' -> 0) - 'message',
  jsonb_build_object('id', pg_temp.m(3), 'name', 'Davi Escola', 'code', 'teacher_of_class'), 'DT-EE-01: o item { id, name, code, message }');
SELECT is(pg_temp.res(2, pg_temp.enroll('A2', 4)), 'batch/member_ids:in_progress_elsewhere', 'ESC-13: já cursa a escola');
SELECT is(pg_temp.api(2, pg_temp.enroll('A2', 4)) ->> 'msg', 'Este membro já está cursando esta escola (turma T1).', 'com a turma');
SELECT is(pg_temp.api(2, pg_temp.enroll('B1', 4)) ->> 'msg', 'Falta concluir: Escola A, Escola Z.', 'ESC-04: pré-requisitos');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(4, 'Z', '2020-05-01')), 'ok', 'a manual conta');
SELECT is(pg_temp.api(2, pg_temp.enroll('B1', 4)) ->> 'msg', 'Falta concluir: Escola A.', 'ESC-04: falta só a A');

-- ===========================================================================
-- Situação e certificação
-- ===========================================================================
SELECT is(pg_temp.res(3, pg_temp.status('A1', 4, 'approved')), '42501', 'ESC-16: o professor não define a situação');
SELECT is(pg_temp.res(2, format('SELECT public.set_enrollment_status(%L, ''{}'', ''approved'')', pg_temp.x('A1'))), 'enrollments_required/enrollment_ids', 'ninguém escolhido');
SELECT is(pg_temp.res(2, format('SELECT public.set_enrollment_status(%L, %L, ''approved'')', pg_temp.x('A1'), (SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 1001)))), 'too_many_enrollments/enrollment_ids', 'até 1000');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, NULL)), 'status_required/status', 'sem situação');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'desistente')), '22P02', 'ESC-19: só as três');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'failed', repeat('r', 501))), 'text_too_long/reason', 'motivo longo');
SELECT is(pg_temp.res(2, format('SELECT public.set_enrollment_status(%L, %L, ''approved'')', pg_temp.m(99), ARRAY[pg_temp.enr('A1', 4)])), 'class_not_found', 'turma que não existe');
SELECT is(pg_temp.res(2, format('SELECT public.set_enrollment_status(%L, %L, ''approved'')', pg_temp.x('A2'), ARRAY[pg_temp.enr('A1', 4)])), 'batch/enrollment_ids:enrollment_not_found', 'matrícula de outra turma');
SELECT is(pg_temp.api(2, format('SELECT public.set_enrollment_status(%L, %L, ''approved'', '' Muito bem '')', pg_temp.x('A1'), ARRAY[pg_temp.enr('A1', 4), pg_temp.enr('A1', 5)])) ->> 'ok', '2', 'ESC-20: duas aprovações');
SELECT is((SELECT row(status, status_reason, approved_on = public.sp_today(), status_changed_by = pg_temp.m(2))::text FROM public.school_enrollments WHERE id = pg_temp.enr('A1', 4)),
  '(approved,"Muito bem",t,t)', 'situação, motivo, dia e autor');
SELECT is(pg_temp.cert('A', 4), 'enrollment ' || public.sp_today() || ' T1', 'ESC-23: a certificação nasce com o dia e a turma');
SELECT is(pg_temp.api(2, pg_temp.status('A1', 4, 'approved', 'Muito bem')) ->> 'ok', '0', 'a mesma situação não muda nada');
UPDATE public.school_enrollments SET approved_on = '2026-02-01' WHERE id = pg_temp.enr('A1', 4);
UPDATE public.member_certifications SET completed_on = '2026-02-01' WHERE member_id = pg_temp.m(4) AND school_id = pg_temp.x('A');
SELECT is(pg_temp.api(2, pg_temp.status('A1', 4, 'approved')) ->> 'ok', '1', 'só o motivo muda');
SELECT is((SELECT approved_on FROM public.school_enrollments WHERE id = pg_temp.enr('A1', 4)), '2026-02-01'::date, 'e a data da aprovação fica');
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.enr('A1', 4))), 'enrollment_approved', 'ESC-32: aprovado não sai');
SELECT is(pg_temp.res(2, pg_temp.enroll('B1', 4)), 'ok', 'ESC-04: com A e Z, entra na B');

-- Refazer e desfazer (ESC-22, ESC-24, ESC-26)
SELECT is(pg_temp.res(2, pg_temp.enroll('A2', 4)), 'ok', 'ESC-22: o concluinte refaz');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'in_progress')), 'batch/enrollment_ids:in_progress_elsewhere', 'ESC-13: não volta a andamento com outra');
SELECT is(pg_temp.res(2, pg_temp.status('A2', 4, 'failed')), 'ok', 'reprovado na T2');
SELECT is(pg_temp.cert('A', 4), 'enrollment 2026-02-01 T1', 'ESC-21: mantém a que tinha');
SELECT is(pg_temp.res(2, pg_temp.status('A2', 4, 'approved')), 'ok', 'aprovado na T2');
SELECT is(pg_temp.cert('A', 4), 'enrollment 2026-02-01 T1', 'ESC-24: a original fica');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 4, 'failed')), 'ok', 'desfaz a T1');
SELECT is(pg_temp.cert('A', 4), 'enrollment ' || public.sp_today() || ' T2', 'ESC-26: passa para a T2');
SELECT is(pg_temp.res(2, pg_temp.status('A2', 4, 'failed')), 'ok', 'desfaz a T2');
SELECT is(pg_temp.cert('A', 4), NULL, 'ESC-26: sem outra, some');
SELECT ok(pg_temp.enr('B1', 4) IS NOT NULL, 'ESC-26: a matrícula feita com base nela continua');

-- A própria (ESC-20)
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, %L)', pg_temp.x('A1'), pg_temp.ms(2))), 'ok', 'a gestora é aluna da T1');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 2, 'approved')), 'batch/enrollment_ids:self', 'ESC-20: ninguém define a própria');
SELECT is(pg_temp.res(8, pg_temp.status('A1', 2, 'approved')), 'ok', 'outro gestor define');

-- Remover (ESC-31)
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.m(99))), 'enrollment_not_found', 'matrícula que não existe');
SELECT is(pg_temp.res(2, pg_temp.enroll('A1', 11)), 'ok', 'Olga entra');
SELECT is(pg_temp.res(3, pg_temp.att('A1', 1, 11, 'present')), 'ok', 'com uma presença');
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.enr('A1', 11))), 'ok', 'sai');
SELECT is(pg_temp.res(2, pg_temp.enroll('A1', 11)), 'ok', 'e volta');
SELECT is((SELECT count(*)::int FROM public.school_attendance WHERE enrollment_id = pg_temp.enr('A1', 11)), 0, 'ESC-31: sem as presenças de antes');

-- Certificação manual (ESC-27)
SELECT is(pg_temp.res(2, 'SELECT public.grant_certification(NULL, NULL, NULL)'), 'member_required/member_id', 'sem membro');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, NULL, NULL)', pg_temp.m(5))), 'school_required/school_id', 'sem escola');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(2, 'Z', '2020-01-01')), 'own_certification/member_id', 'a própria');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(5, 'Z', NULL)), 'completion_date_required/completed_on', 'sem data');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(5, 'Z', public.sp_today() + 1)), 'completion_date_future/completed_on', 'data futura');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(5, 'Z', '1899-12-31')), 'completion_date_invalid/completed_on', 'data antiga demais');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(5, 'Z', '2020-01-01', repeat('o', 1001))), 'text_too_long/notes', 'observação longa');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2020-01-01'')', pg_temp.m(5), pg_temp.m(99))), 'school_not_found/school_id', 'escola que não existe');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(10, 'Z', '2020-01-01')), 'member_not_found/member_id', 'membro excluído');
SELECT is(pg_temp.res(2, pg_temp.grant_cert(4, 'Z', '2020-01-01')), 'already_certified/school_id', 'ESC-24: já tem');
SELECT is(pg_temp.keep('M9', 2, pg_temp.grant_cert(9, 'A', '2020-01-01', ' Antiga ')), 'ok', 'a membro inativo');
SELECT is((SELECT row(source, completed_on, notes, created_by = pg_temp.m(2))::text FROM public.member_certifications WHERE id = pg_temp.x('M9')), '(manual,2020-01-01,Antiga,t)', 'gravada com quem concedeu');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', pg_temp.m(99))), 'certification_not_found', 'revogar a que não existe');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', (SELECT id FROM public.member_certifications WHERE member_id = pg_temp.m(5) AND school_id = pg_temp.x('A')))), 'certification_from_class', 'ESC-27: a de turma não é revogada');
SELECT is(pg_temp.keep('M2', 8, pg_temp.grant_cert(2, 'Z', '2020-01-01')), 'ok', 'Edu concede a Gisele');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', pg_temp.x('M2'))), 'own_certification', 'e ela não revoga a própria');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', pg_temp.x('M9'))), 'ok', 'revoga a manual');
SELECT is(pg_temp.cert('A', 9), NULL, 'e ela some');
-- Manual + aprovação: a manual fica; revogada, nasce a da turma (ESC-27)
SELECT is(pg_temp.keep('M11', 2, pg_temp.grant_cert(11, 'A', '2019-01-01')), 'ok', 'manual de Olga');
SELECT is(pg_temp.res(2, pg_temp.status('A1', 11, 'approved')), 'ok', 'Olga aprovada');
SELECT is(pg_temp.cert('A', 11), 'manual 2019-01-01', 'ESC-24: a manual fica');
SELECT is(pg_temp.res(2, format('SELECT public.revoke_certification(%L)', pg_temp.x('M11'))), 'ok', 'revoga');
SELECT is(pg_temp.cert('A', 11), 'enrollment ' || public.sp_today() || ' T1', 'ESC-27: passa para a aprovada');

-- Membro excluído (ESC-33) e a turma excluída
SELECT is(pg_temp.res(2, pg_temp.enroll('A2', 13)), 'ok', 'Hugo na T2');
SELECT is(pg_temp.res(2, pg_temp.status('A2', 13, 'approved')), 'ok', 'aprovado');
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(13);
SELECT is(pg_temp.res(2, pg_temp.status('A2', 13, 'failed')), 'batch/enrollment_ids:enrollment_not_found', 'ESC-33: a matrícula do excluído some');
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)', pg_temp.enr('A2', 13))), 'enrollment_not_found', 'e não é removida');
SELECT is(pg_temp.res(2, format('SELECT public.delete_school_class(%L)', pg_temp.x('A2'))), 'ok', 'ESC-33: o aprovado excluído não trava a exclusão da turma');
SELECT is((SELECT count(*)::int FROM public.school_enrollments WHERE class_id = pg_temp.x('A2') AND deleted_at IS NULL), 0, 'as matrículas saem junto');
SELECT is(pg_temp.cert('A', 13), NULL, 'e a certificação que vinha dela');

-- ===========================================================================
-- Chamada (ESC-14 a ESC-18)
-- ===========================================================================
SELECT is(pg_temp.res(n, pg_temp.att('A1', 1, 5, 'present')), '42501', 'ESC-15: ' || n || ' não lança') FROM unnest(ARRAY[4, 5, 6, 7, 12]) n;
SELECT is(pg_temp.res(NULL, pg_temp.att('A1', 1, 5, 'present')), '42501', 'anon não lança');
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, ''[]'')', pg_temp.m(99))), '42501', 'aula que não existe: 42501 para quem não é gestor');
SELECT is(pg_temp.res(2, format('SELECT public.save_attendance(%L, ''[]'')', pg_temp.m(99))), 'lesson_not_found', 'e o motivo para o gestor');
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1), j)), 'invalid_input/entries', 'forma: ' || coalesce(j, 'nula'))
  FROM unnest(ARRAY[NULL, '{}', '[1]', '[{"enrollment_id": "x", "status": "present"}]']) j;
SELECT is(pg_temp.res(3, pg_temp.att('A1', 1, 5, s)), 'attendance_invalid/entries', 'ESC-14: presença ' || coalesce(s, 'nula')) FROM unnest(ARRAY[NULL, 'late', 'not_recorded']) s;
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1),
  (SELECT jsonb_agg(jsonb_build_object('enrollment_id', pg_temp.enr('A1', 5), 'status', 'present')) FROM generate_series(1, 2)))), 'duplicate_student/entries', 'aluno repetido');
SELECT is(pg_temp.res(3, pg_temp.att('A1', 1, 5, 'absent', repeat('j', 501))), 'text_too_long/entries', 'justificativa longa');
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1),
  jsonb_build_array(jsonb_build_object('enrollment_id', pg_temp.enr('B1', 4), 'status', 'present')))), 'student_not_found/entries', 'aluno de outra turma');
SELECT is(pg_temp.res(2, pg_temp.att('A1', 1, 2, 'present')), 'own_attendance/entries', 'ESC-15: nem o gestor lança a própria');
SELECT is(pg_temp.api(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1), jsonb_build_array(
  jsonb_build_object('enrollment_id', pg_temp.enr('A1', 5), 'status', 'absent', 'justification', ' Viagem '),
  jsonb_build_object('enrollment_id', pg_temp.enr('A1', 11), 'status', 'present', 'justification', 'some')))) ->> 'ok', '2', 'o professor lança duas');
SELECT is((SELECT array_agg(status || coalesce(' ' || justification, '') || ' ' || (recorded_by = pg_temp.m(3)) ORDER BY status) FROM public.school_attendance WHERE class_lesson_id = pg_temp.les('A1', 1) AND enrollment_id IN (pg_temp.enr('A1', 5), pg_temp.enr('A1', 11))),
  ARRAY['present true', 'absent Viagem true'], 'ESC-18: a justificativa só na falta');
SELECT is(pg_temp.api(3, pg_temp.att('A1', 1, 5, 'absent', 'Viagem')) ->> 'ok', '0', 'igual: nada muda');
SELECT is(pg_temp.api(3, format('SELECT public.save_attendance(%L, ''[]'')', pg_temp.les('A1', 1))) ->> 'ok', '0', 'lista vazia');
SELECT is(pg_temp.api(8, pg_temp.att('A1', 1, 5, 'makeup')) ->> 'ok', '1', 'o gestor corrige para Reposição');
SELECT is((SELECT status || coalesce(justification, '-') FROM public.school_attendance WHERE class_lesson_id = pg_temp.les('A1', 1) AND enrollment_id = pg_temp.enr('A1', 5)), 'makeup-', 'sem a justificativa');
-- O valor esperado (ESC.02): o que a tela mostrava. Carla (5) está em Reposição e Olga (11), Presente.
CREATE FUNCTION pg_temp.item(_n int, _s text, _expected jsonb, _j text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE AS
$$ SELECT jsonb_build_object('enrollment_id', pg_temp.enr('A1', _n), 'status', _s, 'justification', _j, 'expected', _expected) $$;
CREATE FUNCTION pg_temp.call(VARIADIC _items jsonb[]) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1), to_jsonb(_items)) $$;
CREATE FUNCTION pg_temp.was(_s text, _j text DEFAULT NULL) RETURNS jsonb LANGUAGE sql IMMUTABLE AS
$$ SELECT jsonb_build_object('status', _s, 'justification', _j) $$;
CREATE FUNCTION pg_temp.recorded() RETURNS text[] LANGUAGE sql STABLE AS
$$ SELECT array_agg(split_part(m.name, ' ', 1) || ' ' || a.status || coalesce(' ' || a.justification, '') ORDER BY m.name)
     FROM public.school_attendance a JOIN public.school_enrollments e ON e.id = a.enrollment_id JOIN public.members m ON m.id = e.member_id
    WHERE a.class_lesson_id = pg_temp.les('A1', 1) $$;
CREATE TEMP TABLE before_expected AS SELECT (SELECT count(*) FROM public.events WHERE entity_id = pg_temp.les('A1', 1)) AS events, pg_temp.recorded() AS recorded;
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1), jsonb_build_array(pg_temp.item(5, 'present', e::jsonb)))),
          'invalid_input/entries', 'esperado fora do formato: ' || e)
  FROM unnest(ARRAY['null', '"present"', '{}', '{"status": "late"}', '{"status": "absent", "justification": 1}']) e;
SELECT is(pg_temp.api(3, pg_temp.call(pg_temp.item(5, 'absent', pg_temp.was('present'), 'Gripe'), pg_temp.item(11, 'absent', pg_temp.was('present')))) - 'msg',
  jsonb_build_object('state', '22023', 'code', 'attendance_changed', 'field', 'entries', 'items', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.enr('A1', 5), 'name', 'Carla Escola', 'code', 'attendance_changed', 'message', 'A presença mudou depois que você abriu a chamada.'))),
  'diferente do esperado: recusa e diz quem');
SELECT is(pg_temp.res(3, pg_temp.call(pg_temp.item(11, 'absent', pg_temp.was(NULL)))), 'attendance_changed/entries', 'esperava não lançada, e já há presença');
SELECT is(jsonb_path_query_array(pg_temp.api(3, pg_temp.call(pg_temp.item(11, 'absent', pg_temp.was(NULL)), pg_temp.item(5, 'absent', pg_temp.was(NULL)))), '$.items[*].name'),
          '["Carla Escola", "Olga Escola"]', 'todos os que mudaram, em ordem de nome');
SELECT is((pg_temp.recorded(), (SELECT count(*) FROM public.events WHERE entity_id = pg_temp.les('A1', 1)))::text, (SELECT (recorded, events)::text FROM before_expected),
          'ESC-15: recusado, o lote inteiro não grava nem entra na Auditoria');
SELECT is(pg_temp.res(2, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 1), jsonb_build_array(
  pg_temp.item(5, 'present', pg_temp.was(NULL)), jsonb_build_object('enrollment_id', pg_temp.enr('A1', 2), 'status', 'present')))),
  'own_attendance/entries', 'as outras recusas vêm antes');
SELECT is(pg_temp.api(3, pg_temp.call(pg_temp.item(5, 'makeup', pg_temp.was('present')))) ->> 'ok', '0', 'já está como se pede: aceita, e nada muda');
SELECT is(pg_temp.api(3, pg_temp.call(pg_temp.item(5, 'absent', pg_temp.was('makeup', 'só vale na falta'), ' Gripe '))) ->> 'ok', '1', 'igual ao esperado: grava');
SELECT is(pg_temp.res(3, pg_temp.call(pg_temp.item(5, 'present', pg_temp.was('absent')))), 'attendance_changed/entries', 'a justificativa também conta');
SELECT is(pg_temp.res(3, pg_temp.call(pg_temp.item(5, 'absent', pg_temp.was('absent', 'Viagem'), 'Plantão'))), 'attendance_changed/entries', 'outra justificativa');
SELECT is(pg_temp.api(3, pg_temp.call(pg_temp.item(5, 'absent', pg_temp.was('absent', ' Gripe '), 'Plantão'), pg_temp.item(11, 'makeup', pg_temp.was('present')))) ->> 'ok',
          '2', 'a mesma justificativa, sem contar os espaços das pontas');
SELECT is(pg_temp.api(3, pg_temp.att('A1', 1, 11, 'present')) ->> 'ok', '1', 'sem o esperado, grava sobre o que houver');
SELECT is(pg_temp.recorded(), (SELECT array_replace(recorded, 'Carla makeup', 'Carla absent Plantão') FROM before_expected), 'o que ficou gravado');
-- Não lançada: sem linha na aula 2.
SELECT is(pg_temp.api(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 2), jsonb_build_array(pg_temp.item(5, 'present', pg_temp.was(NULL))))) ->> 'ok',
          '1', 'esperava não lançada, e estava: grava');
SELECT is(pg_temp.res(3, format('SELECT public.save_attendance(%L, %L)', pg_temp.les('A1', 2), jsonb_build_array(pg_temp.item(11, 'present', pg_temp.was('absent'))))),
          'attendance_changed/entries', 'esperava uma presença, e não há');
-- Aula futura (ESC-17)
SELECT is(pg_temp.keep('Z1', 2, pg_temp.class(NULL, pg_temp.x('Z'), 'F', pg_temp.ms(3), public.sp_today(), public.sp_today() + 30)), 'ok', 'turma que começa hoje');
SELECT is(pg_temp.res(2, pg_temp.enroll('Z1', 5)), 'ok', 'Carla nela');
CREATE FUNCTION pg_temp.zdate(_d date) RETURNS text LANGUAGE sql AS
$$ SELECT format('SELECT public.save_class_lessons(%L, %L)', pg_temp.x('Z1'), jsonb_build_array(jsonb_build_object('id', pg_temp.les('Z1', 1), 'lesson_date', _d))) $$;
SELECT is(pg_temp.res(2, pg_temp.zdate(public.sp_today() + 1)), 'ok', 'aula amanhã');
SELECT is(pg_temp.res(3, pg_temp.att('Z1', 1, 5, 'present')), 'lesson_in_future', 'ESC-17: amanhã ainda não');
SELECT is(pg_temp.res(2, pg_temp.zdate(NULL)), 'ok', 'sem data');
SELECT is(pg_temp.res(3, pg_temp.att('Z1', 1, 5, 'present')), 'ok', 'ESC-17: sem data, a partir do início');
SELECT is(pg_temp.res(2, pg_temp.zdate(public.sp_today() + 1)), 'batch/lessons:future_date_with_attendance', 'ESC-17: com chamada, sem data futura');
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('Z1')::text, pg_temp.x('Z'), 'F', pg_temp.ms(3), public.sp_today() + 1, public.sp_today() + 30)), 'start_after_today_with_attendance/start_date', 'ESC-17: nem o início');
-- Professor que saiu
SELECT is(pg_temp.res(2, pg_temp.class(pg_temp.x('Z1')::text, pg_temp.x('Z'), 'F', pg_temp.ms(6), public.sp_today(), public.sp_today() + 30)), 'ok', 'Lia no lugar de Davi');
SELECT is(pg_temp.res(3, pg_temp.att('Z1', 1, 5, 'absent')), '42501', 'ESC-16: quem saiu não lança mais');

-- ===========================================================================
-- person_options (ESC-29)
-- ===========================================================================
CREATE FUNCTION pg_temp.opts(_args text, _n int DEFAULT 2) RETURNS jsonb LANGUAGE sql AS
$$ SELECT coalesce((r ->> 'ok')::jsonb, r) FROM pg_temp.api(_n, 'SELECT jsonb_agg(to_jsonb(o)) FROM public.person_options(' || _args || ') o') r $$;
SELECT is(pg_temp.res(2, 'SELECT member_id FROM public.person_options(NULL)'), 'invalid_input/purpose', 'sem finalidade');
SELECT is(pg_temp.res(2, 'SELECT member_id FROM public.person_options(''teacher'', ''{a,b,c,d,e,f}'')'), 'invalid_search/patterns', 'até 5 padrões');
SELECT is(pg_temp.res(2, 'SELECT member_id FROM public.person_options(''student'')'), 'class_required/class_id', 'aluno exige a turma');
SELECT is(pg_temp.res(2, format('SELECT member_id FROM public.person_options(''student'', ''{}'', %L)', pg_temp.m(99))), 'class_not_found/class_id', 'turma que não existe');
SELECT is((SELECT array_agg(o ->> 'name') FROM jsonb_array_elements(pg_temp.opts('''teacher'', ''{%escola%}'', NULL, NULL, 50')) o),
  ARRAY['Bruno Escola', 'Carla Escola', 'Cris Escola', 'Davi Escola', 'Edu Escola', 'Gisele Escola', 'Lia Escola', 'Nina Escola', 'Olga Escola', 'Samuel Escola'],
  'ESC-29: a igreja toda, sem inativo nem excluído, por nome');
SELECT is((SELECT array_agg(o ->> 'name') FROM jsonb_array_elements(pg_temp.opts('''certification'', ''{%escola%,%i%}'', NULL, NULL, 50')) o),
  ARRAY['Cris Escola', 'Davi Escola', 'Ivo Escola', 'Lia Escola', 'Nina Escola'], 'ESC-27: com o inativo e sem a própria; todos os padrões casam');
SELECT is((SELECT array_agg(o ->> 'name') FROM jsonb_array_elements(pg_temp.opts('''teacher'', ''{%escola%}'', NULL, NULL, 2, 2')) o), ARRAY['Cris Escola', 'Davi Escola'], 'página');
SELECT is((pg_temp.opts(format('''student'', ''{%%bruno%%}'', %L', pg_temp.x('B1'))) -> 0) - 'member_id',
  '{"name": "Bruno Escola", "already_in_class": true, "in_consolidation": false, "teacher_of_class": false, "in_progress_class_name": null, "missing_prerequisites": ["Escola A"], "last_failed_class_name": null, "already_certified": false,
    "registration_status": null, "registered_elsewhere": false, "block_code": null, "block_message": null}',
  'aluno: os indicadores da turma');
SELECT is(pg_temp.opts(format('''student'', ''{%%bruno%%}'', %L', pg_temp.x('A1'))) -> 0 ->> 'last_failed_class_name', 'T1', 'a reprovação mais recente na escola');
SELECT is(pg_temp.opts(format('''teacher'', ''{%%davi%%}'', %L', pg_temp.x('A1'))) -> 0 ->> 'teacher_of_class', 'true', 'já é professor');
SELECT is(pg_temp.opts(format('''certification'', ''{%%bruno%%}'', NULL, %L', pg_temp.x('Z'))) -> 0 ->> 'already_certified', 'true', 'já tem a certificação');
SELECT is((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(pg_temp.opts('''teacher''') -> 0) k),
  ARRAY['already_certified', 'already_in_class', 'block_code', 'block_message', 'in_consolidation', 'in_progress_class_name', 'last_failed_class_name', 'member_id', 'missing_prerequisites', 'name',
        'registered_elsewhere', 'registration_status', 'teacher_of_class'],
  'ESC-29: nada além do nome sai do cadastro');

SELECT * FROM finish();
ROLLBACK;
