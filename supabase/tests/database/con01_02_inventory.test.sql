-- CON.01 (tarefa 7): o inventário de quem está Em Consolidação (DT-EE-11, INS-21, ESC-29, ESC-30).
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci).
--
-- 1. Varredura: toda view de public e toda função de leitura exposta à API é chamada por cada persona, e a
--    lista de onde a pessoa marcada aparece é comparada com a lista fechada. Objeto novo que mostre a
--    pessoa, ou função de leitura nova fora do mapa, falha aqui: decida sobre a marca e registre a decisão.
-- 2. Diferença: as mesmas leituras, antes e depois de existir alguém em consolidação. Nenhum número, lista,
--    árvore ou planilha de quem não cuida da consolidação nem das escolas muda.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(34);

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
-- 10 Eva (só "Gerenciar Eventos", INS.01)
-- ---------------------------------------------------------------------------
INSERT INTO public.roles (id, name) VALUES (pg_temp.m(905), 'Con consolida'), (pg_temp.m(907), 'Con escolas'), (pg_temp.m(908), 'Con funções'), (pg_temp.m(910), 'Con eventos');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  (pg_temp.m(905), 'manage_consolidation'), (pg_temp.m(905), 'view_own_ministry'), (pg_temp.m(905), 'edit_own_data'),
  (pg_temp.m(905), 'submit_own_cell_report'), (pg_temp.m(905), 'view_dashboard'), (pg_temp.m(907), 'manage_schools'),
  (pg_temp.m(908), 'manage_roles'), (pg_temp.m(908), 'view_all_church'), (pg_temp.m(908), 'create_member'), (pg_temp.m(908), 'view_dashboard'),
  (pg_temp.m(910), 'manage_events');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, is_active, mobile_whatsapp, role_id)
SELECT pg_temp.m(p.n), p.name, p.gender, p.n = 1, pg_temp.m(p.leader), p.n <> 1, p.n <> 9, '5192039' || lpad(p.n::text, 4, '0'), p.role_id
  FROM (VALUES
    (1, 'Saulo Con', 'M', NULL::int, pg_temp.role('Membro')), (2, 'Adão Con', 'M', 1, pg_temp.role('Administrador')),
    (3, 'Lívia Con', 'F', 1, pg_temp.role('Líder')), (4, 'Mara Con', 'F', 3, pg_temp.role('Membro')),
    (5, 'Cora Con', 'F', 1, pg_temp.m(905)), (6, 'Téo Con', 'M', 1, pg_temp.role('Professor')),
    (7, 'Gil Con', 'M', 1, pg_temp.m(907)), (8, 'Rui Con', 'M', 1, pg_temp.m(908)), (9, 'Inês Con', 'F', 3, pg_temp.role('Membro')),
    (10, 'Eva Con', 'F', 1, pg_temp.m(910))
  ) p (n, name, gender, leader, role_id)
 ORDER BY p.leader NULLS FIRST, p.n;
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'con01-' || n || '@teste.invalid', now() FROM generate_series(1, 10) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(1, 10) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(1, 10) n);

INSERT INTO public.schools (id, name) VALUES (pg_temp.m(100), 'Con Escola'), (pg_temp.m(101), 'Con Outra');
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
  (pg_temp.m(110), pg_temp.m(100), 'T1', '2027-01-03', '2027-06-30'), (pg_temp.m(111), pg_temp.m(101), 'T2', '2027-01-03', '2027-06-30');
INSERT INTO public.school_class_teachers (class_id, member_id) VALUES (pg_temp.m(110), pg_temp.m(6));
INSERT INTO public.school_class_lessons (id, class_id, position) VALUES (pg_temp.m(120), pg_temp.m(110), 1);

-- As inscrições (INS.01): a turma T1 e um evento, com convidados e sem custo.
INSERT INTO public.church_events (id, title, description, starts_at) VALUES (pg_temp.m(700), 'Con Evento', 'Aberto', now() + interval '30 days');
INSERT INTO public.registration_settings (id, class_id, event_id, is_open, enrollment_mode, accepts_guests) VALUES
  (pg_temp.m(701), pg_temp.m(110), NULL, true, 'automatic', true), (pg_temp.m(702), NULL, pg_temp.m(700), true, NULL, true);
INSERT INTO public.registration_prices (settings_id, position, amount) VALUES (pg_temp.m(701), 1, 0), (pg_temp.m(702), 1, 0);

-- Uma pessoa Em Consolidação, como a inscrição a grava (pelo banco, sem líder, conta nem função).
CREATE FUNCTION pg_temp.mark(_n int, _name text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, email, neighborhood, in_consolidation, registration_source, registration_source_id)
  VALUES (pg_temp.m(_n), _name, 'F', false, '5192039' || lpad(_n::text, 4, '0'), 'marcada' || _n || '@exemplo.com', 'Bairro Marcada', true,
          'class_registration', pg_temp.m(110)) $$;
CREATE FUNCTION pg_temp.enroll(_n int, _class int DEFAULT 110, _school int DEFAULT 100) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.school_enrollments (id, class_id, school_id, member_id) VALUES (pg_temp.m(1000 + _n), pg_temp.m(_class), pg_temp.m(_school), pg_temp.m(_n)) $$;

-- Célula e relatório, para o Dashboard, a árvore e a exportação terem o que contar.
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time)
VALUES (pg_temp.m(200), pg_temp.m(3), pg_temp.m(4), pg_temp.m(4), 'Evangelística', 'Domingo', '00:01');
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id = pg_temp.m(200);
SET LOCAL mci.cell_report_write = 'on';
INSERT INTO public.cell_reports (id, cell_id, date, time, was_held, theme, visitors, offering, snapshot_leader_id, snapshot_timothy_id, snapshot_host_id, snapshot_cell_type)
VALUES (pg_temp.m(210), pg_temp.m(200), public.week_start(public.sp_today()), '00:01', true, 'Fé', '{"Visita"}', 10, pg_temp.m(3), pg_temp.m(4), pg_temp.m(4), 'Evangelística');
INSERT INTO public.cell_report_participants (report_id, member_id) VALUES (pg_temp.m(210), pg_temp.m(3)), (pg_temp.m(210), pg_temp.m(4));
SET LOCAL mci.cell_report_write = '';

-- As leituras: cada view inteira e cada função do mapa, com os argumentos que mais mostrariam a pessoa.
-- 50 é a pessoa em consolidação, 51 a excluída.
CREATE TEMP TABLE reads (k text PRIMARY KEY, sql text);
INSERT INTO reads SELECT 'view ' || c.relname, format('SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY to_jsonb(v)::text), ''[]'')::text FROM public.%I v', c.relname)
  FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm');
INSERT INTO reads VALUES ('table members', 'SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.id), ''[]'')::text FROM (SELECT id, name, neighborhood, in_consolidation FROM public.members) v');
CREATE TEMP TABLE calls (fn text, variant text, call text);
INSERT INTO calls VALUES
  ('audit_record_label', '', format('%L, %L', 'member', pg_temp.m(50))),
  ('cell_filter_names', '', format('%L, ARRAY[%L]::uuid[]', 'leader', pg_temp.m(50))),
  ('cell_filter_options', '', '''leader'''), ('cell_filter_options', ' g12', '''g12'''),
  ('cell_identity', '', quote_literal(pg_temp.m(200))), ('cell_recent_reports', '', quote_literal(pg_temp.m(200))),
  ('cell_report_edit_context', '', quote_literal(pg_temp.m(210))),
  ('cell_report_filter_names', '', format('%L, ARRAY[%L]::uuid[]', 'leader', pg_temp.m(50))),
  ('cell_report_filter_options', '', '''leader'''), ('cell_report_filter_options', ' g12', '''g12'''),
  ('cell_report_launch_check', '', quote_literal(pg_temp.m(200))),
  ('cell_reports_export', '', '_date_from => public.week_start(public.sp_today()), _date_to => public.week_start(public.sp_today()) + 6'),
  ('cell_reports_list', '', ''), ('cell_reports_list_count', '', ''),
  ('cells_list', '', ''), ('cells_list_count', '', ''), ('cells_report_situation', '', ''),
  ('check_member_deletion', '', quote_literal(pg_temp.m(50))),
  ('consolidation_conclude_check', '', format('%L, %L', pg_temp.m(50), pg_temp.m(3))),
  ('consolidation_leader_options', '', ''), ('consolidation_list', '', ''), ('consolidation_list_count', '', ''),
  ('consolidation_person', '', quote_literal(pg_temp.m(50))),
  ('dashboard_first_access', '', ''), ('dashboard_g12_ranking', '', ''), ('dashboard_summary', '', ''),
  ('find_deleted_member_matches', '', format('%L, %L, NULL', 'marcada50@exemplo.com', '51920390051')),
  ('member_descendants_among', '', format('%L, ARRAY[%L]::uuid[]', pg_temp.m(1), pg_temp.m(50))),
  ('member_names', '', format('ARRAY[%L, %L]::uuid[]', pg_temp.m(50), pg_temp.m(51))),
  ('members_list', '', '_limit => 100'), ('members_list_count', '', ''),
  ('members_list', ' busca', '_search => ''{%marcada%}'''), ('members_list_count', ' sem liderança', '_leadership => ''{no_leadership}'''),
  ('members_list_count', ' sem vínculo', '_cell_links => ''{none}'''), ('members_list_count', ' não batizados', '_is_baptized => false'),
  ('members_list_count', ' ativos', '_is_active => true'), ('members_list_count', ' bairro', '_neighborhood => ''marcada'''),
  ('members_list_count', ' origem', '_registration_sources => ''{class_registration,event_registration}'''),
  ('members_list_count', ' cadastro manual', '_registration_sources => ''{manual}'''),
  ('ministry_tree_nodes', '', 'NULL'), ('ministry_tree_nodes', ' filhos', format('ARRAY[%L, %L]::uuid[]', pg_temp.m(1), pg_temp.m(3))),
  ('my_access', '', ''), ('my_password_status', '', ''),
  ('person_options', ' aluno', format('''student'', NULL, %L, NULL, 50', pg_temp.m(110))),
  ('person_options', ' professor', '''teacher'', NULL, NULL, NULL, 50'),
  ('person_options', ' inscrição na turma', format('''registration'', NULL, %L, NULL, 50', pg_temp.m(110))),
  ('person_options', ' inscrição no evento', format('''registration'', NULL, NULL, NULL, 50, 0, %L', pg_temp.m(700))),
  ('church_events_list', '', ''), ('class_registrations_teacher_list', '', quote_literal(pg_temp.m(110))),
  ('g12_cell_options', '', quote_literal(pg_temp.m(3))), ('g12_couple_options', '', ''), ('my_registrations', '', ''), ('my_registrations_count', '', ''),
  ('registration_config', ' turma', format('''class'', %L', pg_temp.m(110))), ('registration_config', ' evento', format('''event'', %L', pg_temp.m(700))),
  ('registration_page', ' turma', format('''class'', %L', pg_temp.m(110))), ('registration_page', ' evento', format('''event'', %L', pg_temp.m(700))),
  ('registration_receipt', '', quote_literal(pg_temp.m(751))), ('registration_target_summary', '', format('''event'', %L', pg_temp.m(700))),
  ('registrations_list', ' turma', format('''class'', %L', pg_temp.m(110))), ('registrations_list', ' evento', format('''event'', %L', pg_temp.m(700))),
  ('registrations_list_count', '', format('''event'', %L', pg_temp.m(700))), ('school_open_classes', '', quote_literal(pg_temp.m(100))),
  ('person_options', ' certificação', '''certification'', NULL, NULL, NULL, 50'),
  ('role_options', '', quote_literal(pg_temp.m(50))), ('server_weeks', '', ''),
  ('viewer_ministry_member_ids', '', ''), ('viewer_taught_class_ids', '', ''), ('viewer_tree_roots', '', ''),
  ('viewer_sees_member', '', quote_literal(pg_temp.m(50))), ('viewer_scope_contains_any', '', format('ARRAY[%L]::uuid[]', pg_temp.m(50)));
INSERT INTO reads SELECT fn || variant, format('SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY to_jsonb(v)::text), ''[]'')::text FROM public.%I(%s) v', fn, call) FROM calls;

-- Função exposta que devolve linhas, lista, JSON ou contagem precisa estar no mapa, ou aqui, com o motivo.
CREATE TEMP TABLE exempt (fn text, why text);
INSERT INTO exempt VALUES ('active_permissions', 'catálogo'), ('submit_cell_report', 'gravação'), ('save_cell_report', 'gravação'),
  ('restore_member', 'gravação, no con01_03'), ('reset_member_password', 'gravação, só membro visível'),
  ('registration_submit', 'gravação, no ins01_04'), ('cancel_church_event', 'gravação: só contagens'), ('cancel_class_registrations', 'gravação: só contagens'),
  ('registration_cpf_check', 'por CPF, sem nome e com limite, no ins01_04');
SELECT is((SELECT array_agg(DISTINCT p.proname::text ORDER BY p.proname::text) FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.provolatile <> 'i' AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
              AND (p.proretset OR p.prorettype IN ('jsonb'::regtype, 'json'::regtype, 'bigint'::regtype) OR p.prorettype::regtype::text LIKE '%[]')
              AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
              AND p.proname::text NOT IN (SELECT fn FROM calls UNION SELECT fn FROM exempt)),
  NULL, 'toda função de leitura exposta está no mapa do inventário, ou isenta com o motivo');

-- A persona lê tudo: chave → texto lido, ou a recusa.
CREATE FUNCTION pg_temp.snap(_n int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_object_agg(r.k, coalesce(x ->> 'ok', 'recusa ' || (x - 'msg')::text)) FROM reads r, LATERAL pg_temp.api(_n, r.sql) x $$;
CREATE TEMP TABLE before AS SELECT n, pg_temp.snap(n) j FROM generate_series(2, 10) n WHERE n <> 9;
CREATE FUNCTION pg_temp.changed(_n int) RETURNS text[] LANGUAGE sql AS $$
  SELECT array_agg(a.key ORDER BY a.key) FROM jsonb_each_text(pg_temp.snap(_n)) a JOIN before b ON b.n = _n
   WHERE a.value IS DISTINCT FROM b.j ->> a.key AND a.key <> 'view events_view' $$;
-- Onde a pessoa aparece: pelo id, pelo nome, pelo celular ou pelo e-mail.
CREATE FUNCTION pg_temp.shown(_n int) RETURNS text[] LANGUAGE sql AS $$
  SELECT array_agg(a.key ORDER BY a.key) FROM jsonb_each_text(pg_temp.snap(_n)) a
   WHERE a.value ~* 'marcada|00000000005[01]"|5192039005[01]' AND a.key <> 'view events_view' $$;

-- A massa prova alguma coisa: antes, as leituras têm conteúdo.
SELECT is((SELECT array_agg(k ORDER BY k) FROM before, jsonb_each_text(j) x (k, v) WHERE n = 2 AND v ~ '^recusa .*"state": "(42[^5]|22P|XX|P0)'), NULL,
  'nenhuma chamada do mapa falha por nome, argumento ou tipo errado');
SELECT ok((SELECT bool_and(j ->> k <> '[]' AND j ->> k NOT LIKE 'recusa%') FROM before, unnest(ARRAY['view members_view', 'view cells_view', 'view cell_reports_view',
  'view cell_report_participants_view', 'view roles_view', 'members_list', 'cells_list', 'dashboard_summary', 'dashboard_g12_ranking', 'dashboard_first_access',
  'ministry_tree_nodes', 'ministry_tree_nodes filhos', 'cell_reports_export']) k WHERE n = 2), 'massa: o Administrador lê conteúdo em cada tela');
SELECT ok((SELECT bool_and(coalesce(j ->> 'members_list_count', '') ~ '^\[[1-9][0-9]*\]$') FROM before WHERE n IN (2, 3, 4, 8)), 'massa: a lista de Membros conta para cada persona');

-- ---------------------------------------------------------------------------
-- Uma pessoa em consolidação, só com o cadastro
-- ---------------------------------------------------------------------------
SELECT pg_temp.mark(50, 'Zulmira Marcada');
SELECT is(pg_temp.changed(n), NULL, v) FROM (VALUES
  (3, 'Líder: nenhuma view, lista, contagem, Dashboard, árvore ou exportação muda'),
  (4, 'Membro: nada muda'), (6, 'Professor: nada muda'), (8, 'quem vê a igreja toda e gerencia funções, sem a consolidação: nada muda')) p (n, v);
SELECT is(pg_temp.changed(10), ARRAY['person_options inscrição no evento'], 'Gerenciar Eventos: só o seletor de quem inscrever muda (INS-28)');
SELECT is(pg_temp.changed(7), ARRAY['person_options aluno', 'person_options certificação', 'person_options inscrição na turma'],
  'Gerenciar Escolas: só os seletores de aluno e de certificação mudam (ESC-11, ESC-27)');
SELECT is(pg_temp.changed(5), ARRAY['consolidation_conclude_check', 'consolidation_list', 'consolidation_list_count', 'consolidation_person'],
  'Gerenciar Consolidação: só as leituras da consolidação mudam; os totais dela, não');
SELECT is(pg_temp.changed(2), ARRAY['audit_record_label', 'consolidation_conclude_check', 'consolidation_list', 'consolidation_list_count',
  'consolidation_person', 'person_options aluno', 'person_options certificação', 'person_options inscrição na turma', 'person_options inscrição no evento'],
  'Administrador: só a consolidação, os seletores de Escolas e a Auditoria mudam; nenhum total de Membros');
SELECT is((SELECT (h.g12_level, h.total_disciples, h.total_cells, cardinality(h.ancestor_ids))::text FROM private.member_hierarchy h WHERE h.member_id = pg_temp.m(50)),
  '(,0,0,0)', 'na hierarquia, é um topo sem nível e sem totais');

-- ---------------------------------------------------------------------------
-- Com uma excluída, matrícula, chamada, certificação e a origem
-- ---------------------------------------------------------------------------
SELECT pg_temp.mark(51, 'Zenaide Marcada');
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(51);
SELECT is(pg_temp.changed(8), ARRAY['find_deleted_member_matches'], 'excluída: para quem só gerencia funções, o aviso do cadastro diz que existe, sem nome');
SELECT is(pg_temp.shown(8), NULL, 'e nada mostra quem é');
SELECT pg_temp.enroll(50);
-- Inscrita na turma e no evento, sem login, com comprovante
INSERT INTO public.registrations (id, class_id, event_id, member_id, channel, status, amount, expires_at, enrollment_step, enrollment_id, confirmed_at, consent_version, consent_at) VALUES
  (pg_temp.m(750), pg_temp.m(110), NULL, pg_temp.m(50), 'public', 'confirmed', 0, now(), 'enrolled', pg_temp.m(1050), now(), 'v1', now()),
  (pg_temp.m(751), NULL, pg_temp.m(700), pg_temp.m(50), 'public', 'confirmed', 0, now(), NULL, NULL, now(), 'v1', now());
INSERT INTO public.receipts (registration_id, number, amount, method) VALUES (pg_temp.m(750), 'CON-2027-000001', 0, 'free'), (pg_temp.m(751), 'CON-2027-000002', 0, 'free');
INSERT INTO public.school_attendance (enrollment_id, class_lesson_id, class_id, status) VALUES (pg_temp.m(1050), pg_temp.m(120), pg_temp.m(110), 'present');
INSERT INTO public.member_certifications (id, member_id, school_id, source, completed_on) VALUES (pg_temp.m(130), pg_temp.m(50), pg_temp.m(101), 'manual', '2026-12-01');

SELECT is(pg_temp.shown(3), NULL, 'varredura, Líder: a pessoa não aparece em nada');
SELECT is(pg_temp.shown(4), NULL, 'varredura, Membro: em nada');
SELECT is(pg_temp.shown(8), NULL, 'varredura, igreja toda e funções: em nada');
SELECT is(pg_temp.shown(6), ARRAY['class_registrations_teacher_list', 'view school_attendance_view', 'view school_enrollments_view'], 'varredura, professor: só os inscritos, os alunos e a chamada da turma dele (ESC-29)');
SELECT is(pg_temp.shown(10), ARRAY['person_options inscrição no evento', 'registration_receipt', 'registrations_list evento'], 'varredura, Gerenciar Eventos: só os inscritos do evento, o comprovante e o seletor');
SELECT is(pg_temp.shown(7), ARRAY['class_registrations_teacher_list', 'person_options aluno', 'person_options certificação', 'person_options inscrição na turma', 'registrations_list turma', 'view member_certifications_view', 'view school_attendance_view', 'view school_enrollments_view'],
  'varredura, Gerenciar Escolas: os alunos, as inscrições, a chamada, a certificação e os seletores');
SELECT is(pg_temp.shown(5), ARRAY['consolidation_conclude_check', 'consolidation_list', 'consolidation_person', 'view member_certifications_view'],
  'varredura, Gerenciar Consolidação: a lista e a certificação (ESC-30 c)');
SELECT is(pg_temp.shown(2), ARRAY['audit_record_label', 'class_registrations_teacher_list', 'consolidation_conclude_check', 'consolidation_list', 'consolidation_person', 'find_deleted_member_matches',
  'person_options aluno', 'person_options certificação', 'person_options inscrição na turma', 'person_options inscrição no evento', 'registration_receipt', 'registrations_list evento',
  'registrations_list turma', 'view member_certifications_view', 'view members_deleted_view', 'view school_attendance_view', 'view school_enrollments_view'],
  'varredura, Administrador: a lista fechada de onde a pessoa pode aparecer');
SELECT is((SELECT array_agg(x.k ORDER BY x.k) FROM before b, jsonb_each_text(pg_temp.snap(2)) x (k, v)
            WHERE b.n = 2 AND x.v IS DISTINCT FROM b.j ->> x.k AND x.k ~ '^(members_list|cell|dashboard|ministry|viewer|role|view (members|cells|cell_reports|cell_report_participants|roles)_view)'),
  NULL, 'com matrícula e certificação, os números e as telas atuais continuam iguais');
SELECT ok((pg_temp.snap(2) ->> 'view events_view') ~ 'cadastro em consolidação de Zulmira Marcada', 'a Auditoria registra, para quem a vê (GER-05)');
SELECT is((SELECT bool_or((to_jsonb(v) ->> 'member_in_consolidation')::boolean) FROM public.member_certifications_view v), NULL, 'sem sessão, nada');
SELECT is(pg_temp.api(7, format('SELECT member_in_consolidation FROM public.school_enrollments_view WHERE member_id = %L', pg_temp.m(50))) ->> 'ok', 'true', 'a turma sabe da marca');

-- As políticas da tabela
SELECT is(pg_temp.api(n, format('WITH u AS (UPDATE public.members SET notes = ''x'' WHERE id = %L RETURNING id) SELECT count(*) FROM u', pg_temp.m(50))) ->> 'ok', '0',
  'persona ' || n || ': o PATCH na tabela não alcança a pessoa') FROM unnest(ARRAY[2, 3, 5]) n;

SELECT is((SELECT count(*)::int FROM private.member_hierarchy_drift()), 0, 'a hierarquia confere');
SELECT is((SELECT count(*)::int FROM private.consolidation_problems()), 0, 'consolidation_problems vazia');
SELECT is((SELECT count(*)::int FROM private.member_rule_violations()), 0, 'member_rule_violations vazia');

-- O teste pega: uma view nova que não decide sobre a marca
CREATE VIEW public.con01_probe_view WITH (security_barrier = true, security_invoker = false) AS SELECT id, name FROM public.members WHERE deleted_at IS NULL;
GRANT SELECT ON public.con01_probe_view TO authenticated;
INSERT INTO reads VALUES ('view con01_probe_view', 'SELECT jsonb_agg(to_jsonb(v))::text FROM public.con01_probe_view v');
SELECT is(pg_temp.shown(4), ARRAY['view con01_probe_view'], 'prova do inventário: uma view nova sem a decisão aparece na varredura');

SELECT * FROM finish();
ROLLBACK;
