-- E2.13 (rodada final): a exportação dos relatórios para Excel (cell_reports_export) e o número da
-- célula (cells.code), pela sessão de cada persona.
-- Spec: docs/specs/e2-13-exportacao-excel.md (RN-01, RN-03 a RN-08, RN-10 a RN-15; DT-04 a DT-11).
-- Massa (dados fictícios): Samuel (pastor, Líder), Pedro (G12 de Samuel, Líder), André (de Pedro, Líder),
-- Rita (Administrador), Carla (Membro, de André), Hugo (só "Exportar", sem lista de Relatórios) e Lia (só
-- "Visualizar Relatórios" e "Exportar"). Células: C1 (André, Quarta 20:00, Evangelística), C2 (Pedro, Terça
-- 19:00, Discipulado) e C3 (Samuel, Domingo 18:00, Macrocélula). Relógio fixo nas funções privadas
-- (terça 24/11/2026 21:00 em Brasília); a RPC usa o relógio real e só confere o contrato e o evento.
-- Rodar com: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(76);

CREATE FUNCTION pg_temp.u(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('a2130000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c2130000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.c(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('d2130000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.r(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('e2130000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.mob(_n int) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT '5192130' || lpad(_n::text, 4, '0') $$;
CREATE FUNCTION pg_temp.role(_name text) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT id FROM public.roles WHERE name = _name $$;
CREATE FUNCTION pg_temp.br(_ts text) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS
$$ SELECT (_ts || ' America/Sao_Paulo')::timestamptz $$;

-- Isola a massa (desfeito no ROLLBACK).
SET LOCAL session_replication_role = replica;
UPDATE public.members SET deleted_at = now() WHERE deleted_at IS NULL;
UPDATE public.cells SET deleted_at = now() WHERE deleted_at IS NULL;
UPDATE public.cell_reports SET deleted_at = now() WHERE deleted_at IS NULL;
SET LOCAL session_replication_role = origin;

INSERT INTO public.roles (id, name) VALUES
  ('f2130000-0000-0000-0000-000000000001', 'So Exporta E213'),
  ('f2130000-0000-0000-0000-000000000002', 'Secretaria E213');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  ('f2130000-0000-0000-0000-000000000001', 'export_cell_reports'),
  ('f2130000-0000-0000-0000-000000000002', 'view_all_reports'),
  ('f2130000-0000-0000-0000-000000000002', 'export_cell_reports');

INSERT INTO auth.users (id, email)
SELECT pg_temp.u(n), 'e213-' || n || '@teste.invalid' FROM generate_series(1, 7) n;

INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, auth_user_id, role_id, is_active, mobile_whatsapp) VALUES
  (pg_temp.m(1), 'Samuel Teste', 'M', true,  NULL,         false, pg_temp.u(1), pg_temp.role('Líder'),         true, pg_temp.mob(1)),
  (pg_temp.m(2), 'Pedro Teste',  'M', false, pg_temp.m(1), true,  pg_temp.u(2), pg_temp.role('Líder'),         true, pg_temp.mob(2)),
  (pg_temp.m(3), 'André Teste',  'M', false, pg_temp.m(2), true,  pg_temp.u(3), pg_temp.role('Líder'),         true, pg_temp.mob(3)),
  (pg_temp.m(4), 'Rita Teste',   'F', false, pg_temp.m(2), true,  pg_temp.u(4), pg_temp.role('Administrador'), true, pg_temp.mob(4)),
  (pg_temp.m(5), 'Carla Teste',  'F', false, pg_temp.m(3), true,  pg_temp.u(5), pg_temp.role('Membro'),        true, pg_temp.mob(5)),
  (pg_temp.m(6), 'Hugo Teste',   'M', false, pg_temp.m(3), true,  pg_temp.u(6), 'f2130000-0000-0000-0000-000000000001', true, pg_temp.mob(6)),
  (pg_temp.m(7), 'Lia Teste',    'F', false, pg_temp.m(3), true,  pg_temp.u(7), 'f2130000-0000-0000-0000-000000000002', true, pg_temp.mob(7));

INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time,
                          street, number, neighborhood, city, state) VALUES
  (pg_temp.c(1), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Quarta',  '20:00', 'Rua das Flores', '100', 'Centro', 'Porto Alegre', 'RS'),
  (pg_temp.c(2), pg_temp.m(2), pg_temp.m(2), pg_temp.m(2), 'Discipulado',   'Terça',   '19:00', 'Rua B', NULL, 'Niterói', 'Canoas', 'RS'),
  (pg_temp.c(3), pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula',   'Domingo', '18:00', NULL, NULL, NULL, NULL, NULL);
SELECT private.rebuild_member_hierarchy();
-- As células contam desde sempre (a massa é de semanas passadas).
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id IN (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3));

-- Relatórios em replica, com o retrato da massa. R1 realizado (C1, semana 15/11), R2 "Não houve célula"
-- (C2, 15/11), R4 realizado (C3, 22/11), R5 excluído (C2, 22/11), R6 realizado (C3, semana REAL).
SET LOCAL session_replication_role = replica;
INSERT INTO public.cell_reports (id, cell_id, date, time, was_held, theme, reason_not_held, observations, visitors, offering,
                                 snapshot_leader_id, snapshot_timothy_id, snapshot_host_id, snapshot_cell_type,
                                 created_by, created_by_kind, created_at, deleted_at) VALUES
  (pg_temp.r(1), pg_temp.c(1), '2026-11-18', '20:00', true,  'A fé', NULL, 'Boa noite', '{"João","Maria"}', 50.5,
   pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', NULL, 'system', pg_temp.br('2026-11-18 21:00'), NULL),
  (pg_temp.r(2), pg_temp.c(2), '2026-11-17', '19:00', false, NULL, 'Chuva', 'Voltamos', '{}', NULL,
   pg_temp.m(2), pg_temp.m(2), pg_temp.m(2), 'Discipulado', NULL, 'system', pg_temp.br('2026-11-17 21:00'), NULL),
  (pg_temp.r(4), pg_temp.c(3), '2026-11-22', '18:00', true,  'Visão', NULL, NULL, '{}', 100,
   pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula', NULL, 'system', pg_temp.br('2026-11-22 19:00'), NULL),
  (pg_temp.r(5), pg_temp.c(2), '2026-11-24', '19:00', true,  'Excluído', NULL, NULL, '{}', 10,
   pg_temp.m(2), pg_temp.m(2), pg_temp.m(2), 'Discipulado', NULL, 'system', pg_temp.br('2026-11-24 21:00'), now()),
  (pg_temp.r(6), pg_temp.c(3), public.week_start(public.sp_today()), '18:00', true, 'Semana real', NULL, NULL, '{}', 7,
   pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula', NULL, 'system', now(), NULL);
INSERT INTO public.cell_report_participants (report_id, member_id)
SELECT pg_temp.r(1), pg_temp.m(n) FROM unnest(ARRAY[3, 5, 6]) n
UNION ALL SELECT pg_temp.r(4), pg_temp.m(n) FROM unnest(ARRAY[1, 5]) n;
SET LOCAL session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- Ajudantes
-- ---------------------------------------------------------------------------
-- Pela API: papel authenticated com o JWT da persona. Devolve o jsonb ou {"error": SQLSTATE, "detail": ...}.
CREATE FUNCTION pg_temp.run_as(_n int, _sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _v jsonb; _state text; _detail text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(_n), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE _sql INTO _v;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL;
    _v := jsonb_build_object('error', _state, 'detail', _detail);
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN _v;
END $$;

-- As linhas das funções privadas (como postgres, com a sessão da persona; as views leem o auth.uid()),
-- com o relógio de terça 24/11/2026 21:00 e as semanas 15/11 a 22/11: "semana:situação:líder".
CREATE FUNCTION pg_temp.rows(_n int, _filter text DEFAULT 'NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL') RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE _r text[];
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(_n), 'role', 'authenticated')::text, true);
  EXECUTE format($q$
    SELECT coalesce(array_agg(concat_ws(':', t.v ->> 0, t.v ->> 8, split_part(t.v ->> 4, ' ', 1),
                                        coalesce(t.v ->> 2, '-')) ORDER BY t.ord), '{}')
      FROM private.cell_report_export_rows(
             private.cell_report_filter_normalize(%s), '2026-11-15', '2026-11-22', pg_temp.br('2026-11-24 21:00')) x,
           LATERAL jsonb_array_elements(x.rows) WITH ORDINALITY AS t(v, ord)
  $q$, _filter) INTO _r;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN _r;
END $$;

-- As tuplas (jsonb) de uma persona e um filtro, com o mesmo relógio.
CREATE FUNCTION pg_temp.tuples(_n int, _filter text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _r jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(_n), 'role', 'authenticated')::text, true);
  EXECUTE format('SELECT x.rows FROM private.cell_report_export_rows(private.cell_report_filter_normalize(%s), ''2026-11-15'', ''2026-11-22'', pg_temp.br(''2026-11-24 21:00'')) x', _filter) INTO _r;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN _r;
END $$;

-- ===========================================================================
-- 1. Estrutura, privilégios e a permissão (RN-01)
-- ===========================================================================
SELECT has_function('public', 'cell_reports_export', ARRAY['text[]', 'text', 'uuid', 'uuid[]', 'uuid[]', 'date', 'date', 'text[]', 'boolean'],
  'RN-01: a RPC cell_reports_export existe');
SELECT ok(has_function_privilege('authenticated', 'public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean)', 'EXECUTE')
      AND NOT has_function_privilege('service_role', 'public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean)', 'EXECUTE'),
  'RN-01: só authenticated executa a RPC (anon e service_role não)');
SELECT ok((SELECT prosecdef AND provolatile = 'v' FROM pg_proc WHERE oid = 'public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean)'::regprocedure),
  'DT-09: a RPC é definer e VOLATILE (o evento e a resposta saem na mesma transação)');
SELECT ok(NOT has_function_privilege('authenticated', 'private.cell_report_export_rows(private.cell_report_filter, date, date, timestamptz)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.cell_report_export_weeks(date, date, timestamptz)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.cell_report_export_labels(uuid, uuid[], uuid[], text[], boolean, text[], text)', 'EXECUTE')
      AND NOT has_schema_privilege('authenticated', 'private', 'USAGE'),
  'DT-01: as funções internas não têm EXECUTE pela API, nem USAGE no schema private');
SELECT is((SELECT count(*)::int FROM pg_enum WHERE enumtypid = 'public.permission_action'::regtype AND enumlabel = 'export_cell_reports'), 1,
  'RN-01: a permissão export_cell_reports existe no enum');
SELECT is((SELECT count(*)::int FROM pg_enum WHERE enumtypid = 'public.event_action'::regtype AND enumlabel = 'export'), 1,
  'RN-11: a ação export existe no enum dos eventos');
SELECT ok(EXISTS (SELECT 1 FROM public.role_permissions rp JOIN public.roles r ON r.id = rp.role_id WHERE r.name = 'Líder' AND rp.permission = 'export_cell_reports'),
  'RN-01: a Líder recebe a permissão pela migration');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.role_permissions rp JOIN public.roles r ON r.id = rp.role_id WHERE r.name = 'Membro' AND rp.permission = 'export_cell_reports'),
  'RN-01: a Membro não recebe');
SELECT ok('export_cell_reports' = ANY (public.active_permissions()::text[]),
  'RN-01: a permissão é ativa (a Administrador a recebe sozinha)');
SELECT is((SELECT (pg_temp.run_as(4, $$SELECT to_jsonb(public.viewer_has('export_cell_reports'))$$))::text), 'true',
  'RN-01: Rita (Administrador) tem a permissão');
SELECT is((SELECT (pg_temp.run_as(2, $$SELECT to_jsonb(public.viewer_has('export_cell_reports'))$$))::text), 'true',
  'RN-01: Pedro (Líder) tem a permissão');
SELECT is((SELECT (pg_temp.run_as(5, $$SELECT to_jsonb(public.viewer_has('export_cell_reports'))$$))::text), 'false',
  'RN-01: Carla (Membro) não tem a permissão');

-- ===========================================================================
-- 2. Recusas da RPC (RN-01, RN-03) e "sem evento"
-- ===========================================================================
SELECT is(pg_temp.run_as(5, $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.sp_today())$$) ->> 'error', '42501',
  'RN-01: sem a permissão (Carla), 42501');
SELECT is(pg_temp.run_as(6, $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.sp_today())$$) ->> 'error', '42501',
  'RN-01: só a permissão de exportar, sem a lista de Relatórios (Hugo), 42501');
SELECT is(pg_temp.run_as(2, $$SELECT public.cell_reports_export()$$) #>> '{error}', '22023',
  'RN-03: sem período, recusa (22023)');
SELECT matches(pg_temp.run_as(2, $$SELECT public.cell_reports_export()$$) ->> 'detail', 'export_period_required',
  'RN-03: o código é export_period_required');
SELECT matches(pg_temp.run_as(2, $$SELECT public.cell_reports_export(_date_from => '2020-01-01', _date_to => '2026-11-28')$$) ->> 'detail', 'export_period_too_long.*"max_weeks": ?13',
  'RN-03: mais de 13 semanas, export_period_too_long com max_weeks 13');
SELECT matches(pg_temp.run_as(2, $$SELECT public.cell_reports_export(_date_from => (public.sp_today() + 14), _date_to => (public.sp_today() + 20))$$) ->> 'detail', 'export_period_not_started',
  'RN-03: período que ainda não começou, export_period_not_started');
SELECT is((SELECT count(*)::int FROM public.events WHERE action = 'export'), 0,
  'RN-11: nenhuma recusa gravou evento');

-- ===========================================================================
-- 3. As linhas por persona, com o relógio fixo (RN-04 a RN-08, RN-10)
-- ===========================================================================
-- Rita (Administrador), semanas 15/11 e 22/11. Ordem da RN-08: semana, G12 (Pastores, nomes, sem G12),
-- nome do G12, líder. C3 (Samuel, pastor), C1 (André, G12 Pedro), C2 (Pedro, é o próprio G12).
SELECT is(pg_temp.rows(4),
  ARRAY['2026-11-15:not_sent:Samuel:pastors', '2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name',
        '2026-11-22:held:Samuel:pastors', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-04, RN-05, RN-08: uma linha por célula e semana, na ordem; "não enviado" e "ainda não ocorreu" pela situação do E2.09');
SELECT is(pg_temp.rows(4, 'NULL, NULL, NULL, NULL, NULL, NULL, NULL, true'),
  ARRAY['2026-11-15:held:André:name', '2026-11-22:held:Samuel:pastors'],
  'RN-07: Reunião = realizada tira as linhas sem relatório');
SELECT is(pg_temp.rows(4, 'NULL, NULL, NULL, NULL, NULL, NULL, NULL, false'),
  ARRAY['2026-11-15:not_held:Pedro:name'],
  'RN-07: Reunião = não houve célula');
SELECT is(pg_temp.rows(4, 'NULL, NULL, NULL, NULL, NULL, NULL, ARRAY[''Discipulado'']::text[], NULL'),
  ARRAY['2026-11-15:not_held:Pedro:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-07: Tipo vale sobre as duas partes (relatórios e células sem relatório)');
SELECT is(pg_temp.rows(4, format('NULL, NULL, ARRAY[%L]::uuid[], NULL, NULL, NULL, NULL, NULL', pg_temp.m(3))),
  ARRAY['2026-11-15:held:André:name', '2026-11-22:not_yet:André:name'],
  'RN-07: Líder = André traz as duas semanas dele');
SELECT is(pg_temp.rows(4, format('NULL, NULL, NULL, ARRAY[%L]::uuid[], NULL, NULL, NULL, NULL', pg_temp.m(2))),
  ARRAY['2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-07: G12 = Pedro inclui a célula dele mesmo e a de André');
SELECT is(pg_temp.rows(4, format('NULL, %L, NULL, NULL, NULL, NULL, NULL, NULL', pg_temp.c(1))),
  ARRAY['2026-11-15:held:André:name', '2026-11-22:not_yet:André:name'],
  'RN-07: Célula = C1');
SELECT is(pg_temp.rows(4, 'ARRAY[''%andre%'']::text[], NULL, NULL, NULL, NULL, NULL, NULL, NULL'),
  ARRAY['2026-11-15:held:André:name', '2026-11-22:not_yet:André:name'],
  'RN-07: a busca sem acento acha o líder nas duas partes');
SELECT is(pg_temp.rows(4, 'NULL, NULL, NULL, NULL, ''2026-11-22'', ''2026-11-28'', NULL, NULL'),
  ARRAY['2026-11-22:held:Samuel:pastors', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-03: o Período recorta as semanas');
-- Pedro (Líder, ministério dele): só as células de André e dele.
SELECT is(pg_temp.rows(2),
  ARRAY['2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-04: Pedro (Líder) exporta só o que vê: a célula do Samuel fica de fora');
-- Carla (Membro, sem células na hierarquia dela): só relatórios do escopo; nenhuma célula em (b).
SELECT is(pg_temp.rows(5),
  ARRAY['2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-04: Carla (Membro) exporta o ministério do G12 dela (Pedro), sem a célula do pastor');
-- Lia (só relatórios da igreja, sem ver células): só a parte (a).
SELECT is(pg_temp.rows(7),
  ARRAY['2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name', '2026-11-22:held:Samuel:pastors'],
  'RN-04: Lia vê os relatórios da igreja, e nenhuma linha "não enviado" (não vê as células)');
-- Relatório excluído não conta (R5 de C2 em 22/11): a linha de C2 é "não enviado", não "realizado".
SELECT ok((SELECT count(*) FROM unnest(pg_temp.rows(4)) x WHERE x LIKE '2026-11-22:held:Pedro%') = 0,
  'RN-10: o relatório excluído não aparece e a semana dele volta a "não enviado"');

-- Os campos de cada linha (RN-06, RN-12): realizado traz data, oferta e números; "não houve" traz o motivo.
SELECT is(
  (SELECT jsonb_build_array(v -> 2, v -> 4, v -> 5, v -> 6, v -> 7, v -> 8, v -> 9, v -> 10, v -> 11, v -> 12, v -> 13, v -> 14, v -> 15, v -> 16)
     FROM jsonb_array_elements(pg_temp.tuples(4, format('NULL, %L, NULL, NULL, NULL, NULL, NULL, NULL', pg_temp.c(1)))) v WHERE v ->> 0 = '2026-11-15'),
  '["name", "André Teste", "Rua das Flores", "100", "Centro", "held", "2026-11-18", "20:00", 50.5, 3, 2, null, "Boa noite", false]'::jsonb,
  'RN-06: célula realizada: data, horário, oferta, participantes e visitantes, observações e "não excluída"');
SELECT is(
  (SELECT jsonb_build_array(v -> 8, v -> 9, v -> 10, v -> 11, v -> 12, v -> 13, v -> 14, v -> 15)
     FROM jsonb_array_elements(pg_temp.tuples(4, format('NULL, %L, NULL, NULL, NULL, NULL, NULL, NULL', pg_temp.c(2)))) v WHERE v ->> 0 = '2026-11-15'),
  '["not_held", null, null, null, null, null, "Chuva", "Voltamos"]'::jsonb,
  'RN-06, RN-12: "Não houve célula" traz só o motivo e as observações, sem data, oferta nem números');
-- Célula excluída: as linhas do relatório dela continuam, marcadas (RN-10), sem linha de "não enviado" (b).
UPDATE public.cells SET deleted_at = now(), deleted_by = pg_temp.m(4) WHERE id = pg_temp.c(3);
SELECT is(pg_temp.rows(4),
  ARRAY['2026-11-15:held:André:name', '2026-11-15:not_held:Pedro:name',
        '2026-11-22:held:Samuel:pastors', '2026-11-22:not_yet:André:name', '2026-11-22:not_sent:Pedro:name'],
  'RN-10: célula excluída: o relatório dela aparece; sem relatório, não vira "não enviado"');
SELECT is((SELECT v -> 16 FROM jsonb_array_elements(pg_temp.tuples(4, 'NULL, NULL, NULL, NULL, NULL, NULL, NULL, true')) v WHERE v ->> 4 LIKE 'Samuel%'), 'true'::jsonb,
  'RN-10: a coluna "Célula excluída" vem verdadeira');
UPDATE public.cells SET deleted_at = NULL, deleted_by = NULL WHERE id = pg_temp.c(3);

-- Célula inativa e semana em que ainda não existia (RN-05; histórico do E2.09).
UPDATE private.cell_active_periods SET periods = tstzmultirange(tstzrange(pg_temp.br('2026-11-17 00:00'), NULL)) WHERE cell_id = pg_temp.c(1);
SELECT is(pg_temp.rows(4, format('NULL, %L, NULL, NULL, NULL, NULL, NULL, NULL', pg_temp.c(1))),
  ARRAY['2026-11-15:held:André:name', '2026-11-22:not_yet:André:name'],
  'RN-05: o relatório existente conta mesmo que a célula só tenha entrado depois; a semana atual segue "ainda não ocorreu"');
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id = pg_temp.c(1);

-- ===========================================================================
-- 4. A semana real: o contrato da RPC, o evento e "tudo ou nada" (RN-03, RN-11, RN-13)
-- ===========================================================================
CREATE TEMP TABLE resp AS SELECT 1 AS id, pg_temp.run_as(4,
  $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.week_start(public.sp_today()) + 6,
                                      _held => true, _search_label => 'x')$$) AS j;
GRANT SELECT ON resp TO authenticated;
SELECT is((SELECT j ->> 'result' FROM resp), 'ok', 'RN-13: com linhas, result = ok');
SELECT is((SELECT j #>> '{weeks,count}' FROM resp), '1', 'RN-03: a semana atual inteira, 1 semana');
SELECT is((SELECT (j #>> '{weeks,start}')::date FROM resp), public.week_start(public.sp_today()), 'RN-03: começa no domingo da semana atual');
SELECT is((SELECT (j #>> '{weeks,end}')::date FROM resp), public.week_start(public.sp_today()) + 6, 'RN-03: termina no sábado');
SELECT is((SELECT j ->> 'generated_by' FROM resp), 'Rita Teste', 'RN-09: gerada por quem exportou');
SELECT matches((SELECT j ->> 'generated_at' FROM resp), '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$', 'RN-09: gerada em, em Brasília (AAAA-MM-DDTHH:MM)');
SELECT is((SELECT j -> 'filters' FROM resp), '["Reunião: Célula realizada"]'::jsonb, 'RN-09: os filtros por extenso (sem De e Até)');
SELECT is((SELECT (j ->> 'row_count')::int FROM resp), (SELECT jsonb_array_length(j -> 'rows') FROM resp), 'RN-13: row_count = linhas devolvidas');
SELECT is((SELECT jsonb_array_length(j -> 'rows') FROM resp), 1, 'RN-07: só a célula realizada da semana real (R6)');
SELECT is((SELECT jsonb_array_length(j -> 'rows' -> 0) FROM resp), 17, 'DT-07: cada linha é uma tupla de 17 campos');
SELECT is((SELECT count(*)::int FROM public.events WHERE action = 'export'), 1, 'RN-11: um evento por exportação com linhas');
SELECT is((SELECT metadata ->> 'rows' FROM public.events WHERE action = 'export'), (SELECT j ->> 'row_count' FROM resp),
  'RN-11: o evento guarda o número de linhas da resposta (mesma transação)');
SELECT is((SELECT metadata -> 'filters' FROM public.events WHERE action = 'export'), '["Reunião: Célula realizada"]'::jsonb, 'RN-11: e os filtros');
SELECT is((SELECT metadata #>> '{weeks,count}' FROM public.events WHERE action = 'export'), '1', 'RN-11: e as semanas');
SELECT ok((SELECT entity_id IS NULL AND success AND actor_label = 'Rita Teste' AND entity = 'cell_report' FROM public.events WHERE action = 'export'),
  'RN-11: sem registro (entity_id nulo), com o autor e sucesso');
SELECT ok(NOT (SELECT to_jsonb(e)::text LIKE '%Semana real%' OR to_jsonb(e)::text LIKE '%Boa noite%' FROM public.events e WHERE action = 'export'),
  'RN-11: o evento não guarda o conteúdo da planilha (temas e observações)');
SELECT is((SELECT pg_temp.run_as(4,
  $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.sp_today(),
                                      _leader_ids => ARRAY['00000000-0000-0000-0000-000000000000']::uuid[])$$)) ->> 'result', 'empty',
  'RN-13: sem linhas, result = empty');
SELECT is((SELECT count(*)::int FROM public.events WHERE action = 'export'), 1, 'RN-11, RN-13: sem linhas, sem arquivo e sem evento novo');
SELECT is((SELECT pg_temp.run_as(7, $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.sp_today())$$)) ->> 'result', 'ok',
  'RN-01, RN-04: Lia (relatórios da igreja + exportar) exporta');
SELECT is((SELECT count(*)::int FROM public.events WHERE action = 'export'), 2, 'RN-11: a segunda exportação gravou o segundo evento');
-- E2.16: o texto da busca no evento é o digitado só quando dá os padrões aplicados; senão, sai dos padrões.
SELECT is((SELECT pg_temp.run_as(4,
  $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.week_start(public.sp_today()) + 6,
                                      _search => ARRAY['%semana%'], _search_label => 'Outra coisa')$$)) -> 'filters',
  '["Busca: “semana”"]'::jsonb, 'RN-11 (E2.16): o texto que não dá os padrões aplicados é trocado pelos padrões');
SELECT ok((SELECT count(*) = 1 FROM public.events WHERE action = 'export' AND metadata -> 'filters' = '["Busca: “semana”"]'::jsonb)
          AND NOT EXISTS (SELECT 1 FROM public.events WHERE action = 'export' AND metadata::text LIKE '%Outra coisa%'),
  'RN-11 (E2.16): e o evento registra a busca que valeu, nunca o texto mandado');
SELECT is((SELECT pg_temp.run_as(4,
  $$SELECT public.cell_reports_export(_date_from => public.week_start(public.sp_today()), _date_to => public.week_start(public.sp_today()) + 6,
                                      _search => ARRAY['%semana%'], _search_label => ' Semana ')$$)) -> 'filters',
  '["Busca: “Semana”"]'::jsonb, 'RN-11 (E2.16): o texto digitado que dá os padrões aplicados vale, aparado');

-- ===========================================================================
-- 5. O número da célula e o trigger (RN-14, RN-15; DT-11)
-- ===========================================================================
SELECT ok((SELECT bool_and(code IS NOT NULL AND issued_code >= 10001) FROM public.cells WHERE id IN (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3))),
  'RN-14: toda célula nova tem número a partir de 10001');
SELECT is((SELECT count(DISTINCT code)::int FROM public.cells WHERE id IN (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3))), 3,
  'RN-14: os números são diferentes');
SELECT ok((SELECT code = issued_code AND legacy_id IS NULL FROM public.cells WHERE id = pg_temp.c(1)),
  'RN-14: na célula do novo o número é o issued_code');
SELECT ok((SELECT c1.code < c2.code AND c2.code < c3.code FROM public.cells c1, public.cells c2, public.cells c3
            WHERE c1.id = pg_temp.c(1) AND c2.id = pg_temp.c(2) AND c3.id = pg_temp.c(3)),
  'RN-14: os números crescem na ordem do cadastro');
-- O valor enviado no INSERT é descartado; o UPDATE mantém.
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, issued_code)
VALUES (pg_temp.c(4), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta', '20:00', 99999);
SELECT isnt((SELECT issued_code FROM public.cells WHERE id = pg_temp.c(4)), 99999, 'DT-11: o INSERT descarta o issued_code enviado');
SELECT ok((SELECT c4.issued_code > c3.issued_code FROM public.cells c4, public.cells c3 WHERE c4.id = pg_temp.c(4) AND c3.id = pg_temp.c(3)), 'DT-11: e usa a sequência');
CREATE TEMP TABLE c4 AS SELECT code FROM public.cells WHERE id = pg_temp.c(4);
UPDATE public.cells SET issued_code = 12345 WHERE id = pg_temp.c(4);
SELECT is((SELECT code FROM public.cells WHERE id = pg_temp.c(4)), (SELECT code FROM c4), 'DT-11: o UPDATE do número volta ao valor antigo, sem erro');
UPDATE public.cells SET meeting_day = 'Quinta' WHERE id = pg_temp.c(4);
SELECT is((SELECT code FROM public.cells WHERE id = pg_temp.c(4)), (SELECT code FROM c4), 'RN-14: o número nunca muda');
-- O erro de gravação não devolve o número (a sequência não volta).
DO $$ BEGIN
  BEGIN
    INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time)
    VALUES (pg_temp.c(5), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta', '25:99');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time)
VALUES (pg_temp.c(6), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta', '21:00');
SELECT ok((SELECT code FROM public.cells WHERE id = pg_temp.c(6)) >= (SELECT code FROM c4) + 1,
  'RN-14: um cadastro desfeito não devolve o número (nunca reaproveitado)');
-- Excluída conserva o número, e o próximo não o reaproveita.
UPDATE public.cells SET deleted_at = now(), deleted_by = pg_temp.m(4) WHERE id = pg_temp.c(6);
SELECT ok((SELECT code IS NOT NULL FROM public.cells WHERE id = pg_temp.c(6)), 'RN-14: a célula excluída conserva o número');
-- Do legado (replica): o número é o Id do legado.
SET LOCAL session_replication_role = replica;
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, legacy_id)
VALUES (pg_temp.c(7), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta', '21:00', 57);
SET LOCAL session_replication_role = origin;
SELECT ok((SELECT code = 57 AND issued_code IS NULL FROM public.cells WHERE id = pg_temp.c(7)), 'RN-14, RN-15: a célula do legado usa o Id do legado como número');
SET LOCAL session_replication_role = replica;
SELECT throws_ok($$ INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, legacy_id)
                   VALUES ('d2130000-0000-0000-0000-000000000009', 'c2130000-0000-0000-0000-000000000003', 'c2130000-0000-0000-0000-000000000005',
                           'c2130000-0000-0000-0000-000000000005', 'Evangelística', 'Sexta', '21:00', 57) $$, '23505', NULL,
  'RN-15: o número é único (inclusive excluídas): outro Id igual não entra');
SET LOCAL session_replication_role = origin;
SELECT is((SELECT count(*)::int FROM private.cell_code_problems()), 0, 'DT-11: cell_code_problems() vazia na massa');
SET LOCAL session_replication_role = replica;
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, legacy_id)
VALUES (pg_temp.c(8), pg_temp.m(3), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta', '21:00', 10050);
SET LOCAL session_replication_role = origin;
SELECT is((SELECT problem FROM private.cell_code_problems() WHERE cell_id = pg_temp.c(8)), 'legacy_in_issued_range',
  'DT-11: Id do legado na faixa do novo vira problema para a reconciliação');
SELECT ok(NOT has_sequence_privilege('authenticated', 'private.cell_code_seq', 'USAGE') AND NOT has_function_privilege('authenticated', 'public.keep_cell_code()', 'EXECUTE'),
  'DT-11: a sequência e o trigger não têm privilégio pela API');
-- O número não sai pelas views (Q-6): só a planilha o mostra.
SELECT ok(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('cells_view', 'cell_reports_view') AND column_name IN ('code', 'issued_code')),
  'Q-6: as views não expõem o número');

SELECT * FROM finish();
ROLLBACK;
