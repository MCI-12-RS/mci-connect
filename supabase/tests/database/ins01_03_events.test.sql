-- INS.01 (tarefa 10): eventos — permissões, dados, configuração da inscrição, lista, página, cancelar e excluir.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). GER-02, EVT-01, EVT-03, EVT-05 a EVT-07, INS-01, INS-03, INS-20.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(60);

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
-- 1. Permissões (GER-02): a matriz de escrita. 42501 sempre antes de validar
-- ===========================================================================
SELECT is((SELECT string_agg(n || ':' || pg_temp.res(n, 'SELECT public.save_church_event(NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)'), ' ' ORDER BY n)
             FROM unnest(ARRAY[2, 5, 6, 7, 8, 9]) n),
  '2:event_title_required/title 5:42501 6:event_title_required/title 7:42501 8:42501 9:42501', 'criar: só com Criar e Gerenciar Eventos');
SELECT isnt(pg_temp.new_event('Ins Encontro', pg_temp.ev_cfg()), '42501', 'Ana cria o evento');
SELECT is((SELECT string_agg(n || ':' || pg_temp.res(n, format('SELECT public.save_church_event(%L, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)', pg_temp.ev('Ins Encontro'))), ' ' ORDER BY n)
             FROM unnest(ARRAY[5, 6, 7, 8]) n),
  '5:42501 6:event_title_required/title 7:event_title_required/title 8:42501', 'editar: basta Gerenciar Eventos');
SELECT is((SELECT string_agg(n || ':' || pg_temp.res(n, format('SELECT public.delete_church_event(%L)', pg_temp.m(1))), ' ' ORDER BY n) FROM unnest(ARRAY[5, 6, 7, 8]) n),
  '5:42501 6:event_not_found 7:42501 8:42501', 'excluir: Criar e Gerenciar');
SELECT is((SELECT string_agg(n || ':' || pg_temp.res(n, format('SELECT public.cancel_church_event(%L)', pg_temp.m(1))), ' ' ORDER BY n) FROM unnest(ARRAY[5, 6, 7, 8]) n),
  '5:42501 6:event_not_found 7:event_not_found 8:42501', 'cancelar: Gerenciar');
SELECT is((SELECT string_agg(DISTINCT pg_temp.res(NULL, q), ',') FROM unnest(ARRAY[
  'SELECT public.save_church_event(NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)', 'SELECT count(*) FROM public.church_events_list()',
  'SELECT public.registration_page(''event'', gen_random_uuid())', 'SELECT public.my_registrations_count()', 'SELECT count(*) FROM public.g12_couple_options()',
  'SELECT public.registration_public_page(''event'', gen_random_uuid())', 'SELECT count(*) FROM public.registrations']) q), '42501', 'anon não executa nem lê nada');
SELECT is((SELECT string_agg(DISTINCT pg_temp.res(2, q), ',') FROM unnest(ARRAY[
  'SELECT public.registration_public_page(''event'', gen_random_uuid())', 'SELECT public.registration_public_identify(''event'', gen_random_uuid(), '''', '''', ''1.1.1.1'')',
  'SELECT public.registration_public_submit('''', ''event'', gen_random_uuid(), gen_random_uuid(), NULL, '''', ''1.1.1.1'')', 'SELECT public.registration_public_status('''', ''event'', gen_random_uuid())',
  'SELECT public.registration_public_options('''', ''couples'')', 'SELECT count(*) FROM public.registrations', 'SELECT count(*) FROM public.church_events', 'SELECT count(*) FROM public.receipts',
  'SELECT count(*) FROM public.registration_settings', 'SELECT count(*) FROM public.registration_prices', 'SELECT private.registration_expire_due()']) q), '42501',
  'nem o Administrador lê as tabelas ou chama as RPCs da página pública');

-- ===========================================================================
-- 2. Dados do evento (EVT-03, EVT-05, INS-01, INS-04)
-- ===========================================================================
CREATE FUNCTION pg_temp.save_event(_title text, _over jsonb, _cfg text DEFAULT 'NULL', _by int DEFAULT 7) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.res(_by, format('SELECT public.save_church_event(%L, %L, %L, %L, %L, %L, %L, %L, %s)', e.id, x ->> 'title', x ->> 'description', x ->> 'starts_at', x ->> 'ends_at',
                                 x ->> 'location', x ->> 'image_path', x ->> 'receipt_prefix', _cfg))
    FROM public.church_events e
   CROSS JOIN LATERAL (SELECT jsonb_build_object('title', e.title, 'description', e.description, 'starts_at', public.sp_local(e.starts_at), 'ends_at', public.sp_local(e.ends_at),
                                                 'location', e.location, 'image_path', e.image_path, 'receipt_prefix', e.receipt_prefix) || _over AS x) o
   WHERE e.id = pg_temp.ev(_title) $$;
SELECT is(pg_temp.save_event('Ins Encontro', '{"title": "  "}'), 'event_title_required/title', 'título em branco');
SELECT is(pg_temp.save_event('Ins Encontro', jsonb_build_object('title', repeat('a', 121))), 'text_too_long/title', 'título longo');
SELECT is(pg_temp.save_event('Ins Encontro', '{"description": null}'), 'event_description_required/description', 'sem descrição');
SELECT is(pg_temp.save_event('Ins Encontro', '{"starts_at": null}'), 'event_start_required/starts_at', 'sem início');
SELECT is(pg_temp.save_event('Ins Encontro', '{"starts_at": "infinity"}'), 'event_start_required/starts_at', 'início infinito');
SELECT is(pg_temp.save_event('Ins Encontro', '{"starts_at": "2020-01-01T19:00"}'), 'event_start_past/starts_at', 'início no passado');
SELECT is(pg_temp.save_event('Ins Encontro', '{"ends_at": "2020-01-01T19:00"}'), 'event_period_invalid/ends_at', 'término antes do início');
SELECT is(pg_temp.save_event('Ins Encontro', '{"receipt_prefix": "A"}'), 'receipt_prefix_invalid/receipt_prefix', 'prefixo curto');
SELECT is(pg_temp.save_event('Ins Encontro', '{"receipt_prefix": "ÁB"}'), 'receipt_prefix_invalid/receipt_prefix', 'prefixo com acento');
SELECT is(pg_temp.save_event('Ins Encontro', '{"image_path": "events/x.jpg"}'), 'image_not_found/image_path', 'imagem que não foi enviada');
SELECT is(pg_temp.save_event('Ins Encontro', '{"receipt_prefix": " enc "}'), 'ok', 'o prefixo é guardado em maiúsculas');
SELECT is((SELECT receipt_prefix || '|' || (starts_at = public.sp_instant((public.sp_today() + 20)::timestamp + time '19:00')) FROM public.church_events WHERE id = pg_temp.ev('Ins Encontro')), 'ENC|true', 'às 19h de Brasília');

SELECT is((SELECT string_agg(k || '=' || pg_temp.save_event('Ins Encontro', '{}', pg_temp.ev_cfg(o)), ' ' ORDER BY k) FROM (VALUES
  ('a', '{"prices": []}'::jsonb), ('b', '{"prices": [{"amount": 10, "until": null}]}'), ('c', '{"gender": "X"}'), ('d', '{"min_age": 121}'), ('e', '{"min_age": 20, "max_age": 10}'),
  ('f', '{"capacity": 0}'), ('g', '{"capacity": 1.5}'), ('h', '{"deadline": "2027-02-30"}'), ('i', jsonb_build_object('deadline', public.sp_today() + 21)), ('j', '{"unknown": 1}'), ('k', '{"accepts_guests": "sim"}'),
  ('l', '[]')) v (k, o) WHERE k <> 'l'),
  'a=price_required/prices b=payments_not_configured/prices c=invalid_gender/gender d=invalid_min_age/min_age e=invalid_max_age/max_age f=invalid_capacity/capacity g=invalid_capacity/capacity h=deadline_invalid/deadline i=deadline_too_late/deadline j=invalid_input/unknown k=invalid_input/registration',
  'cada campo da configuração');
SELECT is(pg_temp.msg(7, format('SELECT public.save_church_event(%L, ''X'', ''Y'', %L, NULL, NULL, NULL, NULL, %s)', pg_temp.ev('Ins Encontro'), public.sp_today()::timestamp + interval '20 days', pg_temp.ev_cfg('{"prices": [{"amount": 10, "until": null}]}'))),
  'Os pagamentos ainda não foram configurados. Fale com o Administrador.', 'INS-20: o texto de pagamentos sem configuração');
SELECT is(pg_temp.try(format('SELECT private.registration_settings_save(''event'', %L, ''"x"'', current_date, current_date)', pg_temp.ev('Ins Encontro'))), 'invalid_input/registration', 'configuração que não é um objeto');

SELECT pg_temp.payments(true);
SELECT is((SELECT string_agg(k || '=' || pg_temp.save_event('Ins Encontro', '{}', pg_temp.ev_cfg('{"prices": [{"amount": 50, "until": null}]}'::jsonb || o)), ' ' ORDER BY k) FROM (VALUES
  ('a', '{}'::jsonb), ('b', '{"methods": ["boleto"]}'), ('c', '{"methods": ["pix"]}'), ('d', '{"methods": ["credit_card"], "fee_mode": "add"}'),
  ('e', '{"methods": ["credit_card"], "fee_mode": "add", "max_installments": 13}'), ('f', '{"methods": ["credit_card"], "fee_mode": "add", "max_installments": 3}'),
  ('g', '{"methods": ["pix", "credit_card"], "fee_mode": "add", "max_installments": 3, "installments_above": 40}')) v (k, o)),
  'a=methods_required/methods b=methods_required/methods c=fee_mode_required/fee_mode d=invalid_max_installments/max_installments e=invalid_max_installments/max_installments f=invalid_installments_above/installments_above g=ok',
  'com os pagamentos configurados, meios, parcelas e taxa são conferidos');
SELECT is((SELECT methods::text || max_installments || installments_above || fee_mode FROM public.registration_settings WHERE event_id = pg_temp.ev('Ins Encontro')), '{pix,credit_card}340.00add', 'e gravados');
SELECT is(pg_temp.save_event('Ins Encontro', '{}', pg_temp.ev_cfg('{"methods": ["pix"], "fee_mode": "add", "max_installments": 3}')), 'ok', 'de volta para gratuito');
SELECT is((SELECT methods::text || coalesce(fee_mode::text, '-') || coalesce(max_installments, 0) FROM public.registration_settings WHERE event_id = pg_temp.ev('Ins Encontro')), '{}-0', 'gratuito não guarda meios nem taxa');
SELECT pg_temp.payments(false);

-- Depois do início: só título, descrição, imagem e término
SELECT isnt(pg_temp.new_event('Ins Passado', pg_temp.ev_cfg()), '42501', 'outro evento');
UPDATE public.church_events SET starts_at = date_trunc('hour', now()) - interval '1 hour' WHERE id = pg_temp.ev('Ins Passado');
SELECT is((SELECT string_agg(k || '=' || pg_temp.save_event('Ins Passado', o, c), ' ' ORDER BY k) FROM (VALUES
  ('a', '{"location": "Outro"}'::jsonb, 'NULL'), ('b', '{"receipt_prefix": "XX"}', 'NULL'), ('c', jsonb_build_object('starts_at', public.sp_today() + 30), 'NULL'), ('d', '{}', pg_temp.ev_cfg('{"capacity": 3}')),
  ('e', '{}', pg_temp.ev_cfg()), ('f', '{"description": "Foi ótimo"}', 'NULL')) v (k, o, c)),
  'a=event_started/location b=event_started/receipt_prefix c=event_started/starts_at d=event_started/registration e=ok f=ok', 'EVT-05');
SELECT is((SELECT string_agg(k || '=' || pg_temp.save_event('Ins Passado', '{}', pg_temp.ev_cfg(c)), ' ' ORDER BY k) FROM (VALUES ('a', '{"prices": []}'::jsonb), ('b', '{"prices": [{"amount": 0}]}'), ('c', '{"gender": null, "methods": []}'), ('d', '{"gender": "F"}')) v (k, c)),
  'a=event_started/registration b=ok c=ok d=event_started/registration', 'a lista de valores menor também é mudança');
SELECT is((SELECT string_agg(private.registration_settings_differ('{"methods": ["pix", "credit_card"], "prices": [{"amount": 50.00, "until": "2030-01-01"}, {"amount": 80, "until": null}]}', s)::text, ' ' ORDER BY o) FROM (VALUES
  (1, '{"methods": ["credit_card", "pix"]}'::jsonb), (2, '{"methods": ["pix"]}'), (3, '{"methods": []}'), (4, '{"prices": [{"amount": 50, "until": "2030-01-01"}, {"amount": 80}]}'), (5, '{"prices": [{"amount": 80, "until": null}]}'), (6, '{"capacity": 1}'), (7, NULL), (8, 'null')) v (o, s)),
  'false true true false true true false false', 'a comparação, chave a chave');

-- ===========================================================================
-- 3. Lista e página (EVT-01, INS-24, INS-27)
-- ===========================================================================
SELECT is((SELECT count(pg_temp.new_event(k, c, d)) FROM (VALUES ('Ins Lotado', pg_temp.ev_cfg('{"capacity": 1}'), 21), ('Ins Cancelado', pg_temp.ev_cfg(), 22)) v (k, c, d)), 2::bigint, 'mais dois');
SELECT is(pg_temp.out(pg_temp.sub(11, 1, 'event', pg_temp.ev('Ins Lotado'), 'self')), 'new/confirmed', 'Rute ocupa a única vaga');
SELECT is(pg_temp.out(pg_temp.sub(5, 2, 'event', pg_temp.ev('Ins Lotado'), 'self')), 'sold_out', 'INS-03: a segunda recebe "Vagas esgotadas."');
SELECT is(pg_temp.val(7, format('SELECT public.cancel_church_event(%L)', pg_temp.ev('Ins Cancelado'))) #>> '{}', '{"cancelled": 0, "paid_kept": 0, "approved_kept": 0, "students_removed": 0}', 'cancelar sem inscrições');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, 'SELECT string_agg(concat_ws(''/'', title, blocked_code, amount, seats_left, my_status, is_cancelled), '', '') FROM public.church_events_list() WHERE title LIKE ''Ins %''') r),
  'Ins Passado/registrations_closed/0.00/f, Ins Encontro/0.00/f, Ins Lotado/sold_out/0.00/0/f, Ins Cancelado/event_cancelled/0.00/t', 'pela data, com os esgotados e cancelados');
UPDATE public.church_events SET starts_at = now() - interval '3 days' WHERE id = pg_temp.ev('Ins Passado');
SELECT is(pg_temp.val(5, 'SELECT (SELECT count(*) FROM public.church_events_list() WHERE title = ''Ins Passado'') || ''/'' || (SELECT count(*) FROM public.church_events_list(true) WHERE title = ''Ins Passado'')') #>> '{}', '0/1', 'o terminado há menos de 30 dias');
UPDATE public.church_events SET starts_at = now() - interval '40 days' WHERE id = pg_temp.ev('Ins Passado');
SELECT is(pg_temp.val(5, 'SELECT count(*) FROM public.church_events_list(true) WHERE title = ''Ins Passado''') #>> '{}', '0', 'há mais de 30 dias, não aparece');
SELECT is((SELECT concat_ws('|', p ->> 'name', p ->> 'details', p #>> '{price,amount}', p #>> '{self,registration,status}', p #>> '{self,blocked,code}', p #>> '{viewer,role}', p #>> '{self,missing}')
             FROM pg_temp.obj(11, format('SELECT public.registration_page(''event'', %L)', pg_temp.ev('Ins Lotado'))) p), 'Ins Lotado|true|0.00|confirmed|already_registered|[]', 'a própria inscrição na página');
SELECT is((SELECT concat_ws('|', p #>> '{self,registration}', p #>> '{self,blocked,code}', p #>> '{self,missing}', p #>> '{viewer,role}')
             FROM pg_temp.obj(12, format('SELECT public.registration_page(''event'', %L)', pg_temp.ev('Ins Encontro'))) p), 'person_incomplete|["birth_date"]', 'INS-10: o que falta no cadastro');
SELECT is(pg_temp.obj(7, format('SELECT public.registration_page(''event'', %L)', pg_temp.ev('Ins Encontro'))) #>> '{viewer,role}', 'manager', 'o papel de quem vê');
SELECT is(pg_temp.res(5, format('SELECT public.registration_page(''event'', %L)', pg_temp.m(1))), 'event_not_found', 'evento inexistente');
SELECT is(pg_temp.save_event('Ins Cancelado', '{}'), 'event_cancelled', 'o cancelado não é editado');
SELECT is(pg_temp.res(7, format('SELECT public.cancel_church_event(%L)', pg_temp.ev('Ins Cancelado'))), 'event_cancelled', 'nem cancelado de novo');
SELECT is(pg_temp.out(pg_temp.sub(5, 3, 'event', pg_temp.ev('Ins Cancelado'), 'self')), 'event_cancelled', 'nem recebe inscrição');

-- ===========================================================================
-- 4. Editar com inscritos, cancelar e excluir (EVT-05 a EVT-07)
-- ===========================================================================
SELECT is(pg_temp.save_event('Ins Lotado', '{}', pg_temp.ev_cfg('{"gender": "M", "capacity": 1}')), 'ok', 'a regra nova não atinge quem já se inscreveu');
SELECT is((SELECT status::text FROM public.registrations WHERE id = pg_temp.m(5001)), 'confirmed', 'Rute continua');
SELECT is(pg_temp.save_event('Ins Lotado', '{}', pg_temp.ev_cfg('{"capacity": null}')), 'ok', 'sem limite');
SELECT is(pg_temp.out(pg_temp.sub(5, 2, 'event', pg_temp.ev('Ins Lotado'), 'self')), 'new/confirmed', 'Bruno entra');
SELECT is(pg_temp.msg(7, format('SELECT public.save_church_event(e.id, e.title, e.description, public.sp_local(e.starts_at), NULL, NULL, NULL, NULL, %s) FROM (SELECT %L::uuid AS id, ''Ins Lotado'' AS title, ''D'' AS description, %L::timestamptz AS starts_at) e',
    pg_temp.ev_cfg('{"capacity": 1}'), pg_temp.ev('Ins Lotado'), (SELECT starts_at FROM public.church_events WHERE id = pg_temp.ev('Ins Lotado')))),
  'Já há 2 vagas ocupadas. Informe pelo menos 2.', 'INS-01: as vagas não ficam abaixo das ocupadas');
SELECT is(pg_temp.res(6, format('SELECT public.delete_church_event(%L)', pg_temp.ev('Ins Lotado'))), 'event_has_registrations', 'EVT-07');
SELECT pg_temp.payments(true);
SELECT is(pg_temp.save_event('Ins Lotado', '{}', pg_temp.ev_cfg('{"prices": [{"amount": 50, "until": null}], "methods": ["pix"], "fee_mode": "absorb"}')), 'ok', 'agora é pago');
SELECT is((SELECT pg_temp.out(r) || '/' || (r #>> '{registration,amount}') FROM pg_temp.sub(13, 4, 'event', pg_temp.ev('Ins Lotado'), 'self') r), 'new/pending_payment/50.00', 'Felipe aguarda o pagamento');
SELECT is(pg_temp.out(pg_temp.sub(10, 5, 'event', pg_temp.ev('Ins Lotado'), 'self')), 'new/pending_payment', 'INS-23: a inativa entra em evento');
SELECT private.registration_confirm(pg_temp.m(5005), 'pix', 50);
SELECT is(pg_temp.res(7, format('SELECT public.registration_cancel(%L)', pg_temp.m(5005))), 'refund_required', 'INS-15: a paga só depois da devolução');
SELECT is(pg_temp.obj(7, format('SELECT public.registration_target_summary(''event'', %L)', pg_temp.ev('Ins Lotado'))) - ARRAY['blocked', 'price', 'last_day'],
  '{"state": "open", "is_paid": true, "expired": 0, "capacity": null, "occupied": 4, "cancelled": 0, "confirmed": 3, "to_cancel": 3, "configured": true, "refund_due": 1, "seats_left": null, "accepts_guests": false, "enrollment_mode": null, "pending_payment": 1, "approved_students": 0, "awaiting_approval": 0, "pending_enrollment": 0, "students_to_remove": 0}'::jsonb, 'as contagens do diálogo');
SELECT is(pg_temp.val(7, format('SELECT public.cancel_church_event(%L)', pg_temp.ev('Ins Lotado'))) #>> '{}', '{"cancelled": 3, "paid_kept": 1, "approved_kept": 0, "students_removed": 0}', 'EVT-06');
SELECT is((SELECT string_agg(right(r.id::text, 1) || ':' || r.status, ' ' ORDER BY r.id) FROM public.registrations r WHERE r.event_id = pg_temp.ev('Ins Lotado')),
  '1:cancelled 2:cancelled 4:cancelled 5:confirmed', 'aguardando e gratuitas canceladas; a paga, confirmada');
SELECT is((SELECT count(*)::int FROM public.receipts c JOIN public.registrations r ON r.id = c.registration_id WHERE r.event_id = pg_temp.ev('Ins Lotado')), 3, 'os comprovantes ficam');
SELECT pg_temp.payments(false);
SELECT is(pg_temp.res(6, format('SELECT public.delete_church_event(%L)', pg_temp.ev('Ins Cancelado'))), 'ok', 'excluir sem inscrição ativa');
SELECT is((SELECT (deleted_at IS NOT NULL) || '/' || deleted_by_kind || '/' || (deleted_by = pg_temp.m(6)) FROM public.church_events WHERE title = 'Ins Cancelado'), 'true/member/true', 'exclusão lógica, com o autor');

SELECT * FROM finish();
ROLLBACK;
