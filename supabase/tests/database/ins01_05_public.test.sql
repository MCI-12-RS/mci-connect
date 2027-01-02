-- INS.01 (tarefa 10): as RPCs da página pública — página, identificação, envio, situação, credencial e limites.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). INS-12, INS-21, INS-24 a INS-27; P-TEC-1; DT-EE-19 a DT-EE-23.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(73);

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

-- As RPCs da página pública, como a Edge Function (service_role). _ip é a origem.
CREATE FUNCTION pg_temp.identify(_target uuid, _cpf text, _birth text, _ip text DEFAULT '203.0.113.10', _kind text DEFAULT 'event') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.obj(0, format('SELECT public.registration_public_identify(%L, %L, %L, %L, %L)', _kind, _target, _cpf, _birth, _ip)) $$;
CREATE FUNCTION pg_temp.send(_token text, _target uuid, _id int, _person text DEFAULT 'NULL', _ip text DEFAULT '203.0.113.10', _kind text DEFAULT 'event', _consent text DEFAULT 'v1') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.obj(0, format('SELECT public.registration_public_submit(%L, %L, %L, %L, %s, %L, %L)', _token, _kind, _target, pg_temp.m(5000 + _id), _person, _consent, _ip)) $$;
CREATE FUNCTION pg_temp.pout(_r jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT CASE _r ->> 'result' WHEN 'ok' THEN concat_ws('/', 'ok', _r ->> 'created', _r ->> 'first_name', _r #>> '{registration,status}')
              WHEN 'refused' THEN concat_ws('/', 'refused', _r ->> 'code', _r ->> 'field') ELSE coalesce(_r ->> 'result', _r::text) END $$;
SELECT is(pg_temp.new_event('Ins Aberto', pg_temp.ev_cfg('{"accepts_guests": true}')) ~ '^[0-9a-f-]{36}$', true, 'evento que aceita convidados');
SELECT is(pg_temp.new_event('Ins Membros', pg_temp.ev_cfg()) ~ '^[0-9a-f-]{36}$', true, 'evento só de membros');
CREATE TEMP TABLE s (k text PRIMARY KEY, j jsonb);

-- ===========================================================================
-- 1. A página (INS-24)
-- ===========================================================================
SELECT is((SELECT concat_ws('/', j ->> 'result', j #>> '{page,name}', j #>> '{page,description}', j #>> '{page,price,amount}', j #>> '{page,blocked}') FROM pg_temp.obj(0, format('SELECT public.registration_public_page(''event'', %L)', pg_temp.ev('Ins Aberto'))) j), 'ok/Ins Aberto/Descrição/0.00', 'abre sem login');
SELECT is((SELECT array_agg(k ORDER BY k)::text FROM jsonb_object_keys(pg_temp.obj(0, format('SELECT public.registration_public_page(''event'', %L)', pg_temp.ev('Ins Aberto'))) -> 'page') k),
  '{accepts_guests,blocked,description,details,end_date,ends_at,enrollment_mode,gender,id,image_path,kind,last_day,location,max_age,min_age,name,price,school_name,seats_left,start_date,starts_at,state,today}', 'só divulgação: lista fechada do evento');
SELECT is(pg_temp.obj(0, format('SELECT public.registration_public_page(''class'', %L)', pg_temp.m(110))) ->> 'result', 'not_found', 'turma que nunca recebeu inscrições não tem página');
SELECT is(pg_temp.save_class(110, pg_temp.cfg()), 'ok', 'T1 recebe');
SELECT is((SELECT array_agg(k ORDER BY k)::text FROM jsonb_object_keys(pg_temp.obj(0, format('SELECT public.registration_public_page(''class'', %L)', pg_temp.m(110))) -> 'page') k),
  '{accepts_guests,blocked,description,details,end_date,enrollment_mode,gender,id,image_path,kind,last_day,location,max_age,meeting_day,meeting_time,min_age,name,prerequisite_names,price,primary_color,school_name,seats_left,secondary_color,start_date,state,teacher_names,today}', 'e a da turma, com os professores pelo nome');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"is_open": false}')), 'ok', 'desligada de novo');
SELECT is((pg_temp.obj(0, format('SELECT public.registration_public_page(''class'', %L)', pg_temp.m(110))) -> 'page') - 'today'::text, jsonb_build_object('kind', 'class', 'id', pg_temp.m(110), 'name', 'T1', 'school_name', 'Ins Escola Um', 'state', 'off', 'details', false,
  'blocked', '{"code": "registrations_closed", "message": "Inscrições encerradas."}'::jsonb), 'fica só o nome');

-- ===========================================================================
-- 2. Identificar: P-TEC-1, a mesma resposta para tudo o que não confere (INS-25)
-- ===========================================================================
SELECT is((SELECT string_agg(concat_ws('/', j ->> 'result', j ->> 'field'), ' ') FROM (VALUES ('123', '2000-01-01'), (pg_temp.cpf(5), 'x'), (pg_temp.cpf(5), '2999-01-01'), (pg_temp.cpf(5), '2000-02-30')) v (c, b), LATERAL pg_temp.identify(pg_temp.ev('Ins Aberto'), c, b) j), 'invalid/cpf invalid/birth_date invalid/birth_date invalid/birth_date', 'a forma dos dados');
SELECT is((SELECT count(*)::int FROM private.sign_in_throttle WHERE kind LIKE 'registration%'), 0, 'que não conta nos limites');
INSERT INTO s SELECT k, pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(n), b) FROM (VALUES ('data', 5, '2000-03-11'), ('sem_data', 12, '1999-01-01'), ('excluido', 14, '1997-01-01'), ('novo', 400, '2000-01-15')) v (k, n, b);
SELECT is((SELECT count(DISTINCT j - 'token')::int FROM s), 1, 'data errada, cadastro sem data, excluído e CPF novo: respostas iguais');
SELECT is((SELECT j - 'token' FROM s WHERE k = 'data'), '{"result": "ok", "known": false, "first_name": null, "registration": null, "blocked": null}'::jsonb, 'sem dizer nada');
SELECT is((SELECT string_agg(kind || ':' || n, ' ' ORDER BY kind) FROM (SELECT kind, sum(cardinality(failures)) AS n FROM private.sign_in_throttle WHERE kind LIKE 'registration%' GROUP BY kind) t), 'registration_cpf:4 registration_lookup:4', 'e as quatro contam igual');
SELECT is((SELECT count(*)::int FROM private.registration_sessions WHERE token_hash = ANY (SELECT sha256(convert_to(j ->> 'token', 'UTF8')) FROM s)), 4, 'a credencial é guardada só como hash');
SELECT is((SELECT count(*)::int FROM private.registration_sessions x WHERE x::text LIKE '%' || pg_temp.cpf(400) || '%'), 0, 'sem o CPF');
INSERT INTO s SELECT 'bruno', pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(5), '2000-03-10');
SELECT is((SELECT j - 'token' FROM s WHERE k = 'bruno'), '{"result": "ok", "known": true, "first_name": "Bruno", "registration": null, "blocked": null}'::jsonb, 'conferem: só o primeiro nome');
SELECT is((SELECT cardinality(failures) FROM private.sign_in_throttle WHERE kind = 'registration_cpf' AND key_hash = private.sign_in_key('registration_cpf', pg_temp.cpf(5))), 0, 'e zera os erros do CPF');
SELECT is(pg_temp.identify(gen_random_uuid(), pg_temp.cpf(5), '2000-03-10') ->> 'result', 'not_found', 'evento inexistente');
SELECT is(pg_temp.identify(pg_temp.ev('Ins Membros'), pg_temp.cpf(401), '2000-01-15') #>> '{blocked,message}', 'Esta inscrição é só para membros da igreja. Se você já é membro, entre com a sua conta ou procure a secretaria da igreja.', 'só membros, com a orientação');
SELECT is((SELECT r ->> 'state' FROM pg_temp.api(0, format('SELECT public.registration_public_identify(''event'', %L, %L, ''2000-03-10'', '''')', pg_temp.ev('Ins Aberto'), pg_temp.cpf(5))) r), '22023', 'sem origem, falha');

-- ===========================================================================
-- 3. Enviar (INS-21, INS-25, INS-26)
-- ===========================================================================
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'bruno'), pg_temp.ev('Ins Aberto'), 1, _consent => NULL)), 'refused/consent_required/consent', 'sem o aceite');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'bruno'), pg_temp.ev('Ins Aberto'), 1)), 'ok/true/Bruno/confirmed', 'quem foi reconhecido se inscreve sem dar mais nada');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'bruno'), pg_temp.ev('Ins Aberto'), 1)), 'ok/false/Bruno/confirmed', 'o reenvio devolve a mesma');
SELECT is((SELECT concat_ws('/', channel, coalesce(registered_by::text, '-'), consent_version, consent_at IS NOT NULL, created_by_kind, coalesce(created_by::text, '-')) FROM public.registrations WHERE id = pg_temp.m(5001)), 'public/-/v1/t/registration_page/-', 'sem inscritor, com o aceite e a autoria da página');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'bruno'), pg_temp.ev('Ins Membros'), 2)), 'session_expired', 'a credencial vale só para o evento dela');
SELECT is(pg_temp.pout(pg_temp.send('x', pg_temp.ev('Ins Aberto'), 2)), 'session_expired', 'credencial desconhecida');
-- As quatro que não conferiam, no envio
SELECT is((SELECT string_agg(k || '=' || pg_temp.pout(pg_temp.send(j ->> 'token', pg_temp.ev('Ins Aberto'), 10 + o, pg_temp.person(400, jsonb_build_object('cpf', pg_temp.cpf(n), 'birth_date', b, 'mobile_whatsapp', '5198800010' || o)))), ' ' ORDER BY o)
             FROM (VALUES ('data', 1, 5, '2000-03-11'), ('sem_data', 2, 12, '1999-01-01'), ('excluido', 3, 14, '1997-01-01')) v (k, o, n, b) JOIN s USING (k)),
  'data=refused/not_confirmed sem_data=refused/not_confirmed excluido=refused/not_confirmed', 'um texto só para os três casos');
SELECT is((SELECT j ->> 'message' FROM pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'data'), pg_temp.ev('Ins Aberto'), 11, pg_temp.person(400, jsonb_build_object('cpf', pg_temp.cpf(5), 'birth_date', '2000-03-11'))) j),
  'Não foi possível continuar com estes dados. Entre com a sua conta ou procure a secretaria da igreja.', 'o texto da INS-25');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'), 20, pg_temp.person(402))), 'session_expired', 'dados diferentes dos identificados');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'), 20, pg_temp.person(400, '{"mobile_whatsapp": null}'))), 'refused/mobile_required/mobile_whatsapp', 'o celular é obrigatório');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'), 20, pg_temp.person(400, '{"mobile_whatsapp": "(51) 98700-0005"}'))), 'refused/value_in_use/mobile_whatsapp', 'INS-26: celular de outro cadastro');
SELECT is((SELECT count(*)::int FROM public.members WHERE in_consolidation), 0, 'nenhuma recusa cria cadastro');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'), 20, pg_temp.person(400, '{"name": "Nádia Nova", "declared_guest": null}'))), 'ok/true/Nádia/confirmed', 'a pessoa nova, sem ministério');
SELECT is((SELECT concat_ws('/', m.in_consolidation, m.registration_source, private.registration_source_label(m.registration_source, m.registration_source_id), m.created_by_kind) FROM public.members m JOIN public.registrations r ON r.member_id = m.id WHERE r.id = pg_temp.m(5020)), 't/event_registration/Ins Aberto/registration_page', 'INS-21, GER-08: a marca, a origem e o nome do evento');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'), 21)), 'ok/false/Nádia/confirmed', 'a credencial passa a valer para ela');
SELECT is((SELECT jsonb_build_object('name', j ->> 'first_name', 'receipt', (j -> 'receipt') ->> 'person_name', 'method', (j -> 'receipt') ->> 'method') FROM pg_temp.obj(0, format('SELECT public.registration_public_status(%L, ''event'', %L)', (SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'))) j),
  '{"name": "Nádia", "receipt": "Nádia", "method": "free"}'::jsonb, 'INS-27: a situação e o comprovante, só com o primeiro nome');
SELECT is((SELECT concat_ws('/', j ->> 'known', j ->> 'first_name', j #>> '{registration,status}', j #>> '{blocked,code}') FROM pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(400), '2000-01-15') j), 'true/Nádia/confirmed/already_registered', 'e volta com CPF e data');
SELECT is((SELECT string_agg(DISTINCT coalesce(metadata::text, '') || coalesce(changes::text, '') || description, '') ~ (pg_temp.cpf(400) || '|' || pg_temp.cpf(5)) FROM public.events WHERE tx_id = pg_current_xact_id()), false, 'nenhum CPF em claro na Auditoria');
SELECT is((SELECT actor_kind || '/' || actor_label FROM public.events WHERE entity = 'registration' AND entity_id = pg_temp.m(5020)), 'registration_page/Página de inscrição', 'o autor na Auditoria');
SELECT is(current_setting('mci.actor_kind', true), '', 'a marca do autor não sobra na transação');
-- Ministério e célula
INSERT INTO s SELECT 'celula', pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(403), '2000-01-15', '203.0.113.11');
SELECT is(pg_temp.obj(0, format('SELECT public.registration_public_options(%L, ''couples'', NULL, ARRAY[''%%maria ins%%''])', (SELECT j ->> 'token' FROM s WHERE k = 'celula'))) -> 'items', jsonb_build_array(jsonb_build_object('g12_id', (SELECT x.g12_id FROM private.registration_g12_couples(ARRAY['%maria ins%']) x), 'name', 'João Ins e Maria Ins')), 'os casais, com a credencial');
SELECT is((SELECT array_agg(DISTINCT k ORDER BY k)::text FROM jsonb_array_elements(pg_temp.obj(0, format('SELECT public.registration_public_options(%L, ''cells'', %L)', (SELECT j ->> 'token' FROM s WHERE k = 'celula'), pg_temp.m(4))) -> 'items') i, jsonb_object_keys(i) k), '{cell_id,leader_name,meeting_day,neighborhood}', 'as células, só com líder, dia e bairro');
SELECT is(pg_temp.obj(0, 'SELECT public.registration_public_options(''x'', ''couples'')') ->> 'result', 'session_expired', 'nada sem credencial');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'celula'), pg_temp.ev('Ins Aberto'), 30, pg_temp.person(403, jsonb_build_object('name', 'Ciro Novo', 'declared_guest', false, 'ministry_g12_id', pg_temp.m(4), 'cell_id', pg_temp.m(201))), '203.0.113.11')), 'refused/cell_not_found/cell_id', 'célula de outro G12');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'celula'), pg_temp.ev('Ins Aberto'), 30, pg_temp.person(403, jsonb_build_object('name', 'Ciro Novo', 'declared_guest', false, 'ministry_g12_id', pg_temp.m(4), 'cell_id', pg_temp.m(200))), '203.0.113.11')), 'ok/true/Ciro/confirmed', 'a da hierarquia do casal');

-- P-TEC-1: a mesma recusa para quem tem e para quem não tem cadastro, em todas as regras de antes do fim
SELECT is(pg_temp.new_event('Ins Lotado', pg_temp.ev_cfg('{"accepts_guests": true, "capacity": 1}')) ~ '^[0-9a-f-]{36}$', true, 'evento com uma vaga');
SELECT is(pg_temp.out(pg_temp.sub(9, 50, 'event', pg_temp.ev('Ins Lotado'), 'self')), 'new/confirmed', 'ocupada');
SELECT is(pg_temp.new_event('Ins Mulheres', pg_temp.ev_cfg('{"accepts_guests": true, "gender": "F"}')) ~ '^[0-9a-f-]{36}$', true, 'evento só para mulheres');
INSERT INTO s SELECT e || n, pg_temp.identify(pg_temp.ev(e), pg_temp.cpf(n), '2000-01-15', '203.0.113.12') FROM (VALUES ('Ins Lotado'), ('Ins Mulheres'), ('Ins Membros')) v (e), (VALUES (13), (405)) c (n);
SELECT is((SELECT string_agg(e || '=' || (SELECT string_agg(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = e || n), pg_temp.ev(e), 51, pg_temp.person(405, jsonb_build_object('cpf', pg_temp.cpf(n))), '203.0.113.12')), ',' ORDER BY n) FROM (VALUES (13), (405)) c (n)), ' ' ORDER BY o)
             FROM (VALUES (1, 'Ins Lotado'), (2, 'Ins Mulheres'), (3, 'Ins Membros')) v (o, e)),
  'Ins Lotado=refused/sold_out,refused/sold_out Ins Mulheres=refused/gender_not_allowed,refused/gender_not_allowed Ins Membros=refused/members_only,refused/members_only', 'sem vaga, outro sexo e só membros: iguais');
INSERT INTO s SELECT 'par' || n, pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(n), '2000-01-15', '203.0.113.13') FROM (VALUES (4), (406)) c (n);
SELECT is((SELECT string_agg(DISTINCT pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'par' || n), pg_temp.ev('Ins Aberto'), 52, pg_temp.person(406, o || jsonb_build_object('cpf', pg_temp.cpf(n), 'mobile_whatsapp', w)), '203.0.113.13')), ' ')
             FROM (VALUES (4), (406)) c (n), (VALUES ('51987000005'), ('51987000999')) m (w),
                  (VALUES (jsonb_build_object('declared_guest', false, 'ministry_g12_id', pg_temp.m(5))), ('{"email": "ruim"}'), ('{"email": "a@mci12fakemail.com"}'), (jsonb_build_object('name', 'Ana ' || repeat('a', 200)))) p (o)),
  'refused/email_invalid/email refused/email_placeholder/email refused/ministry_not_found/ministry_g12_id refused/name_invalid/name', 'ministério, e-mail e nome: conferidos antes do cadastro e do celular');
SELECT is((SELECT coalesce(sum(cardinality(failures)), 0)::int FROM private.sign_in_throttle WHERE kind = 'registration_origin' AND key_hash IN (SELECT private.sign_in_key('registration_origin', private.registration_origin_key(i)) FROM (VALUES ('203.0.113.12'), ('203.0.113.13')) v (i))), 0, 'e nenhuma delas conta');
SELECT is((SELECT string_agg(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'par' || n), pg_temp.ev('Ins Aberto'), 52, pg_temp.person(406, jsonb_build_object('cpf', pg_temp.cpf(n), 'mobile_whatsapp', '51987000005')), '203.0.113.13')), ' ' ORDER BY n) FROM (VALUES (4), (406)) c (n)),
  'refused/not_confirmed refused/value_in_use/mobile_whatsapp', 'a diferença só no fim');
SELECT is((SELECT cardinality(failures) FROM private.sign_in_throttle WHERE kind = 'registration_origin' AND key_hash = private.sign_in_key('registration_origin', private.registration_origin_key('203.0.113.13'))), 2, 'e sempre contada');

-- INS.02: o cadastro que nasceu entre identificar e enviar (duas abas)
INSERT INTO s SELECT 'aba' || o, pg_temp.identify(pg_temp.ev(e), pg_temp.cpf(n), '2000-01-15', '203.0.113.14') FROM (VALUES (1, 'Ins Aberto', 407), (2, 'Ins Lotado', 407), (3, 'Ins Membros', 407), (4, 'Ins Mulheres', 407), (5, 'Ins Aberto', 408)) v (o, e, n);
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba1'), pg_temp.ev('Ins Aberto'), 60, pg_temp.person(407, '{"name": "Dora Duas", "gender": "F"}'), '203.0.113.14')), 'ok/true/Dora/confirmed', 'a primeira aba cria o cadastro');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba4'), pg_temp.ev('Ins Mulheres'), 61, pg_temp.person(407, '{"name": "Outro Nome", "gender": "M", "mobile_whatsapp": "51987000005"}'), '203.0.113.14')), 'ok/true/Dora/confirmed', 'a segunda a reconhece e não lê os dados enviados');
SELECT is((SELECT concat_ws('/', count(*), min(m.name), min(m.gender)) FROM public.members m WHERE public.normalize_digits(m.cpf) = pg_temp.cpf(407)), '1/Dora Duas/F', 'um cadastro só, sem mudança');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba4'), pg_temp.ev('Ins Mulheres'), 62, 'NULL', '203.0.113.14')), 'ok/false/Dora/confirmed', 'a credencial passa a ser dela');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba2'), pg_temp.ev('Ins Lotado'), 63, pg_temp.person(407), '203.0.113.14')), 'refused/sold_out', 'as regras continuam valendo para ela');
SELECT is((SELECT concat_ws('/', r ->> 'code', (r ->> 'message') = (i #>> '{blocked,message}')) FROM pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba3'), pg_temp.ev('Ins Membros'), 64, pg_temp.person(407), '203.0.113.14') r, pg_temp.identify(pg_temp.ev('Ins Membros'), pg_temp.cpf(407), '2000-01-15', '203.0.113.14') i), 'members_only/t', 'com o que uma identificação nova já diria');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba5'), pg_temp.ev('Ins Aberto'), 65, pg_temp.person(407), '203.0.113.14')), 'session_expired', 'só com o CPF e a data da própria credencial');
SELECT is((SELECT coalesce(sum(cardinality(failures)), 0)::int FROM private.sign_in_throttle WHERE kind = 'registration_origin' AND key_hash = private.sign_in_key('registration_origin', private.registration_origin_key('203.0.113.14'))), 0, 'e nada disso conta como erro');
-- Quem passa a ter cadastro com outra data continua sem ser reconhecido
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp, cpf, birth_date) VALUES (pg_temp.m(16), 'Hugo Ins', 'M', pg_temp.m(4), true, '51987000016', pg_temp.cpf(408), '1999-12-31');
SELECT is(pg_temp.pout(pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'aba5'), pg_temp.ev('Ins Aberto'), 66, pg_temp.person(408), '203.0.113.14')), 'refused/not_confirmed', 'data diferente: a recusa de sempre');
SELECT is((SELECT cardinality(failures) FROM private.sign_in_throttle WHERE kind = 'registration_origin' AND key_hash = private.sign_in_key('registration_origin', private.registration_origin_key('203.0.113.14'))), 1, 'contada');

-- ===========================================================================
-- 4. Limites, separados dos do login (INS-25, DT-EE-21)
-- ===========================================================================
SELECT is((SELECT string_agg(j ->> 'result', ' ') FROM (SELECT pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(11), '2001-01-0' || n, '203.0.113.20') AS j FROM generate_series(1, 6) n OFFSET 0) t), 'ok ok ok ok locked locked', 'cinco erros do mesmo CPF bloqueiam');
SELECT is((SELECT concat_ws('/', j ->> 'result', j ->> 'retry_after_minutes') FROM pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(11), '1995-06-20', '203.0.113.21') j), 'locked/15', 'de qualquer origem, mesmo com a data certa');
SELECT is((SELECT count(*)::int FROM private.sign_in_throttle WHERE kind NOT LIKE 'registration%'), 0, 'sem tocar nos limites do login');
SELECT is((SELECT count(*) FILTER (WHERE j ->> 'result' = 'ok') || '/' || count(*) FILTER (WHERE j ->> 'result' = 'locked') FROM (SELECT pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(2000 + n), '2001-01-01', '203.0.113.22') AS j FROM generate_series(1, 52) n OFFSET 0) t), '49/3', 'cinquenta da mesma origem');
SELECT is(pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(2100), '2001-01-01', '203.0.113.23') ->> 'result', 'ok', 'outra origem segue');
INSERT INTO s SELECT 'envio' || n, pg_temp.identify(pg_temp.ev('Ins Aberto'), pg_temp.cpf(404), '2000-01-15', '203.0.113.3' || n) FROM generate_series(1, 1) n;
SELECT is((SELECT string_agg(pg_temp.pout(x), ' ') FROM (SELECT pg_temp.send((SELECT j ->> 'token' FROM s WHERE k = 'envio1'), pg_temp.ev('Ins Aberto'), 40, pg_temp.person(404, '{"mobile_whatsapp": "51987000005"}'), '203.0.113.31') AS x FROM generate_series(1, 5) n OFFSET 0) t),
  'refused/value_in_use/mobile_whatsapp refused/value_in_use/mobile_whatsapp refused/value_in_use/mobile_whatsapp locked locked', 'os envios recusados por dados também contam no CPF');

-- ===========================================================================
-- 5. Validade e limpeza
-- ===========================================================================
UPDATE private.registration_sessions SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 second' WHERE token_hash = (SELECT sha256(convert_to(j ->> 'token', 'UTF8')) FROM s WHERE k = 'bruno');
SELECT is(pg_temp.obj(0, format('SELECT public.registration_public_status(%L, ''event'', %L)', (SELECT j ->> 'token' FROM s WHERE k = 'bruno'), pg_temp.ev('Ins Aberto'))) ->> 'result', 'session_expired', 'depois de 60 minutos');
SELECT private.registration_sessions_purge();
SELECT is((SELECT count(*)::int FROM private.registration_sessions WHERE expires_at <= now()), 0, 'as vencidas são apagadas');
UPDATE public.members SET deleted_at = now() WHERE id = (SELECT member_id FROM public.registrations WHERE id = pg_temp.m(5020));
SELECT is(pg_temp.obj(0, format('SELECT public.registration_public_status(%L, ''event'', %L)', (SELECT j ->> 'token' FROM s WHERE k = 'novo'), pg_temp.ev('Ins Aberto'))) ->> 'result', 'session_expired', 'cadastro excluído derruba a credencial');

SELECT * FROM finish();
ROLLBACK;
