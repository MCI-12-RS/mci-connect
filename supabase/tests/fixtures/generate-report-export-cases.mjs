#!/usr/bin/env node
// E2.13 (DT-04, DT-08): gera o pgTAP das semanas e dos textos dos filtros da exportação a partir da
// tabela única de casos (report-export-cases.json). O mesmo JSON alimenta o Vitest (export.test.ts).
//
//   node supabase/tests/fixtures/generate-report-export-cases.mjs           # grava o SQL
//   node supabase/tests/fixtures/generate-report-export-cases.mjs --stdout  # só imprime
//
// O Vitest report-export-cases-sync.test.ts falha se o SQL gravado ficar diferente desta saída.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const CASES_PATH = join(here, 'report-export-cases.json')
export const SQL_PATH = join(here, '..', 'database', 'e213_02_cases.test.sql')

const arr = (a) => (a.length === 0 ? `'{}'::text[]` : `ARRAY[${a.map((v) => lit(v)).join(', ')}]::text[]`)
const lit = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`)

export function generate(c) {
  const L = c.labels
  const sub = (tpl, vars) => Object.entries(vars).reduce((t, [k, v]) => t.replace(`{${k}}`, v), tpl)
  const weekCases = c.weeks.map((w) => {
    const call = `private.cell_report_export_weeks(${lit(w.from)}::date, ${lit(w.to)}::date, ${lit(c.now)}::timestamptz)`
    if (w.error) {
      return `SELECT throws_ok($$SELECT ${call}$$, '22023', NULL, ${lit(`semanas ${w.from} a ${w.to}: recusa ${w.error}`)});
SELECT matches((SELECT pg_temp.detail($$SELECT ${call}$$)), ${lit(w.error)}, ${lit(`semanas ${w.from} a ${w.to}: o código é ${w.error}`)});`
    }
    return `SELECT is((SELECT first_week::text || '|' || (last_week + 6)::text || '|' || week_count FROM ${call}), ${lit(`${w.first_week}|${w.end}|${w.count}`)}, ${lit(`semanas ${w.from} a ${w.to}: ${w.first_week} a ${w.end} (${w.count})`)});`
  })
  const nWeek = c.weeks.length + c.weeks.filter((w) => w.error).length
  const labelAsserts = [
    ['Célula, Líder, G12, Tipo, Reunião e Busca, na ordem da tabela (' + L.order.join(', ') + ')',
      `ARRAY[${lit(sub(L.cell, { leader: 'André Teste', day: 'Quarta', time: '20:00' }))}, ${lit(sub(L.leader, { name: 'André Teste' }))}, ${lit(sub(L.g12, { name: 'Pedro Teste' }))}, ${lit(sub(L.type, { type: 'Evangelística' }))}, ${lit(L.held_yes)}, ${lit(sub(L.search, { text: 'Fé' }))}]`,
      `private.cell_report_export_labels(pg_temp.c(1), ARRAY[pg_temp.m(3)], ARRAY[pg_temp.m(2)], ARRAY['Evangelística'], true, ARRAY['%fe%'], 'Fé')`],
    ['Reunião = não houve célula',
      `ARRAY[${lit(L.held_no)}]`,
      `private.cell_report_export_labels(NULL, NULL, NULL, NULL, false, NULL, NULL)`],
    ['pessoa que não volta é "' + L.person_unavailable + '"; célula que não volta é "' + L.cell_unavailable + '"',
      `ARRAY[${lit(L.cell_unavailable)}, ${lit(sub(L.leader, { name: L.person_unavailable }))}]`,
      `private.cell_report_export_labels('d2130002-0000-0000-0000-000000000000', ARRAY['c2130002-0000-0000-0000-000000000000']::uuid[], NULL, NULL, NULL, NULL, NULL)`],
    ...c.search_labels.map((b) => {
      const label = b.label_repeat ? `repeat(${lit(b.label_repeat[0])}, ${b.label_repeat[1]})` : lit(b.label)
      const text = b.text_repeat ? b.text_repeat[0].repeat(b.text_repeat[1]) : b.text
      return ['busca (E2.16): ' + b.name,
        `ARRAY[${lit(sub(L.search, { text }))}]`,
        `private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, ${arr(b.patterns)}, ${label})`]
    }),
    ['sem filtros, nenhum texto',
      `'{}'::text[]`,
      `private.cell_report_export_labels(NULL, NULL, NULL, NULL, NULL, NULL, NULL)`],
  ]
  const labelSql = labelAsserts.map(([name, want, call]) => `SELECT is(${call}, ${want}, ${lit('DT-08: ' + name)});`)
  const patternSql = c.search_patterns.map((p) =>
    `SELECT is(private.cell_report_export_search_patterns(${lit(p.input)}), ${arr(p.patterns)}, ${lit(`E2.16: os padrões de ${JSON.stringify(p.input)} são os da tela`)});`)
  const total = nWeek + labelAsserts.length + patternSql.length
  return `-- GERADO por supabase/tests/fixtures/generate-report-export-cases.mjs a partir de report-export-cases.json.
-- Não edite à mão: rode o gerador (o Vitest report-export-cases-sync confere).
-- E2.13 (DT-04, DT-08; RN-03, RN-09): as semanas e as recusas de período, e os textos dos filtros;
-- E2.16: a busca do evento conferida com os padrões aplicados.
-- Rodar com: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(${total});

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
-- Semanas (a tabela "weeks", relógio ${c.now})
-- ===========================================================================
${weekCases.join('\n')}

-- ===========================================================================
-- Textos dos filtros (a tabela "labels")
-- ===========================================================================
${labelSql.join('\n')}

-- ===========================================================================
-- O espelho de toSearchPatterns (a tabela "search_patterns", E2.16)
-- ===========================================================================
${patternSql.join('\n')}

SELECT * FROM finish();
ROLLBACK;
`
}

const cases = JSON.parse(readFileSync(CASES_PATH, 'utf8'))
const sql = generate(cases)
if (process.argv.includes('--stdout')) process.stdout.write(sql)
else if (process.argv[1] && process.argv[1].endsWith('generate-report-export-cases.mjs')) writeFileSync(SQL_PATH, sql)
