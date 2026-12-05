-- E2.14 (paga no E2.16): os números do Dashboard (dashboard_summary) e o ranking dos casais G12
-- (dashboard_g12_ranking), por persona, com "hoje" fixo: terça, 24/11/2026, às 21:00 de Brasília
-- (_at = '2026-11-25 00:00:00+00'; a semana vai de 22/11 a 28/11).
-- Spec: docs/specs/e2-14-dashboard.md (RN-01 a RN-12, RN-18; DA-1, DA-2; "Verificações obrigatórias").
-- Massa (dados fictícios):
--   Samuel (pastor, Líder) e Magda (pastora); Pedro (Líder) e Paula, G12 de Samuel e Magda; Tiago e
--   Tânia, G12; André (Líder, de Pedro); Carla (Membro, de Paula); Rita (Administrador, de Tânia);
--   Hugo (de Tiago, função sem "Ver Dashboard"); Ivo (de André, inativo); Júlia (sem liderança, sem
--   data de cadastro); Lucas (de André, cadastrado nesta semana, batizado); Sara (de Paula, excluída);
--   Vera (de Pedro, função "Painel E214": só "Ver Dashboard").
--   C1 André (Evangelística, quarta 20:00: ainda não ocorreu); C2 Pedro (Discipulado, segunda 19:00,
--   R2 realizado com 3 visitantes); C3 Samuel (Macrocélula, domingo 18:00, R3 "Não houve célula" do
--   legado com 4 visitantes); C4 Paula (Evangelística, terça 19:00, sem relatório: pendente; R8
--   excluído); C5 Tiago (Evangelística, sexta 20:00, cadastrada nesta semana); C6 Tânia (Discipulado,
--   inativa); C7 André (Evangelística, excluída, com R7 realizado no domingo com 2 visitantes); R9 de C1
--   na semana passada.
-- Rodar com: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(50);

CREATE FUNCTION pg_temp.u(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('a2140000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c2140000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.c(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('d2140000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.r(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('e2140000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.mob(_n int) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT '5192140' || lpad(_n::text, 4, '0') $$;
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
  ('f2140000-0000-0000-0000-000000000001', 'Sem painel E214'),
  ('f2140000-0000-0000-0000-000000000002', 'Painel E214');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  ('f2140000-0000-0000-0000-000000000001', 'view_own_ministry'),
  ('f2140000-0000-0000-0000-000000000002', 'view_dashboard');

INSERT INTO auth.users (id, email)
SELECT pg_temp.u(n), 'e214-' || n || '@teste.invalid' FROM generate_series(1, 16) n;

INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, auth_user_id, role_id, is_active, is_baptized, mobile_whatsapp) VALUES
  (pg_temp.m(1),  'Samuel Teste', 'M', true,  NULL,          false, pg_temp.u(1),  pg_temp.role('Líder'),         true, true,  pg_temp.mob(1)),
  (pg_temp.m(2),  'Magda Teste',  'F', true,  NULL,          false, NULL,          NULL,                          true, true,  pg_temp.mob(2)),
  (pg_temp.m(3),  'Pedro Teste',  'M', false, pg_temp.m(1),  true,  pg_temp.u(3),  pg_temp.role('Líder'),         true, true,  pg_temp.mob(3)),
  (pg_temp.m(4),  'Paula Teste',  'F', false, pg_temp.m(2),  true,  NULL,          NULL,                          true, true,  pg_temp.mob(4)),
  (pg_temp.m(5),  'Tiago Teste',  'M', false, pg_temp.m(1),  true,  NULL,          NULL,                          true, false, pg_temp.mob(5)),
  (pg_temp.m(6),  'Tânia Teste',  'F', false, pg_temp.m(2),  true,  NULL,          NULL,                          true, false, pg_temp.mob(6)),
  (pg_temp.m(7),  'André Teste',  'M', false, pg_temp.m(3),  true,  pg_temp.u(7),  pg_temp.role('Líder'),         true, false, pg_temp.mob(7)),
  (pg_temp.m(8),  'Carla Teste',  'F', false, pg_temp.m(4),  true,  pg_temp.u(8),  pg_temp.role('Membro'),        true, false, pg_temp.mob(8)),
  (pg_temp.m(9),  'Rita Teste',   'F', false, pg_temp.m(6),  true,  pg_temp.u(9),  pg_temp.role('Administrador'), true, false, pg_temp.mob(9)),
  (pg_temp.m(10), 'Hugo Teste',   'M', false, pg_temp.m(5),  true,  pg_temp.u(10), 'f2140000-0000-0000-0000-000000000001', true, false, pg_temp.mob(10)),
  (pg_temp.m(11), 'Ivo Teste',    'M', false, pg_temp.m(7),  true,  NULL,          NULL,                          true, false, pg_temp.mob(11)),
  (pg_temp.m(12), 'Júlia Teste',  'F', false, NULL,          false, NULL,          NULL,                          true, false, pg_temp.mob(12)),
  (pg_temp.m(13), 'Lucas Teste',  'M', false, pg_temp.m(7),  true,  NULL,          NULL,                          true, true,  pg_temp.mob(13)),
  (pg_temp.m(14), 'Sara Teste',   'F', false, pg_temp.m(4),  true,  NULL,          NULL,                          true, false, pg_temp.mob(14)),
  (pg_temp.m(15), 'Vera Teste',   'F', false, pg_temp.m(3),  true,  pg_temp.u(15), 'f2140000-0000-0000-0000-000000000002', true, false, pg_temp.mob(15));
UPDATE public.members SET spouse_id = pg_temp.m(2) WHERE id = pg_temp.m(1);
UPDATE public.members SET spouse_id = pg_temp.m(4) WHERE id = pg_temp.m(3);
UPDATE public.members SET spouse_id = pg_temp.m(6) WHERE id = pg_temp.m(5);

INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time) VALUES
  (pg_temp.c(1), pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', 'Quarta',  '20:00'),
  (pg_temp.c(2), pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Discipulado',   'Segunda', '19:00'),
  (pg_temp.c(3), pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula',   'Domingo', '18:00'),
  (pg_temp.c(4), pg_temp.m(4), pg_temp.m(4), pg_temp.m(4), 'Evangelística', 'Terça',   '19:00'),
  (pg_temp.c(5), pg_temp.m(5), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta',   '20:00'),
  (pg_temp.c(6), pg_temp.m(6), pg_temp.m(6), pg_temp.m(6), 'Discipulado',   'Domingo', '10:00'),
  (pg_temp.c(7), pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', 'Sábado',  '15:00');

-- Relatórios em replica (como a carga), com o retrato.
SET LOCAL session_replication_role = replica;
INSERT INTO public.cell_reports (id, cell_id, date, time, was_held, theme, reason_not_held, visitors, offering,
                                 snapshot_leader_id, snapshot_timothy_id, snapshot_host_id, snapshot_cell_type, deleted_at) VALUES
  (pg_temp.r(2), pg_temp.c(2), '2026-11-23', '19:00', true,  'Fé',   NULL,     '{"Ana","Bia","Caio"}', 10,
   pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Discipulado', NULL),
  (pg_temp.r(3), pg_temp.c(3), '2026-11-22', '18:00', false, NULL,   'Chuva',  '{"D","E","F","G"}', NULL,
   pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula', NULL),
  (pg_temp.r(7), pg_temp.c(7), '2026-11-22', '15:00', true,  'Paz',  NULL,     '{"H","I"}', 5,
   pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', NULL),
  (pg_temp.r(8), pg_temp.c(4), '2026-11-24', '19:00', true,  'Exc.', NULL,     '{"J"}', 5,
   pg_temp.m(4), pg_temp.m(4), pg_temp.m(4), 'Evangelística', now()),
  (pg_temp.r(9), pg_temp.c(1), '2026-11-18', '20:00', true,  'Ant.', NULL,     '{"K"}', 5,
   pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', NULL);
INSERT INTO public.cell_report_participants (report_id, member_id) VALUES
  (pg_temp.r(2), pg_temp.m(3)), (pg_temp.r(2), pg_temp.m(8)), (pg_temp.r(7), pg_temp.m(7)), (pg_temp.r(9), pg_temp.m(11));
-- Datas de cadastro: tudo antigo, menos Lucas e C5 (nesta semana) e Júlia (sem data, do legado).
UPDATE public.members SET created_at = '2025-01-10 12:00-03' WHERE id::text LIKE 'c2140000%';
UPDATE public.members SET created_at = pg_temp.br('2026-11-23 10:00') WHERE id = pg_temp.m(13);
UPDATE public.members SET created_at = NULL, created_by_kind = 'unknown', created_by = NULL WHERE id = pg_temp.m(12);
UPDATE public.cells SET created_at = '2025-01-10 12:00-03' WHERE id::text LIKE 'd2140000%';
UPDATE public.cells SET created_at = pg_temp.br('2026-11-23 10:00') WHERE id = pg_temp.c(5);
SET LOCAL session_replication_role = origin;

-- Inativos e excluídos por último (o líder inativo e o excluído não aceitam vínculos novos).
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(11);
UPDATE public.members SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.m(14);
UPDATE public.cells SET is_active = false WHERE id = pg_temp.c(6);
UPDATE public.cells SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.c(7);
SELECT private.rebuild_member_hierarchy();
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id IN (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3), pg_temp.c(4));
UPDATE private.cell_active_periods SET periods = tstzmultirange(tstzrange(pg_temp.br('2026-11-23 10:00'), NULL)) WHERE cell_id = pg_temp.c(5);

-- Pela API: papel authenticated com o JWT da persona; devolve o resultado em jsonb ou {"error": SQLSTATE}.
CREATE FUNCTION pg_temp.run_as(_n int, _sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _v jsonb; _state text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(_n), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE _sql INTO _v;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE;
    _v := jsonb_build_object('error', _state);
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN _v;
END $$;
-- O resumo da persona num instante, em jsonb.
CREATE FUNCTION pg_temp.summary(_n int, _at text DEFAULT '2026-11-25 00:00:00+00') RETURNS jsonb LANGUAGE sql AS
$$ SELECT pg_temp.run_as(_n, format('SELECT to_jsonb(s) FROM public.dashboard_summary(%L::timestamptz) s', _at)) $$;
-- Os números de "hoje" na ordem: semana, enviados, realizados, não realizados, visitantes, pendentes,
-- membros (total, ativos, inativos, batizados, não batizados, sem liderança, novos), células novas e por tipo.
CREATE FUNCTION pg_temp.numbers(_s jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT concat_ws(' ', _s ->> 'week_start', _s ->> 'reports_sent', _s ->> 'reports_held', _s ->> 'cells_not_held',
                   _s ->> 'visitors', _s ->> 'cells_pending', _s ->> 'members_total', _s ->> 'members_active',
                   _s ->> 'members_inactive', _s ->> 'members_baptized', _s ->> 'members_not_baptized',
                   _s ->> 'members_without_leader', _s ->> 'members_new', _s ->> 'cells_new',
                   _s ->> 'cells_evangelistic', _s ->> 'cells_discipleship', _s ->> 'cells_macrocell')
$$;
CREATE FUNCTION pg_temp.ranking(_n int) RETURNS jsonb LANGUAGE sql AS
$$ SELECT pg_temp.run_as(_n, 'SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.name), ''[]'') FROM public.dashboard_g12_ranking() r') $$;

-- ===========================================================================
-- 1. Estrutura
-- ===========================================================================
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.dashboard_summary(timestamptz)'::regprocedure), 'dashboard_summary é invoker');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.dashboard_g12_ranking()'::regprocedure), 'dashboard_g12_ranking é invoker');
SELECT ok((SELECT proconfig::text LIKE '%search_path=%' FROM pg_proc WHERE oid = 'public.dashboard_summary(timestamptz)'::regprocedure)
      AND (SELECT proconfig::text LIKE '%search_path=%' FROM pg_proc WHERE oid = 'public.dashboard_g12_ranking()'::regprocedure),
  'as duas têm search_path fixo');
SELECT ok(has_function_privilege('authenticated', 'public.dashboard_summary(timestamptz)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.dashboard_summary(timestamptz)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.dashboard_g12_ranking()', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.dashboard_g12_ranking()', 'EXECUTE'),
  'EXECUTE para authenticated e service_role');
SELECT ok(NOT has_function_privilege('anon', 'public.dashboard_summary(timestamptz)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.dashboard_g12_ranking()', 'EXECUTE'), 'sem EXECUTE para anon');
SELECT is((SELECT array_agg(a.attname ORDER BY a.ord)::text FROM pg_proc p,
                  unnest(p.proargnames, p.proargmodes) WITH ORDINALITY AS a(attname, mode, ord)
            WHERE p.oid = 'public.dashboard_summary(timestamptz)'::regprocedure AND a.mode = 't'),
  '{week_start,week_end,reports_sent,cells_pending,visitors,cells_not_held,members_total,members_active,members_inactive,members_baptized,members_not_baptized,members_without_leader,members_without_cell_link,reports_held,members_new,cells_new,cells_evangelistic,cells_discipleship,cells_macrocell}',
  'o resumo devolve as 19 colunas na ordem do contrato');
SELECT is((SELECT array_agg(a.attname ORDER BY a.ord)::text FROM pg_proc p,
                  unnest(p.proargnames, p.proargmodes) WITH ORDINALITY AS a(attname, mode, ord)
            WHERE p.oid = 'public.dashboard_g12_ranking()'::regprocedure AND a.mode = 't'),
  '{couple_key,name,spouse_name,male_cells,female_cells,total_cells,g12_ids}', 'o ranking devolve as 7 colunas');

-- ===========================================================================
-- 2. RN-01: quem não tem "Ver Dashboard" recebe 42501 nas duas
-- ===========================================================================
SELECT is(pg_temp.summary(10) ->> 'error', '42501', 'RN-01: Hugo (sem "Ver Dashboard") não lê o resumo');
SELECT is(pg_temp.ranking(10) ->> 'error', '42501', 'RN-01: nem o ranking');
SELECT is(pg_temp.summary(16) ->> 'error', '42501', 'RN-01: a conta sem cadastro não lê o resumo');
SELECT is(pg_temp.ranking(16) ->> 'error', '42501', 'RN-01: nem o ranking');

-- ===========================================================================
-- 3. RN-03 a RN-12: os números de hoje por persona
-- ===========================================================================
-- Rita (a igreja toda): enviados R2, R3 e R7 (o da célula excluída conta; R8 excluído e R9 da semana
-- passada não); realizados R2 e R7; não realizado R3; visitantes 3 + 2 (os 4 do "Não houve célula" do
-- legado não somam); pendente C4; 14 membros (Sara excluída fora), Ivo inativo, 5 batizados, Júlia sem
-- liderança, Lucas novo (Júlia, sem data, nunca é nova); C5 nova; ativas por tipo: C1, C4 e C5; C2; C3.
SELECT is(pg_temp.numbers(pg_temp.summary(9)), '2026-11-22 3 2 1 5 1 14 13 1 5 9 1 1 1 3 1 1',
  'RN-03 a RN-12: os números de Rita (igreja toda)');
SELECT is(pg_temp.summary(9) ->> 'week_end', '2026-11-28', 'RN-02: a semana vai de domingo a sábado');
-- Samuel (pastor, Líder): vê a igreja a partir do topo (si, a cônjuge e as descendências), menos Júlia.
SELECT is(pg_temp.numbers(pg_temp.summary(1)), '2026-11-22 3 2 1 5 1 13 12 1 5 8 0 1 1 3 1 1',
  'RN-03 a RN-12: os números de Samuel (sem Júlia, que está fora da árvore dele)');
-- Pedro (Líder, G12): ele, Paula, André, Carla, Ivo, Lucas e Vera; C1, C2 e C4; R2 e R7 (o retrato).
SELECT is(pg_temp.numbers(pg_temp.summary(3)), '2026-11-22 2 2 0 5 1 7 6 1 3 4 0 1 0 2 1 0',
  'RN-03 a RN-12: os números de Pedro (ministério do casal G12)');
-- André (Líder, nível 2): o escopo do G12 dele (Pedro e Paula) e as descendências: o mesmo de Pedro.
SELECT is(pg_temp.numbers(pg_temp.summary(7)), pg_temp.numbers(pg_temp.summary(3)), 'RN-03 a RN-12: André vê o mesmo ministério de Pedro');
-- Carla (Membro, de Paula): o mesmo ministério do G12 (Pedro e Paula).
SELECT is(pg_temp.numbers(pg_temp.summary(8)), pg_temp.numbers(pg_temp.summary(3)), 'RN-03 a RN-12: Carla (Membro) vê o ministério do G12');
-- Vera ("Painel": só "Ver Dashboard"): só ela, sem célula e sem relatório.
SELECT is(pg_temp.numbers(pg_temp.summary(15)), '2026-11-22 0 0 0 0 0 1 1 0 0 1 0 0 0 0 0 0',
  'RN-01, RN-03: a função só com "Ver Dashboard" vê só o próprio cadastro');

-- ===========================================================================
-- 4. RN-02: a virada da semana, em qualquer fuso da sessão
-- ===========================================================================
SELECT is(pg_temp.summary(9, '2026-11-29 02:59:59+00') ->> 'week_start', '2026-11-22', 'RN-02: sábado 23:59:59 ainda é a semana de 22/11');
SELECT is(pg_temp.summary(9, '2026-11-29 02:59:59+00') ->> 'reports_sent', '3', 'RN-02: com os relatórios da semana');
SELECT is(pg_temp.summary(9, '2026-11-29 03:00:00+00') ->> 'week_start', '2026-11-29', 'RN-02: domingo 00:00 começa a semana nova');
SELECT is(pg_temp.summary(9, '2026-11-29 03:00:00+00') ->> 'reports_sent', '0', 'RN-02: sem os relatórios da semana anterior');
SELECT is(pg_temp.summary(9, '2026-11-29 03:00:00+00') ->> 'members_new', '0', 'RN-07: o membro novo da semana anterior não conta');
SET LOCAL timezone = 'UTC';
CREATE TEMP TABLE tz_utc AS SELECT pg_temp.numbers(pg_temp.summary(9)) AS n, pg_temp.numbers(pg_temp.summary(9, '2026-11-29 03:00:00+00')) AS next;
SET LOCAL timezone = 'Asia/Tokyo';
CREATE TEMP TABLE tz_tokyo AS SELECT pg_temp.numbers(pg_temp.summary(9)) AS n, pg_temp.numbers(pg_temp.summary(9, '2026-11-29 03:00:00+00')) AS next;
SET LOCAL timezone = 'America/Sao_Paulo';
SELECT is((SELECT n FROM tz_utc), pg_temp.numbers(pg_temp.summary(9)), 'RN-02: a sessão em UTC dá os mesmos números');
SELECT is((SELECT n FROM tz_tokyo), pg_temp.numbers(pg_temp.summary(9)), 'RN-02: a sessão em Asia/Tokyo também');
SELECT is((SELECT next FROM tz_tokyo), (SELECT next FROM tz_utc), 'RN-02: e a virada é a mesma nos dois fusos');

-- ===========================================================================
-- 5. Critérios das regras (mudanças dentro da transação)
-- ===========================================================================
-- RN-04: excluir R2 tira o relatório, o realizado e os visitantes, e C2 (segunda, 19:00) fica pendente
-- (RN-06, situação do E2.09); restaurar devolve.
UPDATE public.cell_reports SET deleted_at = now() WHERE id = pg_temp.r(2);
SELECT is(pg_temp.numbers(pg_temp.summary(9)), '2026-11-22 2 1 1 2 2 14 13 1 5 9 1 1 1 3 1 1', 'RN-04, RN-05, RN-06: relatório excluído não conta e a célula fica pendente');
UPDATE public.cell_reports SET deleted_at = NULL WHERE id = pg_temp.r(2);
SELECT is(pg_temp.summary(9) ->> 'reports_sent', '3', 'RN-04: restaurado, volta a contar');
-- RN-05: o "Não houve célula" do legado com visitantes não soma visitantes.
SELECT is((SELECT sum(cardinality(visitors))::int FROM public.cell_reports WHERE id = pg_temp.r(3)), 4, 'RN-05: R3 (não houve) tem 4 visitantes gravados');
SELECT is(pg_temp.summary(9) ->> 'visitors', '5', 'RN-05: e eles não somam');
-- RN-06: a célula inativada sai do tipo e do pendente; reativada, volta.
UPDATE public.cells SET is_active = false WHERE id = pg_temp.c(4);
SELECT is(pg_temp.summary(9) ->> 'cells_pending', '0', 'RN-06: célula inativa não fica pendente');
SELECT is(pg_temp.summary(9) ->> 'cells_evangelistic', '2', 'RN-12: nem conta no tipo');
UPDATE public.cells SET is_active = true WHERE id = pg_temp.c(4);
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id = pg_temp.c(4);
SELECT is(pg_temp.summary(9) ->> 'cells_pending', '1', 'RN-06: reativada (e contando), volta a pendente');
-- RN-07: Sara restaurada volta a contar no total; Júlia (sem data) nunca é nova.
UPDATE public.members SET deleted_at = NULL, deleted_by = NULL WHERE id = pg_temp.m(14);
SELECT is(pg_temp.summary(9) ->> 'members_total', '15', 'RN-07: Sara restaurada conta no total');
SELECT is(pg_temp.summary(9) ->> 'members_new', '1', 'RN-07: Sara (cadastro antigo) não é nova');
UPDATE public.members SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.m(14);
SELECT is((SELECT count(*)::int FROM public.members WHERE id = pg_temp.m(12) AND created_at IS NULL), 1, 'RN-07: Júlia não tem data de cadastro');
-- RN-08: a célula excluída não é nova nem conta no tipo; a sem data nunca é nova.
UPDATE public.cells SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.c(5);
SELECT is(pg_temp.summary(9) ->> 'cells_new', '0', 'RN-08: a célula nova excluída não conta');
UPDATE public.cells SET deleted_at = NULL, deleted_by = NULL WHERE id = pg_temp.c(5);
SET LOCAL session_replication_role = replica;
UPDATE public.cells SET created_at = NULL, created_by_kind = 'unknown', created_by = NULL WHERE id = pg_temp.c(5);
SET LOCAL session_replication_role = origin;
SELECT is(pg_temp.summary(9) ->> 'cells_new', '0', 'RN-08: a célula sem data de cadastro nunca é nova');
SET LOCAL session_replication_role = replica;
UPDATE public.cells SET created_at = pg_temp.br('2026-11-23 10:00'), created_by_kind = 'system' WHERE id = pg_temp.c(5);
SET LOCAL session_replication_role = origin;
SELECT is(pg_temp.summary(9) ->> 'cells_new', '1', 'RN-08: com a data de volta, é nova');

-- ===========================================================================
-- 6. RN-11, RN-18: o ranking dos casais G12
-- ===========================================================================
-- Samuel: "Pedro & Paula" (C1 e C2 de homens, C4 de mulher; C7 excluída fora) e "Tiago & Tânia" (C5;
-- C6 inativa fora). C3 é do pastor e não entra.
SELECT is((SELECT jsonb_agg(jsonb_build_array(r ->> 'name', r ->> 'spouse_name', (r ->> 'male_cells')::int, (r ->> 'female_cells')::int, (r ->> 'total_cells')::int)
                            ORDER BY r ->> 'name')
             FROM jsonb_array_elements(pg_temp.ranking(1)) r),
  '[["Pedro Teste", "Paula Teste", 2, 1, 3], ["Tiago Teste", "Tânia Teste", 1, 0, 1]]'::jsonb,
  'RN-11: o ranking de Samuel, por casal e pelo sexo do líder');
SELECT is((SELECT sum((r ->> 'total_cells')::int)::int FROM jsonb_array_elements(pg_temp.ranking(1)) r), 4,
  'RN-11: a soma das linhas é o total de células ativas com G12 (sem a do pastor)');
SELECT is(pg_temp.ranking(9), pg_temp.ranking(1), 'RN-11: Rita (igreja toda) vê o mesmo ranking');
SELECT is((SELECT r -> 'g12_ids' FROM jsonb_array_elements(pg_temp.ranking(1)) r WHERE r ->> 'name' = 'Pedro Teste'),
  jsonb_build_array(pg_temp.m(3), pg_temp.m(4)), 'RN-18, DA-2: g12_ids com os dois do casal, o homem primeiro');
SELECT is((SELECT jsonb_agg(r ->> 'name') FROM jsonb_array_elements(pg_temp.ranking(3)) r), '["Pedro Teste"]'::jsonb,
  'RN-11: Pedro vê só o casal dele');
SELECT is(pg_temp.ranking(15), '[]'::jsonb, 'RN-11: a função "Painel" não tem linhas');
SELECT ok((SELECT bool_and(g.gx::uuid = ANY (ARRAY[pg_temp.m(3), pg_temp.m(4)]))
             FROM jsonb_array_elements(pg_temp.ranking(3)) r, jsonb_array_elements_text(r -> 'g12_ids') AS g(gx)),
  'RN-18: os g12_ids de Pedro são só pessoas que ele vê');
-- DA-1: o Total de cada linha é a soma de total_cells (E2.06) dos integrantes de nível 1.
SELECT is((SELECT jsonb_agg((r ->> 'total_cells')::int ORDER BY r ->> 'name') FROM jsonb_array_elements(pg_temp.ranking(9)) r),
          (SELECT jsonb_agg(t ORDER BY n) FROM (
             SELECT 'Pedro Teste' AS n, sum(h.total_cells)::int AS t FROM private.member_hierarchy h WHERE h.member_id IN (pg_temp.m(3), pg_temp.m(4))
             UNION ALL
             SELECT 'Tiago Teste', sum(h.total_cells)::int FROM private.member_hierarchy h WHERE h.member_id IN (pg_temp.m(5), pg_temp.m(6))) s),
  'DA-1: o Total de cada linha é a soma de total_cells dos dois do casal');
-- Sem a cônjuge, o ranking segue pelo G12 sozinho.
SELECT is((SELECT r ->> 'spouse_name' FROM jsonb_array_elements(pg_temp.ranking(1)) r WHERE r ->> 'name' = 'Tiago Teste'), 'Tânia Teste',
  'RN-11: o casal aparece com o nome da cônjuge');

-- ===========================================================================
-- 7. Sem vínculo celular (RN-10): pela regra do E2.07, igual à lista de Membros
-- ===========================================================================
SELECT is((pg_temp.summary(9) ->> 'members_without_cell_link')::int,
          (pg_temp.run_as(9, 'SELECT to_jsonb(public.members_list_count(_is_active => true, _cell_links => ''{none}''))'))::text::int,
  'RN-10: Sem Vínculo Celular é a lista de Membros com Situação ativa e Vínculo "Nenhum"');
SELECT ok((pg_temp.summary(9) ->> 'members_without_cell_link')::int > 0, 'RN-10: e a massa tem ao menos um');

SELECT * FROM finish();
ROLLBACK;
