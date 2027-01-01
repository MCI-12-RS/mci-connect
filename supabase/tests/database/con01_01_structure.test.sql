-- CON.01 (tarefa 7): a marca e a origem em members (DT-EE-10, GER-07, GER-08, INS-21) e os privilégios.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(55);

-- m = membros (e contas e sessões, com o mesmo id).
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c0c01000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.role(_name text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.roles WHERE name = _name $$;

-- Executa _sql (um SELECT de um valor) como o membro _n, pela API: { "ok": valor } ou a recusa.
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
    RETURN jsonb_build_object('state', _state, 'msg', _msg) || _d;
  END;
END $$;
-- "ok", o SQLSTATE, ou "code/field" da recusa (fields vira lista; nos lotes, os códigos dos itens).
CREATE FUNCTION pg_temp.res(_n int, _sql text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN 'ok'
              WHEN r ? 'items' THEN 'batch/' || (SELECT string_agg(i ->> 'code', ',' ORDER BY i ->> 'code') FROM jsonb_array_elements(r -> 'items') i)
              WHEN r ? 'code' THEN (r ->> 'code') || coalesce('/' || (r ->> 'field'), '/' || (SELECT string_agg(f, ',') FROM jsonb_array_elements_text(r -> 'fields') f), '')
              ELSE r ->> 'state' END
    FROM pg_temp.api(_n, _sql) r $$;
CREATE FUNCTION pg_temp.try(_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _state text; _detail text;
BEGIN
  EXECUTE _sql; RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL;
  RETURN CASE WHEN _detail LIKE '{%' THEN (_detail::jsonb ->> 'code') || coalesce('/' || (_detail::jsonb ->> 'field'), '') ELSE _state END;
END $$;

-- ---------------------------------------------------------------------------
-- Massa (nomes "Con…"; quem está Em Consolidação é "… Marcada")
--  1 Saulo (pastor)            2 Adão (Administrador)       3 Lívia (Líder, com célula)   4 Mara (Membro, de Lívia)
--  5 Cora (Membro + "Gerenciar Consolidação")                     6 Téo (Professor da turma T1) 7 Gil (só "Gerenciar Escolas")
--  8 Rui ("Gerenciar Funções" e a igreja toda, sem a consolidação)                        9 Inês (Membro, inativa)
-- ---------------------------------------------------------------------------
INSERT INTO public.roles (id, name) VALUES (pg_temp.m(905), 'Con consolida'), (pg_temp.m(907), 'Con escolas'), (pg_temp.m(908), 'Con funções');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  (pg_temp.m(905), 'manage_consolidation'), (pg_temp.m(905), 'view_own_ministry'), (pg_temp.m(905), 'edit_own_data'),
  (pg_temp.m(905), 'submit_own_cell_report'), (pg_temp.m(905), 'view_dashboard'), (pg_temp.m(907), 'manage_schools'),
  (pg_temp.m(908), 'manage_roles'), (pg_temp.m(908), 'view_all_church'), (pg_temp.m(908), 'create_member'), (pg_temp.m(908), 'view_dashboard');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, is_active, mobile_whatsapp, role_id)
SELECT pg_temp.m(p.n), p.name, p.gender, p.n = 1, pg_temp.m(p.leader), p.n <> 1, p.n <> 9, '5192039' || lpad(p.n::text, 4, '0'), p.role_id
  FROM (VALUES
    (1, 'Saulo Con', 'M', NULL::int, pg_temp.role('Membro')), (2, 'Adão Con', 'M', 1, pg_temp.role('Administrador')),
    (3, 'Lívia Con', 'F', 1, pg_temp.role('Líder')), (4, 'Mara Con', 'F', 3, pg_temp.role('Membro')),
    (5, 'Cora Con', 'F', 1, pg_temp.m(905)), (6, 'Téo Con', 'M', 1, pg_temp.role('Professor')),
    (7, 'Gil Con', 'M', 1, pg_temp.m(907)), (8, 'Rui Con', 'M', 1, pg_temp.m(908)), (9, 'Inês Con', 'F', 3, pg_temp.role('Membro'))
  ) p (n, name, gender, leader, role_id)
 ORDER BY p.leader NULLS FIRST, p.n;
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'con01-' || n || '@teste.invalid', now() FROM generate_series(1, 9) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(1, 9) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(1, 9) n);

INSERT INTO public.schools (id, name) VALUES (pg_temp.m(100), 'Con Escola'), (pg_temp.m(101), 'Con Outra');
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
  (pg_temp.m(110), pg_temp.m(100), 'T1', '2027-01-03', '2027-06-30'), (pg_temp.m(111), pg_temp.m(101), 'T2', '2027-01-03', '2027-06-30');
INSERT INTO public.school_class_teachers (class_id, member_id) VALUES (pg_temp.m(110), pg_temp.m(6));
INSERT INTO public.school_class_lessons (id, class_id, position) VALUES (pg_temp.m(120), pg_temp.m(110), 1);

-- Uma pessoa Em Consolidação, como a inscrição a grava (pelo banco, sem líder, conta nem função).
CREATE FUNCTION pg_temp.mark(_n int, _name text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, email, neighborhood, in_consolidation, registration_source, registration_source_id)
  VALUES (pg_temp.m(_n), _name, 'F', false, '5192039' || lpad(_n::text, 4, '0'), 'marcada' || _n || '@exemplo.com', 'Bairro Marcada', true,
          'class_registration', pg_temp.m(110)) $$;
CREATE FUNCTION pg_temp.enroll(_n int, _class int DEFAULT 110, _school int DEFAULT 100) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.school_enrollments (id, class_id, school_id, member_id) VALUES (pg_temp.m(1000 + _n), pg_temp.m(_class), pg_temp.m(_school), pg_temp.m(_n)) $$;

-- Estrutura
SELECT is(enum_range(NULL::public.member_registration_source)::text, '{manual,class_registration,event_registration,legacy_import}', 'GER-08: as quatro origens');
SELECT is((SELECT array_agg(column_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') ORDER BY column_name) FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'members' AND column_name ~ '^(in_consolidation|registration_)'),
  ARRAY['in_consolidation NO false', 'registration_source NO ''manual''::member_registration_source', 'registration_source_id YES -'], 'as três colunas');
SELECT is((SELECT count(*)::int FROM pg_constraint WHERE conrelid = 'public.members'::regclass AND contype = 'f'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'public.members'::regclass AND attname = 'registration_source_id')]), 0,
  'registration_source_id sem FK, de propósito');
SELECT ok('manage_consolidation' = ANY (public.active_permissions()) AND public.role_effective_permissions(pg_temp.role('Administrador')) @> ARRAY['manage_consolidation']::public.permission_action[],
  'GER-02: a permissão é ativa e a Administrador a tem');
SELECT is((SELECT array_agg(r.name::text ORDER BY 1) FROM public.role_permissions rp JOIN public.roles r ON r.id = rp.role_id WHERE rp.permission = 'manage_consolidation'),
  ARRAY['Administrador', 'Con consolida'], 'nenhuma outra função semeada a recebe');
SELECT is((SELECT array_agg(p.oid::regprocedure::text || ' ' || r) FROM pg_proc p, unnest(ARRAY['anon', 'authenticated', 'service_role']) r
            WHERE p.pronamespace = 'private'::regnamespace AND p.proname LIKE 'consolidation\_%' AND has_function_privilege(r, p.oid, 'EXECUTE')),
  NULL, 'as internas private.consolidation_* não têm EXECUTE para ninguém da API');
CREATE TEMP TABLE f (fn regprocedure); INSERT INTO f VALUES
  ('public.consolidation_list(text[],public.member_registration_source[],integer,integer)'), ('public.consolidation_list_count(text[],public.member_registration_source[])'),
  ('public.consolidation_person(uuid)'), ('public.consolidation_leader_options(text[],integer,integer)'), ('public.save_consolidation_person(uuid,jsonb)'),
  ('public.delete_consolidation_person(uuid)'), ('public.consolidation_conclude_check(uuid,uuid)'), ('public.conclude_consolidation(uuid,uuid)');
SELECT ok((SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = fn)
          AND has_function_privilege('authenticated', fn, 'EXECUTE') AND NOT has_function_privilege('anon', fn, 'EXECUTE')
          AND NOT has_function_privilege('service_role', fn, 'EXECUTE'), fn || ': definer, search_path vazio, só authenticated') FROM f;
SELECT is((SELECT array_agg(r) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r WHERE has_function_privilege(r, 'public.consolidation_discard_account(uuid)', 'EXECUTE')),
  ARRAY['service_role'], 'consolidation_discard_account: só a chave secreta');
SELECT is((SELECT reloptions FROM pg_class WHERE oid = v::regclass), ARRAY['security_barrier=true', 'security_invoker=false'], v || ': security_barrier, definer')
  FROM unnest(ARRAY['public.members_view', 'public.members_deleted_view', 'public.school_enrollments_view', 'public.member_certifications_view']) v;

-- Os CHECKs (também em replica e por qualquer papel)
SELECT pg_temp.mark(50, 'Zulmira Marcada');
CREATE FUNCTION pg_temp.raw(_set text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _r text;
BEGIN
  SET LOCAL session_replication_role = replica;
  _r := pg_temp.try('UPDATE public.members SET ' || _set || format(' WHERE id = %L', pg_temp.m(50)));
  SET LOCAL session_replication_role = origin;
  RETURN _r;
END $$;
SELECT is(pg_temp.raw(s), '23514', 'INS-21: em consolidação, nunca ' || s) FROM unnest(ARRAY[
  format('leader_id = %L, has_leadership = true', pg_temp.m(3)), format('spouse_id = %L', pg_temp.m(3)), format('auth_user_id = %L', pg_temp.m(3)),
  format('role_id = %L', pg_temp.role('Membro')), 'is_pastor = true', 'is_active = false']) s;
SELECT is(pg_temp.raw('registration_source_id = NULL'), '23514', 'GER-08: inscrição sem o id da origem');
SELECT is(pg_temp.raw('registration_source = ''manual'''), '23514', 'GER-08: manual com id da origem');

-- A API não escolhe a marca nem a origem
CREATE FUNCTION pg_temp.ins(_n int, _cols text DEFAULT '', _vals text DEFAULT '') RETURNS text LANGUAGE sql AS $$
  SELECT format('WITH i AS (INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp%s) VALUES (%L, ''Novo Con'', ''M'', %L, true, %L%s) RETURNING id) SELECT count(*) FROM i',
                _cols, pg_temp.m(_n), pg_temp.m(1), '5192039' || lpad(_n::text, 4, '0'), _vals) $$;
SELECT is(pg_temp.res(2, pg_temp.ins(60, ', in_consolidation', ', true')), '42501', 'INSERT com a marca, pela API: recusado');
SELECT is(pg_temp.res(2, pg_temp.ins(60, ', registration_source, registration_source_id', format(', ''class_registration'', %L', pg_temp.m(110)))), 'ok', 'INSERT com origem, pela API: aceito');
SELECT is((SELECT registration_source || coalesce(registration_source_id::text, '') FROM public.members WHERE id = pg_temp.m(60)), 'manual', 'e a origem fica Cadastro manual, sem id');
SELECT is(pg_temp.res(2, format('WITH u AS (UPDATE public.members SET %s WHERE id = %L RETURNING id) SELECT count(*) FROM u', s, pg_temp.m(60))), '42501', 'PATCH: ' || s)
  FROM unnest(ARRAY['in_consolidation = true', 'registration_source = ''legacy_import''', format('registration_source_id = %L', pg_temp.m(110))]) s;
SET LOCAL ROLE service_role;
SELECT is(pg_temp.try(format('UPDATE public.members SET in_consolidation = false WHERE id = %L', pg_temp.m(50))), '42501', 'nem a chave secreta desliga a marca direto');
SELECT is(pg_temp.try(format('UPDATE public.members SET registration_source = ''legacy_import'' WHERE id = %L', pg_temp.m(60))), '42501', 'nem muda a origem');
RESET ROLE;
-- Nem o banco
UPDATE public.members SET registration_source = 'class_registration', registration_source_id = pg_temp.m(110) WHERE id = pg_temp.m(60);
SELECT is((SELECT registration_source::text FROM public.members WHERE id = pg_temp.m(60)), 'manual', 'GER-08: por dentro, a origem volta à gravada');
SELECT is(pg_temp.try(format('UPDATE public.members SET in_consolidation = true, leader_id = NULL, has_leadership = false WHERE id = %L', pg_temp.m(60))), '42501', 'GER-07: a marca não volta');
SELECT is(pg_temp.res(2, format('WITH u AS (UPDATE public.members SET notes = ''x'' WHERE id = %L RETURNING id) SELECT count(*) FROM u', pg_temp.m(60))), 'ok', 'a edição comum continua igual');

-- Ninguém aponta para quem tem a marca
SELECT is(pg_temp.try(s), e, d) FROM (VALUES
  (format('UPDATE public.members SET leader_id = %L WHERE id = %L', pg_temp.m(50), pg_temp.m(4)), 'person_in_consolidation/leader_id', 'não é líder'),
  (format('UPDATE public.members SET spouse_id = %L WHERE id = %L', pg_temp.m(50), pg_temp.m(4)), 'person_in_consolidation/spouse_id', 'nem cônjuge'),
  (format('INSERT INTO public.cells (leader_id, timothy_id, host_id, meeting_day, meeting_time) VALUES (%L, %L, %L, ''Terça'', ''19:00'')', pg_temp.m(50), pg_temp.m(3), pg_temp.m(3)), 'person_in_consolidation/leader_id', 'nem líder de célula'),
  (format('INSERT INTO public.cells (leader_id, timothy_id, host_id, meeting_day, meeting_time) VALUES (%L, %L, %L, ''Terça'', ''19:00'')', pg_temp.m(3), pg_temp.m(50), pg_temp.m(3)), 'person_in_consolidation/timothy_id', 'nem timóteo'),
  (format('INSERT INTO public.cells (leader_id, timothy_id, host_id, meeting_day, meeting_time) VALUES (%L, %L, %L, ''Terça'', ''19:00'')', pg_temp.m(3), pg_temp.m(3), pg_temp.m(50)), 'person_in_consolidation/host_id', 'nem anfitrião')) c (s, e, d);
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, meeting_day, meeting_time) VALUES (pg_temp.m(200), pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Domingo', '00:01');
SET LOCAL mci.cell_report_write = 'on';
INSERT INTO public.cell_reports (id, cell_id, date, time, was_held, theme, offering) VALUES (pg_temp.m(210), pg_temp.m(200), public.week_start(public.sp_today()), '00:01', true, 'Fé', 0);
SELECT is(pg_temp.try(format('INSERT INTO public.cell_report_participants (report_id, member_id) VALUES (%L, %L)', pg_temp.m(210), pg_temp.m(50))), 'person_in_consolidation/member_id', 'nem participante de relatório');
SET LOCAL mci.cell_report_write = '';
SELECT is(pg_temp.res(2, format('SELECT public.save_school_class(NULL, %L, ''T9'', ''2027-01-03'', ''2027-06-30'', NULL, NULL, NULL, NULL, ARRAY[%L]::uuid[])', pg_temp.m(100), pg_temp.m(50))), 'batch/person_in_consolidation', 'ESC-11: nem professor');
SELECT is(pg_temp.res(2, format('SELECT public.enroll_members(%L, ARRAY[%L]::uuid[])', pg_temp.m(110), pg_temp.m(50))), 'ok', 'ESC-29: mas é aluno');
SELECT is(pg_temp.res(2, format('SELECT public.grant_certification(%L, %L, ''2026-12-01'', NULL)', pg_temp.m(50), pg_temp.m(101))), 'ok', 'ESC-27: e recebe certificação');

-- "Novo membro" com os dados dela (GER-07)
CREATE FUNCTION pg_temp.new(_mobile text, _email text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.check_member_insert(%L::jsonb)::text', jsonb_build_object('id', pg_temp.m(61), 'name', 'Novo Con', 'gender', 'F', 'leader_id', pg_temp.m(1),
    'has_leadership', true, 'mobile_whatsapp', _mobile, 'email', _email)) $$;
SELECT is(pg_temp.res(2, pg_temp.new('51920390050')), 'person_in_consolidation/mobile', 'o celular é de alguém em consolidação');
SELECT is(pg_temp.api(2, pg_temp.new('51920390050')) ->> 'msg', 'Esta pessoa já está em consolidação. Procure quem cuida da Consolidação para concluir o cadastro.', 'com a orientação');
SELECT is(pg_temp.res(2, pg_temp.new('51920390050', 'MARCADA50@exemplo.com')), 'person_in_consolidation/email,mobile', 'os dois campos');
SELECT is(pg_temp.res(2, pg_temp.new('51920390003', 'marcada50@exemplo.com')), 'person_in_consolidation/email', 'a consolidação vem antes do dado de outro membro, e só cita o campo dela');
SELECT is(pg_temp.res(2, pg_temp.new('51920390003')), 'value_in_use/mobile', 'de um membro: a recusa de sempre');
SELECT is(pg_temp.res(2, format('WITH u AS (UPDATE public.members SET mobile_whatsapp = ''51920390050'' WHERE id = %L RETURNING id) SELECT count(*) FROM u', pg_temp.m(4))), 'value_in_use/mobile', 'na edição, também');

-- private.consolidation_problems acusa o que os triggers impedem
SELECT is((SELECT count(*)::int FROM private.consolidation_problems()), 0, 'vazia');
SET LOCAL session_replication_role = replica;
UPDATE public.members SET leader_id = pg_temp.m(50) WHERE id = pg_temp.m(4);
UPDATE public.members SET spouse_id = pg_temp.m(50) WHERE id = pg_temp.m(4);
UPDATE public.cells SET host_id = pg_temp.m(50) WHERE id = pg_temp.m(200);
UPDATE public.cell_reports SET snapshot_timothy_id = pg_temp.m(50) WHERE id = pg_temp.m(210);
INSERT INTO public.cell_report_participants (report_id, member_id) VALUES (pg_temp.m(210), pg_temp.m(50));
INSERT INTO public.school_class_teachers (class_id, member_id) VALUES (pg_temp.m(111), pg_temp.m(50));
UPDATE public.members SET legacy_id = 990077 WHERE id = pg_temp.m(9);
SET LOCAL session_replication_role = origin;
SELECT is((SELECT array_agg(problem ORDER BY problem) FROM private.consolidation_problems()),
  ARRAY['cell_person', 'class_teacher', 'leader', 'report_participant', 'report_person', 'source_mismatch', 'spouse'], 'cada vínculo e a origem incoerente');

SELECT * FROM finish();
ROLLBACK;
