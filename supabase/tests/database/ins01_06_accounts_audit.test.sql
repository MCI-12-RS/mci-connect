-- INS.01 (tarefa 10): login, reconciliação, funções semeadas, agendador, Auditoria e integridade.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). GER-02, GER-03, GER-06, INS-14, INS-15; DT-EE-08, DT-EE-09, DT-EE-16.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(24);

-- m = membros (e contas e sessões, com o mesmo id), escolas, turmas e eventos.
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('15010000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.role(_name text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.roles WHERE name = _name $$;
-- CPF válido e único por número.
CREATE FUNCTION pg_temp.cpf(_n int) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE _b text := lpad((715000000 + _n)::text, 9, '0'); _s int; _d int;
BEGIN
  FOR _r IN 10..11 LOOP
    SELECT sum(substr(_b, i, 1)::int * (_r + 1 - i)) INTO _s FROM generate_series(1, _r - 1) i;
    _d := (_s * 10) % 11 % 10;
    _b := _b || _d;
  END LOOP;
  RETURN _b;
END $$;
-- Executa _sql (um SELECT de um valor) como o membro _n (nulo = anon; 0 = service_role): { ok } ou a recusa.
CREATE FUNCTION pg_temp.api(_n int, _sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _out text; _state text; _detail text; _msg text; _role text := CASE WHEN _n IS NULL THEN 'anon' WHEN _n = 0 THEN 'service_role' ELSE 'authenticated' END;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN _role <> 'authenticated' THEN json_build_object('role', _role)::text ELSE
    json_build_object('sub', pg_temp.m(_n), 'role', 'authenticated', 'session_id', pg_temp.m(_n))::text END, true);
  EXECUTE 'SET LOCAL ROLE ' || _role;
  BEGIN
    EXECUTE _sql INTO _out;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN jsonb_build_object('ok', _out);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL, _msg = MESSAGE_TEXT;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN jsonb_build_object('state', _state, 'msg', _msg) || CASE WHEN _detail LIKE '{%' THEN _detail::jsonb ELSE '{}' END;
  END;
END $$;
-- "ok", o SQLSTATE, ou "code/field" da recusa (nos lotes, os códigos dos itens).
CREATE FUNCTION pg_temp.res(_n int, _sql text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN 'ok'
              WHEN r ? 'items' THEN 'batch/' || (SELECT string_agg(i ->> 'code', ',' ORDER BY i ->> 'code') FROM jsonb_array_elements(r -> 'items') i)
              WHEN r ? 'code' THEN (r ->> 'code') || coalesce('/' || (r ->> 'field'), '')
              ELSE r ->> 'state' END
    FROM pg_temp.api(_n, _sql) r $$;
-- O valor devolvido, como jsonb.
CREATE FUNCTION pg_temp.val(_n int, _sql text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN to_jsonb(r ->> 'ok') ELSE r END FROM pg_temp.api(_n, _sql) r $$;
CREATE FUNCTION pg_temp.obj(_n int, _sql text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT CASE WHEN r ? 'ok' THEN (r ->> 'ok')::jsonb ELSE r END FROM pg_temp.api(_n, _sql) r $$;
CREATE FUNCTION pg_temp.msg(_n int, _sql text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.api(_n, _sql) ->> 'msg' $$;
CREATE FUNCTION pg_temp.try(_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _state text; _detail text;
BEGIN
  EXECUTE _sql; RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL;
  RETURN CASE WHEN _detail LIKE '{%' THEN (_detail::jsonb ->> 'code') || coalesce('/' || (_detail::jsonb ->> 'field'), '') ELSE _state END;
END $$;
-- A configuração de inscrição: gratuita, de membros e sem limite, com o que _over trocar.
CREATE FUNCTION pg_temp.cfg(_over jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT quote_literal('{"is_open": true, "enrollment_mode": "automatic", "accepts_guests": false, "prices": [{"amount": 0, "until": null}]}'::jsonb || _over) $$;
CREATE FUNCTION pg_temp.ev_cfg(_over jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT quote_literal('{"accepts_guests": false, "prices": [{"amount": 0, "until": null}]}'::jsonb || _over) $$;
-- Uma pessoa informada por CPF.
CREATE FUNCTION pg_temp.person(_n int, _over jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT quote_literal(jsonb_build_object('name', 'Nova Pessoa' || chr(64 + _n % 26 + 1), 'gender', 'M', 'birth_date', '2000-01-15', 'cpf', pg_temp.cpf(_n),
                                          'mobile_whatsapp', '5198' || lpad((8000000 + _n)::text, 7, '0'), 'declared_guest', true) || _over) || '::jsonb' $$;

-- ---------------------------------------------------------------------------
-- Massa
--  1 Saulo (pastor)     2 Adão (Administrador)           3 João (G12) e 4 Maria (G12), casados   5 Bruno (Membro, completo)
--  6 Ana (Criador de eventos)   7 Gil (Gerenciador)      8 Davi (Diretor de escolas)             9 Lia (Líder, professora de T1)
-- 10 Inês (inativa)    11 Rute (completa)               12 Edu (sem nascimento)                 13 Felipe (líder de célula, de Maria)
-- 14 Zeca (excluído)   15 Nina (só "Ver Dados Sensíveis" e "Gerenciar Eventos")
-- ---------------------------------------------------------------------------
INSERT INTO public.roles (id, name) VALUES (pg_temp.m(915), 'Ins sensível');
INSERT INTO public.role_permissions (role_id, permission) VALUES (pg_temp.m(915), 'manage_events'), (pg_temp.m(915), 'view_sensitive_data');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, is_active, mobile_whatsapp, cpf, birth_date, role_id)
SELECT pg_temp.m(p.n), p.name, p.gender, p.n = 1, pg_temp.m(p.leader), p.n <> 1, p.n <> 10, '5198' || lpad((7000000 + p.n)::text, 7, '0'),
       pg_temp.cpf(p.n), CASE WHEN p.n <> 12 THEN p.birth::date END, p.role_id
  FROM (VALUES
    (1, 'Saulo Ins', 'M', NULL::int, '1970-01-01', pg_temp.role('Membro')), (2, 'Adão Ins', 'M', 1, '1980-01-01', pg_temp.role('Administrador')),
    (3, 'João Ins', 'M', 1, '1980-02-01', pg_temp.role('Membro')), (4, 'Maria Ins', 'F', 1, '1982-02-01', pg_temp.role('Membro')),
    (5, 'Bruno Lima Ins', 'M', 3, '2000-03-10', pg_temp.role('Membro')), (6, 'Ana Ins', 'F', 3, '1990-01-01', pg_temp.role('Criador de eventos')),
    (7, 'Gil Ins', 'M', 3, '1991-01-01', pg_temp.role('Gerenciador de eventos')), (8, 'Davi Ins', 'M', 3, '1992-01-01', pg_temp.role('Diretor de escolas')),
    (9, 'Lia Ins', 'F', 4, '1993-01-01', pg_temp.role('Líder')), (10, 'Inês Ins', 'F', 4, '1994-01-01', pg_temp.role('Membro')),
    (11, 'Rute Souza Ins', 'F', 4, '1995-06-20', pg_temp.role('Membro')), (12, 'Edu Ins', 'M', 4, NULL, pg_temp.role('Membro')),
    (13, 'Felipe Rocha Ins', 'M', 4, '1996-01-01', pg_temp.role('Membro')), (14, 'Zeca Ins', 'M', 4, '1997-01-01', NULL),
    (15, 'Nina Ins', 'F', 4, '1998-01-01', pg_temp.m(915))
  ) p (n, name, gender, leader, birth, role_id)
 ORDER BY p.leader NULLS FIRST, p.n;
UPDATE public.members SET spouse_id = pg_temp.m(4) WHERE id = pg_temp.m(3);
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(14);
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'ins01-' || n || '@teste.invalid', now() FROM generate_series(1, 15) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(1, 15) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(1, 15) n WHERE n <> 14);
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, neighborhood, street)
VALUES (pg_temp.m(200), pg_temp.m(13), pg_temp.m(11), pg_temp.m(11), 'Evangelística', 'Quarta', '20:00', 'Centro', 'Rua Secreta'),
       (pg_temp.m(201), pg_temp.m(2), pg_temp.m(11), pg_temp.m(11), 'Evangelística', 'Terça', '20:00', 'Norte', 'Rua Outra');

-- Escolas: E1 (100, prefixo UV), E2 (101, exige E1). Turmas de 30 a 60 dias daqui: T1 (110) e T2 (111) de E1, T3 (112) de E2.
INSERT INTO public.schools (id, name, receipt_prefix) VALUES (pg_temp.m(100), 'Ins Escola Um', 'UV'), (pg_temp.m(101), 'Ins Escola Dois', NULL);
INSERT INTO public.school_lessons (school_id, position) VALUES (pg_temp.m(100), 1), (pg_temp.m(101), 1);
INSERT INTO public.school_prerequisites (school_id, required_school_id) VALUES (pg_temp.m(101), pg_temp.m(100));
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date)
SELECT pg_temp.m(c.id), pg_temp.m(c.school), c.name, public.sp_today() + 30, public.sp_today() + 60
  FROM (VALUES (110, 100, 'T1'), (111, 100, 'T2'), (112, 101, 'T3')) c (id, school, name);
INSERT INTO public.school_class_teachers (class_id, member_id) VALUES (pg_temp.m(110), pg_temp.m(9)), (pg_temp.m(111), pg_temp.m(13)), (pg_temp.m(112), pg_temp.m(13));
-- Salva a turma _class (na escola _school, com o professor _teacher) com a configuração _cfg, como Davi.
CREATE FUNCTION pg_temp.save_class(_class int, _cfg text, _by int DEFAULT 8) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.res(_by, format('SELECT public.save_school_class(%L, %L, %L, %L, %L, NULL, NULL, NULL, NULL, ARRAY[%L]::uuid[], %s)',
           c.id, c.school_id, c.name, c.start_date, c.end_date, t.member_id, _cfg))
    FROM public.school_classes c JOIN public.school_class_teachers t ON t.class_id = c.id WHERE c.id = pg_temp.m(_class) LIMIT 1 $$;
-- Cria um evento (como _by) a _days dias daqui, às 19h, e devolve o id ou a recusa.
CREATE FUNCTION pg_temp.new_event(_title text, _cfg text, _days int DEFAULT 20, _by int DEFAULT 6) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(r ->> 'ok', r ->> 'code', r ->> 'state')
    FROM pg_temp.api(_by, format('SELECT public.save_church_event(NULL, %L, ''Descrição'', %L, NULL, ''Templo'', NULL, NULL, %s)',
           _title, (public.sp_today() + _days)::timestamp + time '19:00', _cfg)) r $$;
CREATE FUNCTION pg_temp.ev(_title text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.church_events WHERE title = _title ORDER BY created_at DESC LIMIT 1 $$;
-- Inscreve: canal self, other ou staff; _id é o número da inscrição.
CREATE FUNCTION pg_temp.sub(_by int, _id int, _kind text, _target uuid, _channel text, _member int DEFAULT NULL, _person text DEFAULT 'NULL') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.obj(_by, format('SELECT public.registration_submit(%L, %L, %L, %L, %L, %s, %s)', pg_temp.m(5000 + _id), _kind, _target, _channel,
           pg_temp.m(_member), _person, CASE WHEN _person = 'NULL' THEN 'NULL' ELSE '''v1''' END)) $$;
CREATE FUNCTION pg_temp.out(_r jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN _r ? 'registration' THEN concat_ws('/', CASE WHEN (_r ->> 'created')::boolean THEN 'new' ELSE 'same' END, _r #>> '{registration,status}', _r #>> '{registration,enrollment_step}')
              WHEN _r ? 'code' THEN (_r ->> 'code') || coalesce('/' || (_r ->> 'field'), '') ELSE _r ->> 'state' END $$;
-- Liga os pagamentos só nesta transação, para exercitar a que aguarda. A fase de pagamento troca a função.
CREATE FUNCTION pg_temp.payments(_on boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('CREATE OR REPLACE FUNCTION private.registration_payments_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path = '''' AS ''SELECT %s''', _on::text);
END $$;

-- ===========================================================================
-- 1. Login: quem está Em Consolidação não participa da busca
-- ===========================================================================
-- Um número de 11 dígitos que é ao mesmo tempo o CPF de Bruno e um celular possível
CREATE FUNCTION pg_temp.cpf_as_mobile() RETURNS text LANGUAGE sql AS $$
  SELECT c FROM (SELECT b || d1 || ((11 - ((SELECT sum(substr(b || d1, i, 1)::int * (12 - i)) FROM generate_series(1, 10) i) % 11)) % 11 % 10) AS c
                   FROM (SELECT b, ((11 - ((SELECT sum(substr(b, i, 1)::int * (11 - i)) FROM generate_series(1, 9) i) % 11)) % 11 % 10) AS d1
                           FROM (SELECT '5198' || lpad(n::text, 5, '0') AS b FROM generate_series(10000, 10200) n) x) y) z
   WHERE public.is_valid_cpf(c) LIMIT 1 $$;
UPDATE public.members SET cpf = pg_temp.cpf_as_mobile() WHERE id = pg_temp.m(5);
SELECT private.write_password(pg_temp.m(5), pg_temp.m(5), 'Segredo-2027', NULL);
INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, cpf, birth_date, in_consolidation, registration_source, registration_source_id)
VALUES (pg_temp.m(30), 'Par Marcada', 'F', false, pg_temp.cpf_as_mobile(), pg_temp.cpf(30), '1990-01-01', true, 'class_registration', pg_temp.m(110));
SELECT is((SELECT outcome || '/' || (member_id = pg_temp.m(5)) || '/' || identifier_type FROM private.sign_in_lookup('cpf_or_mobile', NULL, pg_temp.cpf_as_mobile(), pg_temp.cpf_as_mobile(), public.mobile_match_key(pg_temp.cpf_as_mobile()))), 'found/true/cpf', 'o CPF do membro igual ao celular de quem está Em Consolidação: acha o membro');
SELECT is((SELECT r ->> 'result' FROM public.sign_in_attempt(pg_temp.cpf_as_mobile(), 'Segredo-2027', '203.0.113.50') r), 'ok', 'e o login dele funciona');
SELECT is((SELECT outcome FROM private.sign_in_lookup('cpf', NULL, pg_temp.cpf(30), NULL, NULL)), 'not_found', 'a pessoa em consolidação não é achada');
UPDATE public.members SET in_consolidation = false, has_leadership = true, leader_id = pg_temp.m(4) WHERE id = pg_temp.m(30);
SELECT is((SELECT outcome FROM private.sign_in_lookup('cpf', NULL, pg_temp.cpf(30), NULL, NULL)), 'found', 'concluída, é achada');
SELECT is((SELECT outcome FROM private.sign_in_lookup('cpf_or_mobile', NULL, pg_temp.cpf_as_mobile(), pg_temp.cpf_as_mobile(), public.mobile_match_key(pg_temp.cpf_as_mobile()))), 'ambiguous', 'entre dois membros, a regra do E1.04 continua');
SELECT is((SELECT string_agg(n || '=' || private.registration_mobile_plausible(n), ' ' ORDER BY o) FROM (VALUES (1, '(51) 99999-0001'), (2, '5181234567'), (3, '5131234567'), (4, '20999990001'), (5, '51899990001'), (6, '+55 11 91234-5678'), (7, '52998224725'), (8, '999990001')) v (o, n)),
  '(51) 99999-0001=true 5181234567=true 5131234567=false 20999990001=false 51899990001=false +55 11 91234-5678=true 52998224725=false 999990001=false', 'DDD e prefixo plausíveis, só na inscrição');

-- ===========================================================================
-- 2. Reconciliação da consolidação
-- ===========================================================================
INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, cpf, birth_date, in_consolidation, registration_source, registration_source_id)
VALUES (pg_temp.m(31), 'Outra Marcada', 'F', false, '51987000031', pg_temp.cpf(31), '1990-01-01', true, 'class_registration', pg_temp.m(110));
SELECT is((SELECT count(*)::int FROM private.consolidation_problems() p WHERE p::text LIKE '%' || pg_temp.m(31) || '%'), 0, 'sem problemas');
INSERT INTO auth.users (id, email) VALUES (pg_temp.m(31), 'ins01-31@teste.invalid');
SELECT is((SELECT count(*)::int FROM private.consolidation_problems() p WHERE p::text LIKE '%orphan_account%' AND p::text LIKE '%' || pg_temp.m(31) || '%'), 1, 'orphan_account: a marca com conta no Auth');

-- ===========================================================================
-- 3. Funções semeadas e agendador
-- ===========================================================================
SELECT is((SELECT array_agg(p.permission::text ORDER BY p.permission::text)::text FROM public.role_permissions p WHERE p.role_id = pg_temp.role('Criador de eventos')
             AND NOT EXISTS (SELECT 1 FROM public.role_permissions l WHERE l.role_id = pg_temp.role('Líder') AND l.permission = p.permission)), '{create_events,manage_events}', 'Criador de eventos: a Líder e as duas');
SELECT is((SELECT array_agg(p.permission::text)::text FROM public.role_permissions p WHERE p.role_id = pg_temp.role('Gerenciador de eventos')
             AND NOT EXISTS (SELECT 1 FROM public.role_permissions l WHERE l.role_id = pg_temp.role('Líder') AND l.permission = p.permission)), '{manage_events}', 'Gerenciador de eventos: a Líder e a de gerenciar');
SELECT is((SELECT bool_and(EXISTS (SELECT 1 FROM public.role_permissions p WHERE p.role_id = r.id AND p.permission = l.permission)) FROM public.roles r, public.role_permissions l WHERE r.name IN ('Criador de eventos', 'Gerenciador de eventos') AND l.role_id = pg_temp.role('Líder')), true, 'com todas as da Líder');
SELECT is((SELECT string_agg(name, ',') FROM public.roles WHERE is_default), 'Membro', 'nenhuma é a padrão');
SELECT is((SELECT string_agg(jobname || '|' || schedule, ' ' ORDER BY jobname) FROM cron.job WHERE jobname LIKE 'ins01%' AND active), 'ins01-registration-sessions-purge|* * * * * ins01-registrations-expire|* * * * *', 'os dois agendamentos');

-- ===========================================================================
-- 4. Auditoria e autoria (GER-06, DT-EE-09)
-- ===========================================================================
SELECT is(pg_temp.new_event('Ins Auditado', pg_temp.ev_cfg('{"capacity": 10}')) ~ '^[0-9a-f-]{36}$', true, 'evento');
SELECT is((SELECT action || '/' || entity_label || '/' || actor_label || '/' || (changes ? 'registration') FROM public.events WHERE entity = 'church_event' AND entity_id = pg_temp.ev('Ins Auditado')), 'create/Ins Auditado/Ana Ins/true', 'um evento só na criação, com a configuração dentro');
SELECT is(pg_temp.out(pg_temp.sub(5, 1, 'event', pg_temp.ev('Ins Auditado'), 'self')), 'new/confirmed', 'Bruno se inscreve');
SELECT is((SELECT count(*) || '/' || max(action::text) || '/' || max(actor_label) FROM public.events WHERE entity = 'registration' AND entity_id = pg_temp.m(5001)), '1/create/Bruno Lima Ins', 'criação e confirmação num evento só');
SELECT is((SELECT entity_label FROM public.events WHERE entity = 'registration' AND entity_id = pg_temp.m(5001)) LIKE '%Bruno Lima Ins%', true, 'pelo nome');
SELECT is((SELECT created_by_kind || '/' || (created_by = pg_temp.m(5)) FROM public.registrations WHERE id = pg_temp.m(5001)), 'member/true', 'autoria');
SELECT is((SELECT count(*)::int FROM public.events WHERE tx_id = pg_current_xact_id() AND (coalesce(changes::text, '') || coalesce(metadata::text, '') || description) LIKE '%' || pg_temp.cpf(30) || '%'), 0, 'sem CPF');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(2, 'SELECT count(DISTINCT entity) FROM public.events_view WHERE entity IN (''registration'', ''church_event'')') r), '2', 'quem vê a Auditoria vê as duas');

-- ===========================================================================
-- 5. Integridade das tabelas
-- ===========================================================================
SELECT is((SELECT string_agg(k || '=' || pg_temp.try(q), ' ' ORDER BY k) FROM (VALUES
  ('a', format('INSERT INTO public.registrations (id, class_id, event_id, member_id, channel, registered_by, amount, expires_at) VALUES (gen_random_uuid(), %L, %L, %L, ''self'', %L, 0, now())', pg_temp.m(110), pg_temp.ev('Ins Auditado'), pg_temp.m(11), pg_temp.m(11))),
  ('b', format('INSERT INTO public.registrations (id, event_id, member_id, channel, registered_by, amount, expires_at) VALUES (gen_random_uuid(), %L, %L, ''self'', %L, 0, now())', pg_temp.ev('Ins Auditado'), pg_temp.m(5), pg_temp.m(5))),
  ('c', format('UPDATE public.receipts SET registration_id = registration_id, number = (SELECT number FROM public.receipts LIMIT 1) || ''X'' WHERE registration_id = %L AND false', pg_temp.m(5001))),
  ('d', format('DELETE FROM public.church_events WHERE id = %L', pg_temp.ev('Ins Auditado'))),
  ('e', format('INSERT INTO public.registration_settings (event_id, class_id) VALUES (%L, %L)', pg_temp.ev('Ins Auditado'), pg_temp.m(110)))) v (k, q)),
  'a=23514 b=23505 c=ok d=23503 e=23514', 'um alvo só, uma ativa por pessoa, nada apagado de fato');
SELECT is((SELECT string_agg(c.relname, ',') FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('church_events', 'registration_settings', 'registration_prices', 'registrations', 'receipts')
             AND (NOT c.relrowsecurity OR has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE') OR has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))), NULL, 'RLS ligada e sem privilégio pela API');
SELECT is((SELECT string_agg(p.oid::regprocedure::text, ', ') FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
             AND (p.proname LIKE '%registration%' OR p.proname LIKE '%church_event%' OR p.proname LIKE 'g12_c%' OR p.proname = 'school_open_classes')
             AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR p.proconfig IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'))), NULL, 'nada executável por anon, e todo definer com search_path');

SELECT * FROM finish();
ROLLBACK;
