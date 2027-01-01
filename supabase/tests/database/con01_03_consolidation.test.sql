-- CON.01 (tarefas 7 e 8): a lista, a edição, a exclusão, a restauração e a conclusão (GER-07, DT-EE-12,
-- DT-EE-13). Spec: docs/specs/escolas-e-eventos.md (apps-mci). Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(93);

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

SELECT pg_temp.mark(50, 'Zulmira Marcada'), pg_temp.mark(51, 'Zenaide Marcada'), pg_temp.mark(52, 'Ágata Marcada');
SET LOCAL session_replication_role = replica;   -- a data de cadastro é do carimbo
UPDATE public.members SET created_at = CASE id WHEN pg_temp.m(52) THEN '2027-01-02 12:00-03' ELSE '2027-01-01 12:00-03' END::timestamptz WHERE id IN (pg_temp.m(50), pg_temp.m(51), pg_temp.m(52));
SET LOCAL session_replication_role = origin;
UPDATE public.members SET cpf = '52998224725', street = 'Rua Um' WHERE id = pg_temp.m(50);
SELECT pg_temp.enroll(50), pg_temp.enroll(51);

-- GER-02: cada RPC × quem não tem a permissão (a Líder, a Membro, Escolas, Funções) e anon
CREATE TEMP TABLE rpc (k text, sql text); INSERT INTO rpc VALUES
  ('list', 'SELECT count(*) FROM public.consolidation_list()'), ('count', 'SELECT public.consolidation_list_count()'),
  ('person', format('SELECT count(*) FROM public.consolidation_person(%L)', pg_temp.m(50))), ('leaders', 'SELECT count(*) FROM public.consolidation_leader_options()'),
  ('save', format('SELECT public.save_consolidation_person(%L, ''{"name": "Outra Marcada"}'')', pg_temp.m(50))),
  ('delete', format('SELECT public.delete_consolidation_person(%L)::text', pg_temp.m(51))),
  ('check', format('SELECT public.consolidation_conclude_check(%L, %L)', pg_temp.m(50), pg_temp.m(3))),
  ('conclude', format('SELECT public.conclude_consolidation(%L, %L)', pg_temp.m(50), pg_temp.m(3)));
SELECT is((SELECT array_agg(DISTINCT pg_temp.res(n, sql)) FROM rpc, unnest(ARRAY[3, 4, 7, 8, NULL]) n), ARRAY['42501'], 'sem Gerenciar Consolidação, as oito RPCs recusam com 42501');
SELECT is((SELECT array_agg(k ORDER BY k) FROM rpc WHERE k IN ('list', 'count', 'person', 'leaders', 'check') AND pg_temp.res(5, sql) = 'ok'),
  ARRAY['check', 'count', 'leaders', 'list', 'person'], 'com ela, as leituras respondem');
SELECT is(pg_temp.res(2, format('SELECT public.consolidation_discard_account(%L)', pg_temp.m(50))), '42501', 'desfazer a conta: nem a Administrador, pela API');

-- Lista
SELECT is(pg_temp.api(5, 'SELECT string_agg(name, '','' ORDER BY o) FROM public.consolidation_list() WITH ORDINALITY x (a, name, c, d, e, f, g, h, o)') ->> 'ok',
  'Ágata Marcada,Zulmira Marcada,Zenaide Marcada', 'os mais recentes primeiro; no empate, o id');
SELECT is((pg_temp.api(5, 'SELECT to_jsonb(x) FROM public.consolidation_list(''{%zulmira%}'') x') ->> 'ok')::jsonb - 'created_at',
  jsonb_build_object('member_id', pg_temp.m(50), 'name', 'Zulmira Marcada', 'mobile_whatsapp', '51920390050', 'email', 'marcada50@exemplo.com',
    'registration_source', 'class_registration', 'registration_source_id', pg_temp.m(110), 'registration_source_name', 'Con Escola · T1'), 'nome, contato e a origem pelo nome');
SELECT is(pg_temp.api(5, 'SELECT string_agg(name, '','') FROM public.consolidation_list(NULL, NULL, 1, 1)') ->> 'ok', 'Zulmira Marcada', 'página');
SELECT is(pg_temp.api(5, format('SELECT public.consolidation_list_count(%L, %L)', s, o)) ->> 'ok', n, 'total: ' || coalesce(s, '-') || ' ' || coalesce(o, '-'))
  FROM (VALUES (NULL, NULL, '3'), ('{%marcada%,%agata%}', NULL, '1'), (NULL, '{class_registration}', '3'), (NULL, '{event_registration,manual}', '0'), ('{%lívia%}', NULL, '0')) c (s, o, n);
SELECT is(pg_temp.res(5, 'SELECT public.consolidation_list_count(''{%a%,%b%,%c%,%d%,%e%,%f%}'')'), 'invalid_search/search', 'busca com mais de 5 palavras');
UPDATE public.school_classes SET deleted_at = now() WHERE id = pg_temp.m(110);
SELECT is(pg_temp.api(5, 'SELECT count(registration_source_name) || '' '' || count(registration_source) FROM public.consolidation_list()') ->> 'ok', '0 3', 'GER-08: turma excluída, a origem fica sem o nome');
UPDATE public.school_classes SET deleted_at = NULL WHERE id = pg_temp.m(110);

-- Formulário
SELECT is((SELECT jsonb_build_array(x -> 'sensitive_visible', x -> 'cpf', x -> 'street', x -> 'mobile_whatsapp', x -> 'neighborhood')
             FROM (SELECT (pg_temp.api(n, format('SELECT to_jsonb(p) FROM public.consolidation_person(%L) p', pg_temp.m(50))) ->> 'ok')::jsonb x) y), e::jsonb, d)
  FROM (VALUES (5, '[false, null, null, "51920390050", "Bairro Marcada"]', 'sem Ver Dados Sensíveis: CPF e endereço nulos, o contato não'),
               (2, '[true, "52998224725", "Rua Um", "51920390050", "Bairro Marcada"]', 'com ela: tudo')) c (n, e, d);
SELECT is(pg_temp.res(5, format('SELECT count(*) FROM public.consolidation_person(%L)', pg_temp.m(n))), 'consolidation_person_not_found', 'persona ' || n || ' não está em consolidação')
  FROM unnest(ARRAY[4, 999]) n;

-- Edição
CREATE FUNCTION pg_temp.save(_n int, _who int, _p text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN r ->> 'ok' ELSE (r ->> 'code') || coalesce('/' || (r ->> 'field'), '/' || (r ->> 'fields'), '') END
    FROM pg_temp.api(_n, format('SELECT public.save_consolidation_person(%L, %L)', pg_temp.m(_who), _p)) r $$;
SELECT is(pg_temp.save(5, 50, p), e, d) FROM (VALUES
  ('{"name": " Zulmira  Nova Marcada ", "city": "Canoas"}', 'true', 'corrige, normalizado'), ('{"name": "Zulmira Nova Marcada"}', 'false', 'nada mudou'), ('{}', 'false', 'vazio: nada mudou'),
  ('{"cpf": "11144477735", "street": "Rua Outra"}', 'false', 'dado que ela não vê é ignorado'),
  ('{"name": "Zulmira"}', 'name_invalid/name', 'as regras do cadastro valem'), ('{"gender": null}', 'gender_required/gender', 'sexo obrigatório'),
  ('{"mobile_whatsapp": "51920390003"}', 'value_in_use/["mobile"]', 'o celular de outro'), ('{"mobile_whatsapp": null, "email": ""}', 'true', 'sobra o CPF como identificação'),
  ('{"leader_id": null}', 'invalid_input/leader_id', 'dado ministerial não entra'), ('{"in_consolidation": false}', 'invalid_input/in_consolidation', 'nem a marca'), ('[]', 'invalid_input', 'não é objeto')) c (p, e, d);
SELECT is((SELECT concat_ws('|', name, city, cpf, street, mobile_whatsapp, email) FROM public.members WHERE id = pg_temp.m(50)), 'Zulmira Nova Marcada|Canoas|52998224725|Rua Um', 'o que ficou');
SELECT is(pg_temp.save(2, 50, '{"street": "Rua Dois", "mobile_whatsapp": "51920390050"}'), 'true', 'quem vê o endereço o corrige');
SELECT is(pg_temp.save(5, 4, '{"name": "Mara Outra"}'), 'consolidation_person_not_found', 'um membro não é editado por aqui');
SELECT is((SELECT array_agg(DISTINCT actor_user_id) FROM public.events WHERE entity_id = pg_temp.m(50) AND action = 'update' AND actor_user_id IS NOT NULL), ARRAY[pg_temp.m(2), pg_temp.m(5)], 'Auditoria com o autor');

-- Exclusão e restauração
SELECT is(pg_temp.res(5, format('SELECT public.delete_consolidation_person(%L)::text', pg_temp.m(51))), 'person_has_active_enrollment', 'com matrícula em andamento, não');
SELECT is(pg_temp.api(5, format('SELECT public.delete_consolidation_person(%L)::text', pg_temp.m(51))) -> 'classes', '["Con Escola · T1"]', 'e diz a turma');
SELECT is(pg_temp.res(2, format('SELECT public.remove_enrollment(%L)::text', pg_temp.m(1051))), 'ok', 'removida da turma');
SELECT is(pg_temp.res(5, format('SELECT public.delete_consolidation_person(%L)::text', pg_temp.m(51))), 'ok', 'exclui');
SELECT is((SELECT deleted_by FROM public.members WHERE id = pg_temp.m(51) AND deleted_at IS NOT NULL AND in_consolidation), pg_temp.m(5), 'exclusão lógica, com quem excluiu');
SELECT is(pg_temp.res(5, format('SELECT public.delete_consolidation_person(%L)::text', pg_temp.m(n))), 'consolidation_person_not_found', 'persona ' || n || ': nada a excluir') FROM unnest(ARRAY[51, 4]) n;
SELECT is(pg_temp.api(5, 'SELECT public.consolidation_list_count()') ->> 'ok', '2', 'sai da lista');
SELECT is(pg_temp.api(n, 'SELECT count(*) FROM public.members_deleted_view WHERE in_consolidation') ->> 'ok', e, d) FROM (VALUES (2, '1', 'excluídos: a Administrador vê'), (8, '0', 'sem a consolidação, não')) c (n, e, d);
SELECT is(pg_temp.res(8, format('SELECT count(*) FROM public.restore_member(%L)', pg_temp.m(51))), 'not_found', 'nem restaura');
SELECT is((pg_temp.api(2, format('SELECT to_jsonb(r) FROM public.restore_member(%L) r', pg_temp.m(51))) ->> 'ok')::jsonb,
  '{"role_name": null, "previous_leader_name": null, "restored_without_leader": false, "role_reset_to_default": false}'::jsonb, 'restaura');
SELECT is((SELECT concat_ws('|', in_consolidation, deleted_at, role_id, leader_id) FROM public.members WHERE id = pg_temp.m(51)), 't', 'e volta para a consolidação, sem função nem líder');
SELECT is(pg_temp.res(2, format('SELECT count(*) FROM public.restore_member(%L)', pg_temp.m(51))), 'not_deleted', 'de novo: não está excluída');
SELECT is(pg_temp.res(8, format('SELECT count(*) FROM public.restore_member(%L)', pg_temp.m(51))), 'not_found', 'e quem não a vê não fica sabendo');

SET LOCAL ROLE service_role;
SELECT lives_ok('SELECT * FROM public.members_view LIMIT 1', 'a chave secreta continua lendo a members_view inteira');
RESET ROLE;

-- Líderes: a igreja toda, só ativos
SELECT is(pg_temp.api(5, 'SELECT string_agg(name, '','' ORDER BY o) FROM public.consolidation_leader_options(''{%con%}'') WITH ORDINALITY x (id, name, o)') ->> 'ok',
  'Adão Con,Cora Con,Gil Con,Lívia Con,Mara Con,Rui Con,Saulo Con,Téo Con', 'sem a inativa e sem quem está em consolidação');

-- Conclusão: a conferência
CREATE FUNCTION pg_temp.conclude(_n int, _who int, _leader int, _check boolean DEFAULT false) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN r ->> 'ok' ELSE coalesce((r ->> 'code') || coalesce('/' || (r ->> 'field'), ''), r ->> 'state') END
    FROM pg_temp.api(_n, format(CASE WHEN _check THEN 'SELECT public.consolidation_conclude_check(%L, %L) ->> ''status''' ELSE 'SELECT public.conclude_consolidation(%L, %L)' END,
                                pg_temp.m(_who), pg_temp.m(_leader))) r $$;
SELECT is(pg_temp.conclude(5, w, l, c), e, d || CASE WHEN c THEN ' (conferência)' ELSE ' (gravação)' END)
  FROM (VALUES (50, NULL, 'leader_required/leader_id', 'sem líder'), (4, 3, 'consolidation_person_not_found', 'um membro'), (999, 3, 'consolidation_person_not_found', 'ninguém'),
               (50, 9, 'leader_not_available/leader_id', 'líder inativo'), (50, 51, 'leader_not_available/leader_id', 'líder em consolidação'), (50, 50, 'leader_not_available/leader_id', 'ela mesma'),
               (50, 999, 'leader_not_available/leader_id', 'líder que não existe')) x (w, l, e, d), unnest(ARRAY[true, false]) c;
SELECT is(pg_temp.api(5, format('SELECT public.consolidation_conclude_check(%L, NULL)', pg_temp.m(50))) ->> 'msg', 'Escolha o líder para concluir a consolidação.', 'o texto do spec');
SELECT is(pg_temp.conclude(5, 50, 3, true), 'ready', 'pronta: o líder pode ser de outro ministério');
DELETE FROM public.role_permissions WHERE role_id = pg_temp.m(905) AND permission = 'edit_own_data';
SELECT is(pg_temp.conclude(5, 50, 3, c), 'default_role_not_covered', 'RN-19: quem não cobre a função padrão não conclui') FROM unnest(ARRAY[true, false]) c;
INSERT INTO public.role_permissions VALUES (gen_random_uuid(), pg_temp.m(905), 'edit_own_data') ON CONFLICT DO NOTHING;

-- A conta
CREATE FUNCTION pg_temp.account(_n int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (pg_temp.m(_n), public.member_account_email(pg_temp.m(_n)), now()) $$;
SELECT is(pg_temp.conclude(5, 50, 3), 'account_not_ready', 'sem conta, não conclui');
SELECT pg_temp.account(50);
SELECT is(pg_temp.conclude(5, 50, 3), 'account_not_ready', 'com a conta sem senha, também não');
-- As RPCs de Membros não alcançam quem está em consolidação, nem com uma conta que sobrou.
SELECT is(pg_temp.res(2, format('SELECT public.delete_member(%L)::text', pg_temp.m(50))), pg_temp.res(2, format('SELECT public.delete_member(%L)::text', pg_temp.m(999))), 'delete_member: como quem não existe');
SELECT is(pg_temp.res(2, format('SELECT public.reset_member_password(%L)::text', pg_temp.m(50))), pg_temp.res(2, format('SELECT public.reset_member_password(%L)::text', pg_temp.m(999))), 'reset_member_password: idem');
SET LOCAL ROLE service_role;
SELECT public.set_initial_password(pg_temp.m(50), pg_temp.m(50), '', NULL, NULL, NULL, NULL);
SELECT is((SELECT (r ->> 'result') FROM public.sign_in_attempt('51920390050', '123456', '203.0.113.8') r), 'invalid', 'DT-EE-13: a conta que sobrou não entra');
SELECT is(public.consolidation_discard_account(pg_temp.m(50)), true, 'desfaz a conta de quem continua em consolidação');
SELECT is(public.consolidation_discard_account(pg_temp.m(50)), false, 'sem conta, nada a desfazer');
SELECT is(public.consolidation_discard_account(pg_temp.m(4)), false, 'a de um membro nunca');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM auth.users WHERE id IN (pg_temp.m(4), pg_temp.m(50))) || ' ' || (SELECT count(*) FROM private.account_passwords WHERE auth_user_id = pg_temp.m(50)), '1 0', 'a senha sai junto');

-- A gravação
SELECT pg_temp.account(50);
SET LOCAL ROLE service_role;
SELECT public.set_initial_password(pg_temp.m(50), pg_temp.m(50), '', NULL, NULL, NULL, NULL);
RESET ROLE;
CREATE TEMP TABLE totals AS SELECT member_id, total_disciples FROM private.member_hierarchy WHERE member_id IN (pg_temp.m(1), pg_temp.m(3));
INSERT INTO public.member_certifications (id, member_id, school_id, source, completed_on) VALUES (pg_temp.m(130), pg_temp.m(50), pg_temp.m(101), 'manual', '2026-12-01');
SELECT is(pg_temp.conclude(5, 50, 3), 'false', 'conclui');
SELECT is((SELECT concat_ws('|', in_consolidation, leader_id = pg_temp.m(3), has_leadership, role_id = public.default_role_id(), auth_user_id = id, is_active, registration_source, registration_source_id = pg_temp.m(110))
             FROM public.members WHERE id = pg_temp.m(50)), 'f|t|t|t|t|t|class_registration|t', 'líder, função padrão e conta; a origem fica');
SELECT is((SELECT array_agg(h.total_disciples - t.total_disciples) FROM totals t JOIN private.member_hierarchy h USING (member_id)), ARRAY[1, 1], 'os totais do líder e de quem está acima sobem');
SELECT is((SELECT (SELECT status::text FROM public.school_enrollments WHERE id = pg_temp.m(1050)) || ' ' || (SELECT count(*) FROM public.member_certifications WHERE member_id = pg_temp.m(50))), 'in_progress 1', 'matrícula e certificação continuam');
SELECT is((SELECT description FROM public.events WHERE entity_id = pg_temp.m(50) ORDER BY occurred_at DESC, seq DESC LIMIT 1), 'Concluiu a consolidação de Zulmira Nova Marcada', 'Auditoria');
SELECT is(pg_temp.conclude(5, 50, 3, c), e, 'de novo, com o mesmo líder: repetição') FROM (VALUES (true, 'concluded'), (false, 'true')) x (c, e);
SELECT is(pg_temp.conclude(5, 50, 1, c), 'consolidation_already_concluded', 'com outro líder: já foi concluída') FROM unnest(ARRAY[true, false]) c;
SET LOCAL ROLE service_role;
SELECT is(public.consolidation_discard_account(pg_temp.m(50)), false, 'depois de concluída, a conta não é desfeita');
RESET ROLE;
SELECT is(pg_temp.api(3, format('SELECT registration_source || '' '' || registration_source_name FROM public.members_view WHERE id = %L', pg_temp.m(50))) ->> 'ok', 'class_registration Con Escola · T1', 'a líder a vê em Membros, com a origem');
SELECT is(pg_temp.api(2, format('SELECT string_agg(name, '','') FROM public.members_list(_registration_sources => %L)', '{class_registration,event_registration}')) ->> 'ok', 'Zulmira Nova Marcada', 'GER-08: o filtro de origem');
SELECT is(pg_temp.api(2, 'SELECT public.members_list_count() - public.members_list_count(_registration_sources => ''{manual,legacy_import}'')') ->> 'ok', '1', 'as outras origens são o resto; lista vazia ou nula não filtra');
SELECT is(pg_temp.api(2, 'SELECT public.members_list_count() - public.members_list_count(_registration_sources => ''{}'')') ->> 'ok', '0', 'filtro vazio');
SET LOCAL ROLE service_role;
SELECT is((SELECT (r ->> 'result') FROM public.sign_in_attempt('51920390050', '123456', '203.0.113.9') r), 'ok', 'entra com o celular e a senha inicial');
RESET ROLE;
SELECT is((SELECT must_change::text FROM private.account_passwords WHERE auth_user_id = pg_temp.m(50)), 'true', 'e troca a senha no primeiro acesso');
SELECT is((SELECT count(*)::int FROM private.member_hierarchy_drift()) + (SELECT count(*)::int FROM private.consolidation_problems()) + (SELECT count(*)::int FROM private.member_rule_violations()), 0, 'as conferências continuam vazias');

SELECT * FROM finish();
ROLLBACK;
