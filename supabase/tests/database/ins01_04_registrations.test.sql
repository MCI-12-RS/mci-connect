-- INS.01 (tarefa 10): inscrições com sessão — turma, outra pessoa, gestor e professor, matrícula, prazo, vagas e cancelamento.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). ESC-04, ESC-09 a ESC-13, ESC-16, ESC-31, ESC-32, ESC-38, ESC-39, INS-01 a INS-15, INS-19, INS-21, INS-22, INS-26, INS-28.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(138);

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
-- 1. Ligar as inscrições da turma (ESC-38, INS-01) e a escola (ESC-01)
-- ===========================================================================
SELECT is(pg_temp.out(pg_temp.sub(5, 1, 'class', pg_temp.m(110), 'self')), 'registrations_closed', 'desligadas, ninguém se inscreve');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"enrollment_mode": null}')), 'enrollment_mode_required/enrollment_mode', 'a matrícula é obrigatória');
SELECT is(pg_temp.save_class(110, pg_temp.cfg(jsonb_build_object('deadline', public.sp_today() + 61))), 'deadline_too_late/deadline', 'prazo depois do fim das aulas');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"prices": [{"amount": 120, "until": null}]}')), 'payments_not_configured/prices', 'INS-20: valor recusado');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"is_open": false, "prices": [{"amount": 120, "until": null}]}')), 'ok', 'desligada, a configuração nova não é lida');
SELECT is((SELECT count(*)::int FROM public.registration_settings WHERE class_id = pg_temp.m(110)), 0, 'nem gravada');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"capacity": 3}')), 'ok', 'T1: automática, com 3 vagas');
SELECT is(pg_temp.save_class(110, 'NULL'), 'ok', 'salvar sem a configuração não mexe nela');
SELECT is((SELECT is_open || '/' || enrollment_mode || '/' || capacity FROM public.registration_settings WHERE class_id = pg_temp.m(110)), 'true/automatic/3', 'continua como estava');
SELECT is(pg_temp.save_class(111, pg_temp.cfg('{"enrollment_mode": "approval"}')), 'ok', 'T2: com aprovação');
SELECT is(pg_temp.save_class(112, pg_temp.cfg('{"accepts_guests": true}')), 'ok', 'T3: aceita convidados, exige E1');
SELECT is(pg_temp.res(8, format('SELECT public.save_school(%L, ''Ins Escola Um'', NULL, NULL, NULL, ARRAY[NULL]::text[], ''{}'', ''U!'', NULL)', pg_temp.m(100))), 'receipt_prefix_invalid/receipt_prefix', 'prefixo da escola');
SELECT is(pg_temp.res(8, format('SELECT public.save_school(%L, ''Ins Escola Um'', NULL, NULL, NULL, ARRAY[NULL]::text[], ''{}'', NULL)', pg_temp.m(100))), 'ok', 'salvar a escola');
SELECT is((SELECT receipt_prefix FROM public.schools WHERE id = pg_temp.m(100)), 'UV', 'nulo mantém o prefixo');
SELECT is(pg_temp.res(8, format('SELECT public.save_school(%L, ''Ins Escola Um'', NULL, NULL, NULL, ARRAY[NULL]::text[], ''{}'', '''')', pg_temp.m(100))), 'ok', 'salvar a escola');
SELECT is((SELECT receipt_prefix FROM public.schools WHERE id = pg_temp.m(100)), NULL, 'vazio o apaga');
SELECT is(pg_temp.res(8, format('SELECT public.save_school(%L, ''Ins Escola Um'', NULL, NULL, NULL, ARRAY[NULL]::text[], ''{}'', ''uv'')', pg_temp.m(100))), 'ok', 'salvar a escola');
SELECT is((SELECT receipt_prefix FROM public.schools WHERE id = pg_temp.m(100)), 'UV', 'e volta');

-- ===========================================================================
-- 2. Minha inscrição: confirmada, matriculada e com comprovante (ESC-39, INS-19)
-- ===========================================================================
SELECT is(pg_temp.out(pg_temp.sub(5, 1, 'class', pg_temp.m(110), 'self')), 'new/confirmed/enrolled', 'Bruno: gratuita e automática');
SELECT is((SELECT number || '/' || method || '/' || amount FROM public.receipts WHERE registration_id = pg_temp.m(5001)), 'UV-' || extract(year FROM public.sp_today()) || '-000001/free/0.00', 'o número: prefixo, ano e sequência');
SELECT is((SELECT count(*)::int FROM public.school_enrollments e JOIN public.registrations r ON r.enrollment_id = e.id WHERE e.class_id = pg_temp.m(110) AND e.member_id = pg_temp.m(5) AND e.deleted_at IS NULL), 1, 'uma matrícula, da inscrição');
SELECT is(pg_temp.out(pg_temp.sub(5, 1, 'class', pg_temp.m(110), 'self')), 'same/confirmed/enrolled', 'o reenvio devolve a mesma');
SELECT is(pg_temp.out(pg_temp.sub(5, 91, 'class', pg_temp.m(110), 'self')), 'same/confirmed/enrolled', 'INS-14: outro envio também');
SELECT is(pg_temp.out(pg_temp.sub(11, 1, 'class', pg_temp.m(110), 'self')), 'attempt_already_used', 'o id de outra pessoa é recusado');
SELECT is(pg_temp.out(pg_temp.sub(5, 2, 'class', pg_temp.m(111), 'self')), 'in_progress_elsewhere', 'ESC-13: já cursa a escola');
SELECT is(pg_temp.out(pg_temp.sub(5, 2, 'class', pg_temp.m(112), 'self')), 'missing_prerequisites', 'ESC-04');
SELECT is(pg_temp.out(pg_temp.sub(9, 2, 'class', pg_temp.m(110), 'self')), 'teacher_of_class', 'ESC-09');
SELECT is(pg_temp.out(pg_temp.sub(10, 2, 'class', pg_temp.m(110), 'self')), 'person_inactive', 'ESC-12');
SELECT is(pg_temp.out(pg_temp.sub(12, 2, 'class', pg_temp.m(110), 'self')), 'person_incomplete', 'INS-10');
SELECT is(pg_temp.res(8, format('SELECT public.save_school_class(%L, %L, ''T1'', %L, %L, NULL, NULL, NULL, NULL, ARRAY[%L, %L]::uuid[], NULL)', pg_temp.m(110), pg_temp.m(100), public.sp_today() + 30, public.sp_today() + 60, pg_temp.m(9), pg_temp.m(5))), 'batch/student_of_class', 'aluno não vira professor');

-- ===========================================================================
-- 3. Outra pessoa (INS-11 a INS-14, INS-26)
-- ===========================================================================
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"accepts_guests": true}')), 'ok', 'T1 aceita convidados, sem limite');
SELECT is((SELECT string_agg(k || '=' || pg_temp.out(pg_temp.sub(5, 3, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(300, o))), ' ' ORDER BY k) FROM (VALUES
  ('a', '{"cpf": "11111111111"}'::jsonb), ('b', '{"name": "Só"}'), ('c', '{"gender": null}'), ('d', '{"birth_date": null}'), ('e', '{"birth_date": "2999-01-01"}'), ('f', '{"mobile_whatsapp": "52998224725"}'),
  ('g', '{"declared_guest": false}'), ('h', '{"role_id": "x"}'), ('i', jsonb_build_object('declared_guest', false, 'ministry_g12_id', pg_temp.m(5))),
  ('j', jsonb_build_object('cell_id', pg_temp.m(200))), ('k', jsonb_build_object('mobile_whatsapp', '51987000011')), ('l', jsonb_build_object('cpf', pg_temp.cpf(5))),
  ('m', jsonb_build_object('cpf', pg_temp.cpf(14))), ('n', '{"email": "ruim"}')) v (k, o)),
  'a=cpf_invalid/cpf b=name_invalid/name c=gender_required/gender d=birth_date_required/birth_date e=birth_date_future/birth_date f=mobile_invalid/mobile_whatsapp g=ministry_required/ministry_g12_id h=invalid_input/role_id i=ministry_not_found/ministry_g12_id j=ministry_required/ministry_g12_id k=value_in_use/mobile_whatsapp l=own_cpf/cpf m=cpf_unavailable/cpf n=email_invalid/email',
  'os dados da outra pessoa');
SELECT is(pg_temp.obj(5, format('SELECT public.registration_submit(%L, ''class'', %L, ''other'', NULL, %s, ''v1'')', pg_temp.m(5003), pg_temp.m(110), pg_temp.person(300, '{"mobile_whatsapp": "51987000011"}'))) ->> 'message',
  'Este celular já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja.', 'INS-26: não diz de quem é');
SELECT is(pg_temp.res(5, format('SELECT public.registration_submit(%L, ''class'', %L, ''other'', NULL, %s, NULL)', pg_temp.m(5003), pg_temp.m(110), pg_temp.person(300))), 'consent_required/consent', 'INS-11: a autorização');
SELECT is((SELECT count(*)::int FROM public.members WHERE in_consolidation), 0, 'nenhuma recusa cria cadastro');
SELECT is(pg_temp.out(pg_temp.sub(5, 3, 'class', pg_temp.m(110), 'other', NULL,
  pg_temp.person(300, jsonb_build_object('declared_guest', false, 'ministry_g12_id', pg_temp.m(4), 'cell_id', pg_temp.m(200), 'email', 'nova@exemplo.com')))), 'new/confirmed/enrolled', 'pessoa nova, inscrita e matriculada');
SELECT is((SELECT concat_ws('/', m.in_consolidation, m.registration_source, m.registration_source_id = pg_temp.m(110), m.has_leadership, coalesce(m.leader_id::text, '-'), coalesce(m.role_id::text, '-'), coalesce(m.auth_user_id::text, '-'), m.created_by = pg_temp.m(5))
             FROM public.members m JOIN public.registrations r ON r.member_id = m.id WHERE r.id = pg_temp.m(5003)), 't/class_registration/t/f/-/-/-/t', 'INS-21: marca, origem, sem líder, função nem conta');
SELECT is(pg_temp.obj(8, format('SELECT to_jsonb(x) FROM public.registrations_list(''class'', %L) x WHERE id = %L', pg_temp.m(110), pg_temp.m(5003))) - ARRAY['id', 'member_id', 'created_at', 'confirmed_at', 'receipt_number', 'enrollment_id', 'member_name'],
  jsonb_build_object('amount', 0.00, 'cell_id', pg_temp.m(200), 'channel', 'other', 'is_self', false, 'status', 'confirmed', 'expires_at', NULL, 'member_cpf', NULL, 'refund_due', false, 'step_reason', NULL, 'cancelled_at', NULL,
    'cancel_reason', NULL, 'ministry_name', 'João Ins e Maria Ins', 'declared_guest', false, 'member_deleted', false, 'receipt_method', 'free', 'enrollment_step', 'enrolled', 'enrollment_status', 'in_progress', 'cell_leader_name', 'Felipe Rocha Ins',
    'cell_meeting_day', 'Quarta', 'cell_neighborhood', 'Centro', 'cancelled_by_name', NULL, 'registered_by_name', 'Bruno Lima Ins', 'member_in_consolidation', true), 'INS-22: a linha do gestor, sem CPF');
SELECT is(pg_temp.out(pg_temp.sub(5, 4, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(300, '{"name": "Outro Nome"}'))), 'same/confirmed/enrolled', 'quem inscreveu retoma');
SELECT is(pg_temp.out(pg_temp.sub(11, 4, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(300))), 'already_registered', 'outro inscritor é recusado');
SELECT is(pg_temp.out(pg_temp.sub(5, 5, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(11, '{"name": "Nome Trocado", "mobile_whatsapp": null}'))), 'new/confirmed/enrolled', 'INS-13: CPF de quem já tem cadastro');
SELECT is((SELECT m.name || '/' || m.mobile_whatsapp || '/' || r.informed_name FROM public.registrations r JOIN public.members m ON m.id = r.member_id WHERE r.id = pg_temp.m(5005)), 'Rute Souza Ins/51987000011/Nome Trocado', 'o cadastro não muda');
SELECT is(pg_temp.out(pg_temp.sub(5, 6, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(10))), 'person_not_eligible', 'INS-13: inativo, sem o motivo');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, 'SELECT string_agg(concat_ws(''/'', is_self, person_name, made_by, status, is_direct), '', '' ORDER BY created_at, registration_id) FROM public.my_registrations()') r),
  't/Bruno Lima Ins/self/confirmed/f, f/' || (SELECT informed_name FROM public.registrations WHERE id = pg_temp.m(5003)) || '/other/confirmed/f, f/Nome Trocado/other/confirmed/f', 'Minhas inscrições de Bruno: o nome que ele informou');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(11, 'SELECT string_agg(concat_ws(''/'', is_self, person_name, made_by), '','') FROM public.my_registrations()') r), 't/Rute Souza Ins/other', 'e as de Rute: a feita para ela');
SELECT is(pg_temp.res(11, format('SELECT public.registration_receipt(%L)', pg_temp.m(5001))), 'registration_not_found', 'comprovante de outra pessoa');
SELECT is((SELECT concat_ws('/', j ->> 'name', j ->> 'school_name', j ->> 'method') FROM pg_temp.obj(5, format('SELECT public.registration_receipt(%L)', pg_temp.m(5001))) j), 'T1/Ins Escola Um/free', 'o próprio comprovante');

-- As recusas que dependem dos cadastros contam para quem envia, e só para ele
SELECT is(pg_temp.sub(7, 6, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(301, '{"mobile_whatsapp": "51987000011"}')),
  '{"result": "refused", "code": "value_in_use", "field": "mobile_whatsapp", "fields": ["mobile_whatsapp"], "message": "Este celular já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja."}'::jsonb, 'a recusa volta como resultado');
SELECT is((SELECT string_agg(DISTINCT pg_temp.out(pg_temp.sub(7, 6, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(301, '{"name": "Só"}'))), '') FROM generate_series(1, 3)), 'name_invalid/name', 'a forma não conta');
SELECT is((SELECT count(*) FILTER (WHERE j ->> 'code' = 'value_in_use') || '/' || count(*) FILTER (WHERE j ->> 'result' = 'locked') || '/' || max(j ->> 'retry_after_minutes')
             FROM (SELECT pg_temp.sub(7, 6, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(301, '{"mobile_whatsapp": "51987000011"}')) AS j FROM generate_series(1, 21) OFFSET 0) t), '19/2/60', 'vinte recusas por hora');
SELECT is(pg_temp.sub(7, 6, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(301)) ->> 'result', 'locked', 'e mais nenhum envio de outra pessoa');
SELECT is((SELECT count(*)::int FROM public.members WHERE cpf = pg_temp.cpf(301)), 0, 'nem cadastro');
SELECT is(pg_temp.sub(5, 3, 'class', pg_temp.m(110), 'other', NULL, pg_temp.person(300)) ->> 'result', 'ok', 'os demais seguem');

-- ===========================================================================
-- 4. Ministério, célula e CPF (INS-11 a INS-13; DT-EE-21)
-- ===========================================================================
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, 'SELECT string_agg(name, '', '') FROM public.g12_couple_options(ARRAY[''%ins%'']) WHERE name LIKE ''%João%'' OR name LIKE ''%Maria%''') r), 'João Ins e Maria Ins', 'o casal aparece uma vez, só com os nomes');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, format('SELECT jsonb_agg(to_jsonb(c) - ''cell_id'') FROM public.g12_cell_options(%L) c', pg_temp.m(3))) r), '[{"leader_name": "Felipe Rocha Ins", "meeting_day": "Quarta", "neighborhood": "Centro"}]', 'INS-12: as células da esposa também, só líder, dia e bairro');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, format('SELECT count(*) FROM public.g12_cell_options(%L)', pg_temp.m(5))) r), '0', 'quem não é G12 não tem lista');
SELECT is((SELECT string_agg(pg_temp.obj(5, format('SELECT public.registration_cpf_check(%L)', c)) ->> 'result', ' ') FROM (VALUES (pg_temp.cpf(5)), (pg_temp.cpf(11)), (pg_temp.cpf(14)), (pg_temp.cpf(999)), ('123')) v (c)), 'own_cpf registered unavailable new invalid', 'a conferência do CPF');
SELECT is((SELECT count(*)::int FROM private.sign_in_throttle WHERE kind = 'registration_cpf_check' AND cardinality(failures) = 4), 1, 'cada consulta conta, sem o CPF');
SELECT is((SELECT string_agg(x, ' ') FROM (SELECT pg_temp.obj(5, format('SELECT public.registration_cpf_check(%L)', pg_temp.cpf(1000 + n))) ->> 'result' AS x FROM generate_series(1, 17) n OFFSET 0) t), repeat('new ', 16) || 'locked', 'a 21ª na hora é bloqueada');

-- ===========================================================================
-- 5. Com aprovação (ESC-39)
-- ===========================================================================
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp, cpf, birth_date)
SELECT pg_temp.m(n), 'Aluno ' || chr(44 + n) || ' Ins', 'M', pg_temp.m(4), true, '5198' || lpad((7000000 + n)::text, 7, '0'), pg_temp.cpf(n), '1990-01-01' FROM generate_series(21, 27) n;
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp, cpf, birth_date) VALUES (pg_temp.m(28), 'Aluno Certo Ins', 'F', pg_temp.m(4), true, '51987000028', pg_temp.cpf(28), '1990-01-01');
INSERT INTO public.member_certifications (member_id, school_id, source, completed_on) VALUES (pg_temp.m(28), pg_temp.m(100), 'manual', public.sp_today());
SELECT is((SELECT string_agg(pg_temp.out(pg_temp.sub(8, 20 + n, 'class', pg_temp.m(111), 'staff', 20 + n)), ' ') FROM generate_series(1, 4) n), 'new/confirmed/awaiting_approval new/confirmed/awaiting_approval new/confirmed/awaiting_approval new/confirmed/awaiting_approval', 'INS-28: o gestor inscreve quatro');
SELECT is((SELECT count(*)::int FROM public.receipts c JOIN public.registrations r ON r.id = c.registration_id WHERE r.class_id = pg_temp.m(111)), 4, 'com comprovante, antes da matrícula');
SELECT is(pg_temp.res(8, format('SELECT public.close_school_class(%L)', pg_temp.m(111))), 'registrations_pending', 'ESC-10: não encerra com matrícula pendente');
SELECT is(pg_temp.res(8, format('SELECT public.delete_school_class(%L)', pg_temp.m(111))), 'class_has_registrations', 'ESC-32');
SELECT is(pg_temp.res(13, format('SELECT public.registration_approve(ARRAY[%L]::uuid[])', pg_temp.m(5021))), '42501', 'ESC-16: o professor não aprova');
SELECT is(pg_temp.val(8, format('SELECT public.registration_approve(ARRAY[%L]::uuid[])', pg_temp.m(5021))) #>> '{}', '1', 'aprova uma');
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(22);
SELECT is(pg_temp.res(8, format('SELECT public.registration_approve(ARRAY[%L, %L, %L]::uuid[])', pg_temp.m(5021), pg_temp.m(5022), pg_temp.m(5023))), 'batch/member_inactive,not_awaiting', 'tudo ou nada, com cada motivo');
SELECT is((SELECT enrollment_step::text FROM public.registrations WHERE id = pg_temp.m(5023)), 'awaiting_approval', 'nenhuma mudou');
SELECT is(pg_temp.res(8, format('SELECT public.registration_refuse(%L, '' '')', pg_temp.m(5022))), 'reason_required/reason', 'recusar pede o motivo');
SELECT is(pg_temp.res(8, format('SELECT public.registration_refuse(%L, ''Turma cheia'')', pg_temp.m(5022))), 'ok', 'recusa');
SELECT is((SELECT status || '/' || cancel_reason || '/' || (cancelled_by = pg_temp.m(8)) FROM public.registrations WHERE id = pg_temp.m(5022)), 'cancelled/Turma cheia/true', 'vira Cancelada, com o motivo');
SELECT is(pg_temp.res(8, format('SELECT public.registration_refuse(%L, ''x'')', pg_temp.m(5021))), 'not_awaiting', 'matriculada não é recusada');

-- Matrícula pendente: ficou inativo antes da confirmação
SELECT pg_temp.payments(true);
SELECT is(pg_temp.save_class(111, pg_temp.cfg('{"enrollment_mode": "automatic", "prices": [{"amount": 80, "until": null}], "methods": ["pix"], "fee_mode": "absorb"}')), 'ok', 'T2: paga e automática');
SELECT is(pg_temp.out(pg_temp.sub(8, 25, 'class', pg_temp.m(111), 'staff', 25)), 'new/pending_payment', 'aguarda o pagamento');
SELECT is((SELECT expires_at = public.sp_instant(public.sp_today() + 31) FROM public.registrations WHERE id = pg_temp.m(5025)), true, 'INS-28: a vaga espera até o fim do prazo');
SELECT is(pg_temp.out(pg_temp.sub(25, 26, 'class', pg_temp.m(110), 'self')), 'session_ended', 'sem conta não há sessão');
SELECT is(pg_temp.out(pg_temp.sub(8, 27, 'class', pg_temp.m(110), 'staff', 25)), 'in_progress_elsewhere', 'ESC-13: inscrita em outra turma da escola');
SELECT is(pg_temp.res(8, format('SELECT public.enroll_members(%L, ARRAY[%L]::uuid[])', pg_temp.m(111), pg_temp.m(25))), 'batch/registration_pending_payment', 'ESC-11: matrícula direta de quem aguarda o pagamento');
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(25);
SELECT is((SELECT concat_ws('/', r.status, r.enrollment_step, r.step_reason IS NOT NULL, r.enrollment_id IS NULL) FROM private.registration_confirm(pg_temp.m(5025), 'pix', 80) r), 'confirmed/pending/t/t', 'ESC-39: o pagamento não se perde');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(8, format('SELECT registrations_pending_enrollment_count || ''/'' || registrations_awaiting_approval_count || ''/'' || registrations_pending_payment_count || ''/'' || is_paid FROM public.school_classes_view WHERE id = %L', pg_temp.m(111))) r), '1/2/0/true', 'as contagens da turma');
UPDATE public.members SET is_active = true WHERE id = pg_temp.m(25);
SELECT is(pg_temp.val(8, format('SELECT public.registration_approve(ARRAY[%L]::uuid[])', pg_temp.m(5025))) #>> '{}', '1', 'resolvida pelo gestor');
SELECT is(pg_temp.res(8, format('SELECT public.remove_enrollment(%L)', (SELECT enrollment_id FROM public.registrations WHERE id = pg_temp.m(5025)))), 'refund_required', 'remover o pago só depois da devolução');

SELECT is((SELECT (pg_temp.obj(8, format('SELECT public.registration_target_summary(''class'', %L)', pg_temp.m(111))) ->> 'to_cancel')::int), 3, 'a paga fica fora das que serão canceladas');
SELECT is(pg_temp.res(8, format('SELECT public.set_enrollment_status(%L, ARRAY[%L]::uuid[], ''approved'', NULL)', pg_temp.m(111), (SELECT enrollment_id FROM public.registrations WHERE id = pg_temp.m(5025)))), 'ok', 'o pago é aprovado');
SELECT is((SELECT (pg_temp.obj(8, format('SELECT public.registration_target_summary(''class'', %L)', pg_temp.m(111))) ->> 'to_cancel')::int), 3, 'e continua contado uma vez só');

-- ===========================================================================
-- 6. Prazo de pagamento e vagas (INS-03, INS-05, INS-15, INS-18)
-- ===========================================================================
SELECT is(pg_temp.new_event('Ins Pago', pg_temp.ev_cfg('{"capacity": 1, "prices": [{"amount": 50, "until": null}], "methods": ["pix"], "fee_mode": "add"}')) ~ '^[0-9a-f-]{36}$', true, 'evento pago, com uma vaga');
SELECT is(pg_temp.out(pg_temp.sub(5, 40, 'event', pg_temp.ev('Ins Pago'), 'self')), 'new/pending_payment', 'Bruno aguarda');
SELECT is((SELECT expires_at - now() FROM public.registrations WHERE id = pg_temp.m(5040)), private.registration_hold_interval(), 'pela validade do Pix');
SELECT is(pg_temp.out(pg_temp.sub(11, 41, 'event', pg_temp.ev('Ins Pago'), 'self')), 'sold_out', 'a que aguarda ocupa a vaga');
UPDATE public.registrations SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 minute' WHERE id = pg_temp.m(5040);
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(5, format('SELECT status FROM public.my_registrations() WHERE registration_id = %L', pg_temp.m(5040))) r), 'expired', 'vencida, já aparece expirada');
SELECT is((SELECT j #>> '{seats_left}' || '/' || (j #>> '{self,registration,status}') FROM pg_temp.obj(5, format('SELECT public.registration_page(''event'', %L)', pg_temp.ev('Ins Pago'))) j), '1/expired', 'e a vaga volta');
SELECT is((SELECT status::text FROM public.registrations WHERE id = pg_temp.m(5040)), 'pending_payment', 'antes do agendador');
SELECT is(pg_temp.out(pg_temp.sub(11, 41, 'event', pg_temp.ev('Ins Pago'), 'self')), 'new/pending_payment', 'Rute ocupa a vaga');
SELECT is((SELECT status::text FROM public.registrations WHERE id = pg_temp.m(5040)), 'expired', 'e a vencida é gravada na mesma operação');
SELECT is((SELECT updated_by_kind || '/' || coalesce(updated_by::text, '-') FROM public.registrations WHERE id = pg_temp.m(5040)), 'system/-', 'pelo Sistema, e não por quem chegou depois');
SELECT is((SELECT created_by_kind || '/' || (created_by = pg_temp.m(11)) FROM public.registrations WHERE id = pg_temp.m(5041)), 'member/true', 'e a nova, por Rute');
SELECT is((SELECT r.status::text FROM private.registration_confirm(pg_temp.m(5041), 'pix', 50) r), 'confirmed', 'paga');
INSERT INTO public.registrations (id, event_id, member_id, channel, registered_by, status, amount, expires_at, created_at)
VALUES (pg_temp.m(5042), pg_temp.ev('Ins Pago'), pg_temp.m(23), 'self', pg_temp.m(23), 'pending_payment', 50, now() - interval '5 minutes', now() - interval '1 hour');
SELECT cmp_ok(private.registration_expire_due(), '>=', 1, 'INS-15: o agendador expira as vencidas');
SELECT is((SELECT status::text FROM public.registrations WHERE id = pg_temp.m(5042)), 'expired', 'e só elas');
SELECT is(pg_temp.val(7, format('SELECT refund_due FROM public.registrations_list(''event'', %L) WHERE id = %L', pg_temp.ev('Ins Pago'), pg_temp.m(5041))) #>> '{}', 'true', 'a paga precisa de devolução');
-- O início do evento expira
SELECT is(pg_temp.new_event('Ins Logo', pg_temp.ev_cfg('{"prices": [{"amount": 50, "until": null}], "methods": ["pix"], "fee_mode": "add"}'), 20) ~ '^[0-9a-f-]{36}$', true, 'outro evento pago');
SELECT is(pg_temp.out(pg_temp.sub(7, 43, 'event', pg_temp.ev('Ins Logo'), 'staff', 5)), 'new/pending_payment', 'feita pelo gestor');
SELECT is((SELECT r.expires_at = e.starts_at FROM public.registrations r JOIN public.church_events e ON e.id = r.event_id WHERE r.id = pg_temp.m(5043)), true, 'nunca passa do início');
SELECT is(pg_temp.res(7, format('SELECT public.save_church_event(%L, ''Ins Logo'', ''D'', %L, NULL, ''Templo'', NULL, NULL, NULL)', pg_temp.ev('Ins Logo'), (public.sp_today() + 10)::timestamp + time '19:00')), 'ok', 'adiantado');
SELECT is((SELECT r.expires_at = e.starts_at FROM public.registrations r JOIN public.church_events e ON e.id = r.event_id WHERE r.id = pg_temp.m(5043)), true, 'a espera acompanha');
SELECT pg_temp.payments(false);

-- ===========================================================================
-- 7. Matrícula direta, vagas da turma e remoção (ESC-11, ESC-31, INS-03)
-- ===========================================================================
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"capacity": 2}')), 'capacity_below_occupied/capacity', 'três ocupadas');
SELECT is(pg_temp.save_class(110, pg_temp.cfg('{"capacity": 4}')), 'ok', 'uma vaga livre');
SELECT is(pg_temp.res(8, format('SELECT public.enroll_members(%L, ARRAY[%L, %L]::uuid[])', pg_temp.m(110), pg_temp.m(27), pg_temp.m(26))), 'not_enough_seats/member_ids', 'duas em uma vaga');
SELECT is(pg_temp.res(8, format('SELECT public.enroll_members(%L, ARRAY[%L]::uuid[])', pg_temp.m(110), pg_temp.m(26))), 'ok', 'matrícula direta na última vaga');
SELECT is(pg_temp.out(pg_temp.sub(8, 50, 'class', pg_temp.m(110), 'staff', 27)), 'sold_out', 'a direta ocupa a vaga');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(8, format('SELECT is_direct FROM public.school_enrollments_view WHERE class_id = %L AND member_id = %L', pg_temp.m(110), pg_temp.m(26))) r), 'true', 'marcada como direta');
SELECT is(pg_temp.res(8, format('SELECT public.remove_enrollment(%L)', (SELECT enrollment_id FROM public.registrations WHERE id = pg_temp.m(5001)))), 'ok', 'ESC-31: remove Bruno');
SELECT is((SELECT status || '/' || coalesce(enrollment_step::text, '-') FROM public.registrations WHERE id = pg_temp.m(5001)), 'cancelled/-', 'a inscrição é cancelada junto');
SELECT is((SELECT count(*)::int FROM public.receipts WHERE registration_id = pg_temp.m(5001)), 1, 'o comprovante fica');
SELECT is(pg_temp.out(pg_temp.sub(5, 51, 'class', pg_temp.m(110), 'self')), 'new/confirmed/enrolled', 'Bruno volta');
SELECT is((SELECT number FROM public.receipts WHERE registration_id = pg_temp.m(5051)), 'UV-' || extract(year FROM public.sp_today()) || '-' || lpad((SELECT last_number FROM private.receipt_counters WHERE prefix = 'UV' AND year = extract(year FROM public.sp_today()))::text, 6, '0'), 'com número novo, nunca reaproveitado');
SELECT is(pg_temp.res(8, format('SELECT public.set_enrollment_status(%L, ARRAY[%L]::uuid[], ''approved'', NULL)', pg_temp.m(110), (SELECT enrollment_id FROM public.registrations WHERE id = pg_temp.m(5051)))), 'ok', 'aprovado');
SELECT is(pg_temp.res(8, format('SELECT public.registration_cancel(%L)', pg_temp.m(5051))), 'enrollment_approved', 'INS-15: a do aprovado não é cancelada');
SELECT is(pg_temp.res(8, format('SELECT public.registration_cancel(%L)', pg_temp.m(5003))), 'ok', 'a de um aluno em andamento é');
SELECT is((SELECT (deleted_at IS NOT NULL)::text FROM public.school_enrollments WHERE id = (SELECT enrollment_id FROM public.registrations WHERE id = pg_temp.m(5003)) OR (class_id = pg_temp.m(110) AND member_id = (SELECT member_id FROM public.registrations WHERE id = pg_temp.m(5003)))), 'true', 'e sai da turma');
SELECT is((SELECT string_agg(n || ':' || pg_temp.res(n, format('SELECT public.registration_cancel(%L)', pg_temp.m(5005))), ' ' ORDER BY n) FROM unnest(ARRAY[5, 7, 9, 11]) n), '5:42501 7:42501 9:42501 11:42501', 'nem o inscritor, o professor, o inscrito ou o gestor de eventos cancelam');
SELECT is(pg_temp.val(8, format('SELECT public.cancel_class_registrations(%L)', pg_temp.m(110))) #>> '{}', '{"cancelled": 1, "paid_kept": 0, "approved_kept": 1, "students_removed": 1}', 'cancelar as da turma: fica o aprovado');
SELECT is((SELECT count(*)::int FROM public.school_enrollments WHERE class_id = pg_temp.m(110) AND deleted_at IS NULL), 2, 'e a matrícula direta');
SELECT is(pg_temp.out(pg_temp.sub(8, 52, 'class', pg_temp.m(112), 'staff', 5)), 'new/confirmed/enrolled', 'certificado em E1, entra em E2');

-- ===========================================================================
-- 8. O professor (ESC-16, INS-28) e o membro comum
-- ===========================================================================
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(13, format('SELECT string_agg(concat_ws(''/'', member_name, status, enrollment_step), '','') FROM public.class_registrations_teacher_list(%L)', pg_temp.m(112))) r), 'Bruno Lima Ins/confirmed/enrolled', 'vê nome, estado e matrícula');
SELECT is((SELECT string_agg(DISTINCT pg_temp.res(13, q), ',') FROM unnest(ARRAY[format('SELECT count(*) FROM public.registrations_list(''class'', %L)', pg_temp.m(112)), 
  format('SELECT public.registration_config(''class'', %L)', pg_temp.m(112)), format('SELECT count(*) FROM public.class_registrations_teacher_list(%L)', pg_temp.m(110)), format('SELECT public.cancel_class_registrations(%L)', pg_temp.m(112)),
  format('SELECT public.registration_refuse(%L, ''x'')', pg_temp.m(5052))]) q), '42501', 'não vê a lista do gestor nem a turma dos outros');
SELECT is(pg_temp.obj(13, format('SELECT public.registration_target_summary(''class'', %L)', pg_temp.m(112))) ?| ARRAY['price', 'refund_due', 'to_cancel', 'approved_students'], false, 'nas contagens, sem valor nem devolução');
SELECT is(pg_temp.out(pg_temp.sub(13, 60, 'class', pg_temp.m(112), 'staff', NULL, pg_temp.person(600))), 'missing_prerequisites', 'valem as mesmas regras');
SELECT is(pg_temp.out(pg_temp.sub(13, 61, 'class', pg_temp.m(110), 'staff', 24)), '42501', 'nem em turma alheia');
SELECT is(pg_temp.out(pg_temp.sub(5, 61, 'class', pg_temp.m(110), 'staff', 24)), '42501', 'nem o membro comum');
SELECT is(pg_temp.res(8, format('SELECT count(*) FROM public.person_options(''registration'', ''{}'', %L)', gen_random_uuid())) || ' ' || pg_temp.res(7, format('SELECT count(*) FROM public.person_options(''registration'', ''{}'', _event_id => %L)', gen_random_uuid())),
  'class_not_found event_not_found', 'o seletor de um alvo que não existe');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(13, format('SELECT string_agg(coalesce(block_code, ''-''), '','') FROM public.person_options(''registration'', ARRAY[''%%ins%%'', ''%%bruno%%''], %L)', pg_temp.m(112))) r), 'already_registered', 'o seletor diz o motivo');
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(13, format('SELECT count(*) FROM public.person_options(''registration'', ''{}'', %L) WHERE in_consolidation', pg_temp.m(112))) r), '0', 'e não mostra quem está Em Consolidação');

SELECT is(pg_temp.save_class(112, pg_temp.cfg('{"enrollment_mode": "approval"}')), 'ok', 'T3 com aprovação');
SELECT is((SELECT pg_temp.out(r) || '/' || ((r -> 'registration') ?| ARRAY['amount', 'receipt_number', 'receipt_method']) FROM pg_temp.sub(13, 62, 'class', pg_temp.m(112), 'staff', 28) r), 'new/confirmed/awaiting_approval/false', 'o professor inscreve, sem ver valor nem número');

-- ===========================================================================
-- 9. Membro excluído (INS-22) e anonimato da recusa
-- ===========================================================================
SELECT is(pg_temp.out(pg_temp.sub(8, 70, 'class', pg_temp.m(110), 'staff', 24)), 'in_progress_elsewhere', 'Aluno D aguarda em T2');
UPDATE public.members SET deleted_at = now() WHERE id = pg_temp.m(24);
SELECT is((SELECT r ->> 'ok' FROM pg_temp.api(8, format('SELECT member_deleted || ''/'' || status FROM public.registrations_list(''class'', %L) WHERE member_id = %L', pg_temp.m(111), pg_temp.m(24))) r), 'true/confirmed', 'continua na lista, como "Cadastro excluído"');
SELECT is((private.registration_target_facts('class', pg_temp.m(111)) ->> 'occupied')::int, 4, 'e ocupando a vaga');
SELECT is(pg_temp.out(pg_temp.sub(8, 71, 'class', pg_temp.m(110), 'staff', 24)), 'person_not_found/member_id', 'não é inscrito de novo');

SELECT * FROM finish();
ROLLBACK;
