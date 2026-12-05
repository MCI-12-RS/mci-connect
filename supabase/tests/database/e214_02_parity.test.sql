-- E2.14 (paga no E2.16): a igualdade da RN-13 entre cada número do Dashboard e o total da lista que ele
-- abre, por persona, no mesmo instante (now(), a transação). Spec: docs/specs/e2-14-dashboard.md ("Uma regra
-- por número", "Verificações obrigatórias"; RN-13, RN-18).
-- A massa é a do e214_01, com as datas relativas à semana atual (relatórios no domingo à 00:00, Lucas e
-- C5 cadastrados no domingo; C2, C3 e C4 reúnem-se no domingo à 00:00), para que cada número tenha pelo
-- menos um item. Só os pendentes dependem da hora: C4 fica pendente a partir de domingo à 01:00.
-- Personas: Rita (Administrador), Samuel (pastor, Líder), Pedro (G12, Líder), André (Líder), Carla
-- (Membro) e Vera (função "Painel": só "Ver Dashboard").
-- Rodar com: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(111);

CREATE FUNCTION pg_temp.u(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('a2140200-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c2140200-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.c(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('d2140200-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.r(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('e2140200-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.mob(_n int) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT '5192142' || lpad(_n::text, 4, '0') $$;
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
  ('f2140200-0000-0000-0000-000000000001', 'Sem painel E214P'),
  ('f2140200-0000-0000-0000-000000000002', 'Painel E214P');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  ('f2140200-0000-0000-0000-000000000001', 'view_own_ministry'),
  ('f2140200-0000-0000-0000-000000000002', 'view_dashboard');

INSERT INTO auth.users (id, email)
SELECT pg_temp.u(n), 'e214p-' || n || '@teste.invalid' FROM generate_series(1, 16) n;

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
  (pg_temp.m(10), 'Hugo Teste',   'M', false, pg_temp.m(5),  true,  pg_temp.u(10), 'f2140200-0000-0000-0000-000000000001', true, false, pg_temp.mob(10)),
  (pg_temp.m(11), 'Ivo Teste',    'M', false, pg_temp.m(7),  true,  NULL,          NULL,                          true, false, pg_temp.mob(11)),
  (pg_temp.m(12), 'Júlia Teste',  'F', false, NULL,          false, NULL,          NULL,                          true, false, pg_temp.mob(12)),
  (pg_temp.m(13), 'Lucas Teste',  'M', false, pg_temp.m(7),  true,  NULL,          NULL,                          true, true,  pg_temp.mob(13)),
  (pg_temp.m(14), 'Sara Teste',   'F', false, pg_temp.m(4),  true,  NULL,          NULL,                          true, false, pg_temp.mob(14)),
  (pg_temp.m(15), 'Vera Teste',   'F', false, pg_temp.m(3),  true,  pg_temp.u(15), 'f2140200-0000-0000-0000-000000000002', true, false, pg_temp.mob(15));
UPDATE public.members SET spouse_id = pg_temp.m(2) WHERE id = pg_temp.m(1);
UPDATE public.members SET spouse_id = pg_temp.m(4) WHERE id = pg_temp.m(3);
UPDATE public.members SET spouse_id = pg_temp.m(6) WHERE id = pg_temp.m(5);

INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time) VALUES
  (pg_temp.c(1), pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', 'Quarta',  '20:00'),
  (pg_temp.c(2), pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Discipulado',   'Domingo', '00:00'),
  (pg_temp.c(3), pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula',   'Domingo', '00:00'),
  (pg_temp.c(4), pg_temp.m(4), pg_temp.m(4), pg_temp.m(4), 'Evangelística', 'Domingo', '00:00'),
  (pg_temp.c(5), pg_temp.m(5), pg_temp.m(5), pg_temp.m(5), 'Evangelística', 'Sexta',   '20:00'),
  (pg_temp.c(6), pg_temp.m(6), pg_temp.m(6), pg_temp.m(6), 'Discipulado',   'Domingo', '10:00'),
  (pg_temp.c(7), pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', 'Domingo', '00:00');

-- Relatórios em replica (como a carga), com o retrato.
SET LOCAL session_replication_role = replica;
INSERT INTO public.cell_reports (id, cell_id, date, time, was_held, theme, reason_not_held, visitors, offering,
                                 snapshot_leader_id, snapshot_timothy_id, snapshot_host_id, snapshot_cell_type, deleted_at) VALUES
  (pg_temp.r(2), pg_temp.c(2), public.week_start(public.sp_today()), '00:00', true,  'Fé',   NULL,     '{"Ana","Bia","Caio"}', 10,
   pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Discipulado', NULL),
  (pg_temp.r(3), pg_temp.c(3), public.week_start(public.sp_today()), '00:00', false, NULL,   'Chuva',  '{"D","E","F","G"}', NULL,
   pg_temp.m(1), pg_temp.m(1), pg_temp.m(1), 'Macrocélula', NULL),
  (pg_temp.r(7), pg_temp.c(7), public.week_start(public.sp_today()), '00:00', true,  'Paz',  NULL,     '{"H","I"}', 5,
   pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', NULL),
  (pg_temp.r(8), pg_temp.c(4), public.week_start(public.sp_today()), '00:00', true,  'Exc.', NULL,     '{"J"}', 5,
   pg_temp.m(4), pg_temp.m(4), pg_temp.m(4), 'Evangelística', now()),
  (pg_temp.r(9), pg_temp.c(1), public.week_start(public.sp_today()) - 4, '20:00', true,  'Ant.', NULL,     '{"K"}', 5,
   pg_temp.m(7), pg_temp.m(7), pg_temp.m(7), 'Evangelística', NULL);
INSERT INTO public.cell_report_participants (report_id, member_id) VALUES
  (pg_temp.r(2), pg_temp.m(3)), (pg_temp.r(2), pg_temp.m(8)), (pg_temp.r(7), pg_temp.m(7)), (pg_temp.r(9), pg_temp.m(11));
-- Datas de cadastro: tudo antigo, menos Lucas e C5 (nesta semana) e Júlia (sem data, do legado).
UPDATE public.members SET created_at = '2025-01-10 12:00-03' WHERE id::text LIKE 'c2140200%';
UPDATE public.members SET created_at = public.sp_instant(public.week_start(public.sp_today()) + time '00:00') WHERE id = pg_temp.m(13);
UPDATE public.members SET created_at = NULL, created_by_kind = 'unknown', created_by = NULL WHERE id = pg_temp.m(12);
UPDATE public.cells SET created_at = '2025-01-10 12:00-03' WHERE id::text LIKE 'd2140200%';
UPDATE public.cells SET created_at = public.sp_instant(public.week_start(public.sp_today()) + time '00:00') WHERE id = pg_temp.c(5);
SET LOCAL session_replication_role = origin;

-- Inativos e excluídos por último (o líder inativo e o excluído não aceitam vínculos novos).
UPDATE public.members SET is_active = false WHERE id = pg_temp.m(11);
UPDATE public.members SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.m(14);
UPDATE public.cells SET is_active = false WHERE id = pg_temp.c(6);
UPDATE public.cells SET deleted_at = now(), deleted_by = pg_temp.m(9) WHERE id = pg_temp.c(7);
SELECT private.rebuild_member_hierarchy();
UPDATE private.cell_active_periods SET periods = '{(,)}' WHERE cell_id IN (pg_temp.c(1), pg_temp.c(2), pg_temp.c(3), pg_temp.c(4));
UPDATE private.cell_active_periods SET periods = tstzmultirange(tstzrange(public.sp_instant(public.week_start(public.sp_today()) + time '00:00'), NULL)) WHERE cell_id = pg_temp.c(5);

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
-- Cada número do resumo ao lado do total da lista com o filtro do link (a tabela "Uma regra por número").
CREATE FUNCTION pg_temp.pairs(_n int)
RETURNS TABLE (label text, card jsonb, list jsonb) LANGUAGE plpgsql AS $$
DECLARE
  _s jsonb := pg_temp.run_as(_n, 'SELECT to_jsonb(s) FROM public.dashboard_summary(now()) s');
  _w text := format('_date_from => %L::date, _date_to => %L::date', _s ->> 'week_start', _s ->> 'week_end');
  _c text := format('_created_from => %L::date, _created_to => %L::date', _s ->> 'week_start', _s ->> 'week_end');
BEGIN
  RETURN QUERY SELECT x.label, _s -> x.col, pg_temp.run_as(_n, x.q) FROM (VALUES
    ('Relatórios enviados', 'reports_sent', format('SELECT to_jsonb(public.cell_reports_list_count(%s))', _w)),
    ('Visitantes em células', 'visitors', format('SELECT to_jsonb(coalesce(sum(l.visitors_count), 0)) FROM public.cell_reports_list(%s, _held => true, _limit => 1000, _offset => 0) l', _w)),
    ('Células não realizadas', 'cells_not_held', format('SELECT to_jsonb(public.cell_reports_list_count(%s, _held => false))', _w)),
    ('Células realizadas (gráfico)', 'reports_held', format('SELECT to_jsonb(public.cell_reports_list_count(%s, _held => true))', _w)),
    ('Células com relatório pendente', 'cells_pending', 'SELECT to_jsonb(public.cells_list_count(_report_statuses => ''{pending}''))'),
    ('Novas células', 'cells_new', format('SELECT to_jsonb(public.cells_list_count(%s))', _c)),
    ('Novos membros', 'members_new', format('SELECT to_jsonb(public.members_list_count(%s))', _c)),
    ('Total de membros', 'members_total', 'SELECT to_jsonb(public.members_list_count())'),
    ('Membros ativos', 'members_active', 'SELECT to_jsonb(public.members_list_count(_is_active => true))'),
    ('Membros inativos', 'members_inactive', 'SELECT to_jsonb(public.members_list_count(_is_active => false))'),
    ('Batizados', 'members_baptized', 'SELECT to_jsonb(public.members_list_count(_is_baptized => true))'),
    ('Não batizados', 'members_not_baptized', 'SELECT to_jsonb(public.members_list_count(_is_baptized => false))'),
    ('Sem liderança', 'members_without_leader', 'SELECT to_jsonb(public.members_list_count(_is_active => true, _leadership => ''{no_leadership}''))'),
    ('Sem vínculo celular', 'members_without_cell_link', 'SELECT to_jsonb(public.members_list_count(_is_active => true, _cell_links => ''{none}''))'),
    ('Células evangelísticas', 'cells_evangelistic', 'SELECT to_jsonb(public.cells_list_count(_types => ARRAY[''Evangelística''], _is_active => true))'),
    ('Células de discipulado', 'cells_discipleship', 'SELECT to_jsonb(public.cells_list_count(_types => ARRAY[''Discipulado''], _is_active => true))'),
    ('Macrocélulas', 'cells_macrocell', 'SELECT to_jsonb(public.cells_list_count(_types => ARRAY[''Macrocélula''], _is_active => true))')
  ) AS x(label, col, q);
END $$;

-- O ranking: o Total de cada linha ao lado da lista de Células com G12 = g12_ids e Situação ativa.
CREATE FUNCTION pg_temp.ranking_pairs(_n int) RETURNS TABLE (card jsonb, list jsonb) LANGUAGE plpgsql AS $$
DECLARE
  _rows jsonb := pg_temp.run_as(_n, 'SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.couple_key), ''[]'') FROM public.dashboard_g12_ranking() r');
BEGIN
  RETURN QUERY SELECT coalesce(jsonb_agg(r -> 'total_cells' ORDER BY o), '[]'::jsonb),
                      coalesce(jsonb_agg(pg_temp.run_as(_n, format('SELECT to_jsonb(public.cells_list_count(_g12_ids => %L::uuid[], _is_active => true))',
                                                                   ARRAY(SELECT jsonb_array_elements_text(r -> 'g12_ids')))) ORDER BY o), '[]'::jsonb)
                 FROM jsonb_array_elements(_rows) WITH ORDINALITY AS t(r, o);
END $$;

CREATE TEMP TABLE personas (n int, name text) ON COMMIT DROP;
INSERT INTO personas VALUES (9, 'Rita'), (1, 'Samuel'), (3, 'Pedro'), (7, 'André'), (8, 'Carla'), (15, 'Vera (Painel)');

-- ===========================================================================
-- A massa tem pelo menos um item em cada número (para Rita), salvo o pendente na primeira hora de domingo.
-- ===========================================================================
SELECT ok(bool_and((p.card)::text::bigint > 0), 'a massa dá pelo menos um item em cada número (Rita)')
  FROM pg_temp.pairs(9) p WHERE p.label <> 'Células com relatório pendente';

SELECT ok(NOT EXISTS (SELECT 1 FROM personas s, LATERAL pg_temp.pairs(s.n) p
                      WHERE jsonb_typeof(p.card) <> 'number' OR jsonb_typeof(p.list) <> 'number'),
  'RN-13: nenhum número nem total recusado (todas as personas têm o Dashboard e as listas)');

-- ===========================================================================
-- RN-13: cada número é o total da lista que ele abre, por persona
-- ===========================================================================
SELECT is(p.card, p.list, format('RN-13: %s, %s: o número é o total da lista', s.name, p.label))
  FROM personas s, LATERAL pg_temp.pairs(s.n) p
 ORDER BY s.n, p.label;

-- ===========================================================================
-- RN-13, RN-18: cada linha do ranking é o total da lista de Células com o G12 do casal
-- ===========================================================================
SELECT is(r.card, r.list, format('RN-18: %s: o Total de cada linha do ranking é o total da lista de Células', s.name))
  FROM personas s, LATERAL pg_temp.ranking_pairs(s.n) r
 ORDER BY s.n;
SELECT ok(jsonb_array_length(r.card) > 0, 'RN-18: Samuel tem linhas no ranking') FROM pg_temp.ranking_pairs(1) r;

SELECT * FROM finish();
ROLLBACK;
