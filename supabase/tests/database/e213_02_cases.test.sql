-- GERADO por supabase/tests/fixtures/generate-report-export-cases.mjs a partir de report-export-cases.json.
-- Não edite à mão: rode o gerador (o Vitest report-export-cases-sync confere).
-- E2.13 (DT-04, DT-08; RN-03, RN-09): as semanas e as recusas de período, e os textos dos filtros;
-- E2.16: a busca do evento conferida com os padrões aplicados.
-- Rodar com: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(29);

CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c2130002-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.c(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('d2130001-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.detail(_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _d text;
BEGIN
  BEGIN
    EXECUTE _sql;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _d = PG_EXCEPTION_DETAIL;
  END;
  RETURN _d;
END $$;

-- Massa dos textos: Samuel (pastor), Pedro (G12), André (líder da célula), todos com função Administrador.
SET LOCAL session_replication_role = replica;
UPDATE public.members SET deleted_at = now() WHERE deleted_at IS NULL;
UPDATE public.cells SET deleted_at = now() WHERE deleted_at IS NULL;
SET LOCAL session_replication_role = origin;
INSERT INTO auth.users (id, email) VALUES ('a2130002-0000-0000-0000-000000000001', 'e213-cases@teste.invalid');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, auth_user_id, role_id, is_active, mobile_whatsapp) VALUES
  (pg_temp.m(1), 'Samuel Teste', 'M', true,  NULL,         false, 'a2130002-0000-0000-0000-000000000001', (SELECT id FROM public.roles WHERE name = 'Administrador'), true, '51921300001'),
  (pg_temp.m(2), 'Pedro Teste',  'M', false, pg_temp.m(1), true,  NULL, NULL, true, '51921300002'),
  (pg_temp.m(3), 'André Teste',  'M', false, pg_temp.m(2), true,  NULL, NULL, true, '51921300003');
INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time) VALUES
  (pg_temp.c(1), pg_temp.m(3), pg_temp.m(3), pg_temp.m(3), 'Evangelística', 'Quarta', '20:00');
SELECT private.rebuild_member_hierarchy();
SELECT set_config('request.jwt.claims', json_build_object('sub', 'a2130002-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);

-- ===========================================================================
-- Semanas (a tabela "weeks", relógio 2026-11-24T21:00:00-03:00)
-- ===========================================================================
SELECT is((SELECT first_week::text || '|' || (last_week + 6)::text || '|' || week_count FROM private.cell_report_export_weeks('2026-11-20'::date, '2026-11-24'::date, '2026-11-24T21:00:00-03:00'::timestamptz)), '2026-11-15|2026-11-28|2', 'semanas 2026-11-20 a 2026-11-24: 2026-11-15 a 2026-11-28 (2)');
SELECT is((SELECT first_week::text || '|' || (last_week + 6)::text || '|' || week_count FROM private.cell_report_export_weeks('2026-11-15'::date, '2026-11-21'::date, '2026-11-24T21:00:00-03:00'::timestamptz)), '2026-11-15|2026-11-21|1', 'semanas 2026-11-15 a 2026-11-21: 2026-11-15 a 2026-11-21 (1)');
SELECT is((SELECT first_week::text || '|' || (last_week + 6)::text || '|' || week_count FROM private.cell_report_export_weeks('2026-11-22'::date, '2026-12-12'::date, '2026-11-24T21:00:00-03:00'::timestamptz)), '2026-11-22|2026-11-28|1', 'semanas 2026-11-22 a 2026-12-12: 2026-11-22 a 2026-11-28 (1)');
SELECT is((SELECT first_week::text || '|' || (last_week + 6)::text || '|' || week_count FROM private.cell_report_export_weeks('2026-08-30'::date, '2026-11-28'::date, '2026-11-24T21:00:00-03:00'::timestamptz)), '2026-08-30|2026-11-28|13', 'semanas 2026-08-30 a 2026-11-28: 2026-08-30 a 2026-11-28 (13)');
SELECT throws_ok($$SELECT private.cell_report_export_weeks('2026-08-29'::date, '2026-11-28'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$, '22023', NULL, 'semanas 2026-08-29 a 2026-11-28: recusa export_period_too_long');
SELECT matches((SELECT pg_temp.detail($$SELECT private.cell_report_export_weeks('2026-08-29'::date, '2026-11-28'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$)), 'export_period_too_long', 'semanas 2026-08-29 a 2026-11-28: o código é export_period_too_long');
SELECT throws_ok($$SELECT private.cell_report_export_weeks('2026-11-29'::date, '2026-12-05'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$, '22023', NULL, 'semanas 2026-11-29 a 2026-12-05: recusa export_period_not_started');
SELECT matches((SELECT pg_temp.detail($$SELECT private.cell_report_export_weeks('2026-11-29'::date, '2026-12-05'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$)), 'export_period_not_started', 'semanas 2026-11-29 a 2026-12-05: o código é export_period_not_started');
SELECT throws_ok($$SELECT private.cell_report_export_weeks(NULL::date, '2026-11-24'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$, '22023', NULL, 'semanas null a 2026-11-24: recusa export_period_required');
SELECT matches((SELECT pg_temp.detail($$SELECT private.cell_report_export_weeks(NULL::date, '2026-11-24'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$)), 'export_period_required', 'semanas null a 2026-11-24: o código é export_period_required');
SELECT throws_ok($$SELECT private.cell_report_export_weeks('2026-11-20'::date, NULL::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$, '22023', NULL, 'semanas 2026-11-20 a null: recusa export_period_required');
SELECT matches((SELECT pg_temp.detail($$SELECT private.cell_report_export_weeks('2026-11-20'::date, NULL::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$)), 'export_period_required', 'semanas 2026-11-20 a null: o código é export_period_required');
SELECT throws_ok($$SELECT private.cell_report_export_weeks('2026-11-24'::date, '2026-11-20'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$, '22023', NULL, 'semanas 2026-11-24 a 2026-11-20: recusa export_period_required');
SELECT matches((SELECT pg_temp.detail($$SELECT private.cell_report_export_weeks('2026-11-24'::date, '2026-11-20'::date, '2026-11-24T21:00:00-03:00'::timestamptz)$$)), 'export_period_required', 'semanas 2026-11-24 a 2026-11-20: o código é export_period_required');

-- ===========================================================================
-- Textos dos filtros (a tabela "labels")
-- ===========================================================================
SELECT is(private.cell_report_export_labels(pg_temp.c(1), ARRAY[pg_temp.m(3)], ARRAY[pg_temp.m(2)], ARRAY['Evangelística'], true, ARRAY['%fe%'], 'Fé'), ARRAY['Célula de André Teste · Quarta · 20:00', 'Líder: André Teste', 'G12: Pedro Teste', 'Tipo: Evangelística', 'Reunião: Célula realizada', 'Busca: “Fé”'], 'DT-08: Célula, Líder, G12, Tipo, Reunião e Busca, na ordem da tabela (cell, leader, g12, type, held, search)');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, false, NULL, NULL), ARRAY['Reunião: Não houve célula'], 'DT-08: Reunião = não houve célula');
SELECT is(private.cell_report_export_labels('d2130002-0000-0000-0000-000000000000', ARRAY['c2130002-0000-0000-0000-000000000000']::uuid[], NULL, NULL, NULL, NULL, NULL), ARRAY['Célula indisponível', 'Líder: Pessoa indisponível'], 'DT-08: pessoa que não volta é "Pessoa indisponível"; célula que não volta é "Célula indisponível"');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ARRAY['%fe%', '%amizade%']::text[], '  Fé Amizade '), ARRAY['Busca: “Fé Amizade”'], 'DT-08: busca (E2.16): o texto digitado que dá os padrões aplicados');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ARRAY['%fe%']::text[], 'Outra busca'), ARRAY['Busca: “fe”'], 'DT-08: busca (E2.16): o texto digitado que não dá os padrões aplicados');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ARRAY['%fe%', '%amizade%']::text[], NULL), ARRAY['Busca: “fe amizade”'], 'DT-08: busca (E2.16): sem o texto digitado');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ARRAY['%50\%%', '%a\_b%']::text[], NULL), ARRAY['Busca: “50% a_b”'], 'DT-08: busca (E2.16): com os escapes dos padrões');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ARRAY['%xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx%']::text[], repeat('x', 150)), ARRAY['Busca: “xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx”'], 'DT-08: busca (E2.16): o texto digitado com mais de 100 caracteres');
SELECT is(private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, NULL, NULL), '{}'::text[], 'DT-08: sem filtros, nenhum texto');

-- ===========================================================================
-- O espelho de toSearchPatterns (a tabela "search_patterns", E2.16)
-- ===========================================================================
SELECT is(private.cell_report_export_search_patterns('Fé'), ARRAY['%fe%']::text[], 'E2.16: os padrões de "Fé" são os da tela');
SELECT is(private.cell_report_export_search_patterns('  Fé  (Ana) ana 123.456-78 50% a_b '), ARRAY['%fe%', '%ana%', '%12345678%', '%50\%%', '%a\_b%']::text[], 'E2.16: os padrões de "  Fé  (Ana) ana 123.456-78 50% a_b " são os da tela');
SELECT is(private.cell_report_export_search_patterns('João José MARIA ação Ünica Sexta'), ARRAY['%joao%', '%jose%', '%maria%', '%acao%', '%unica%']::text[], 'E2.16: os padrões de "João José MARIA ação Ünica Sexta" são os da tela');
SELECT is(private.cell_report_export_search_patterns('"Silva", (51)99999-0000 a,b *'), ARRAY['%silva%', '%51999990000%', '%a,b%']::text[], 'E2.16: os padrões de "\"Silva\", (51)99999-0000 a,b *" são os da tela');
SELECT is(private.cell_report_export_search_patterns('c:\temp'), ARRAY['%c:\\temp%']::text[], 'E2.16: os padrões de "c:\\temp" são os da tela');
SELECT is(private.cell_report_export_search_patterns('   '), '{}'::text[], 'E2.16: os padrões de "   " são os da tela');

SELECT * FROM finish();
ROLLBACK;
