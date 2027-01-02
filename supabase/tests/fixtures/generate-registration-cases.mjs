#!/usr/bin/env node
// INS.01 (DT-EE-14): gera o pgTAP das regras puras da inscrição a partir das duas tabelas de casos
// (registration-block-cases.json e registration-price-cases.json), as mesmas do Vitest de
// src/lib/registrations.
//
//   node supabase/tests/fixtures/generate-registration-cases.mjs           # grava o SQL
//   node supabase/tests/fixtures/generate-registration-cases.mjs --stdout  # só imprime
//
// Um teste do Vitest (src/test/registration-cases-sync.test.ts) falha se o SQL gravado ficar diferente do
// que esta saída produz.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const BLOCK_PATH = join(here, 'registration-block-cases.json')
export const PRICE_PATH = join(here, 'registration-price-cases.json')
export const SQL_PATH = join(here, '..', 'database', 'ins01_02_cases.test.sql')

const lit = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`)
const jlit = (v) => (v === null || v === undefined ? 'NULL::jsonb' : `${lit(JSON.stringify(v))}::jsonb`)

export function generate(block, price) {
  const n = block.cases.length + price.last_day.length + price.price.length + price.list.length
  const ctx = price.list_context
  return `-- GERADO por supabase/tests/fixtures/generate-registration-cases.mjs a partir de
-- supabase/tests/fixtures/registration-block-cases.json e registration-price-cases.json.
-- NÃO EDITE À MÃO: mude os JSON e rode node supabase/tests/fixtures/generate-registration-cases.mjs
-- INS.01 (INS-02 a INS-04; DT-EE-14). Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(${n});

-- registration_last_day
${price.last_day
  .map((x) => `SELECT is(private.registration_last_day(${lit(x.kind)}, ${lit(x.deadline)}, ${lit(x.start)}, ${lit(x.end)}), ${lit(x.expected)}::date, ${lit(`last_day/${x.id}`)});`)
  .join('\n')}

-- registration_price_rule
${price.price
  .map((x) => `SELECT is(private.registration_price_rule(${jlit(x.prices)}, ${lit(x.today)}, ${lit(x.last_day)}), ${jlit(x.expected)}, ${lit(`price/${x.id}: ${x.note}`)});`)
  .join('\n')}

-- registration_prices_problem
${price.list
  .map((x) => {
    const expected = x.code ? { code: x.code, message: x.message, index: x.index } : null
    const saved = x.saved.length ? `ARRAY[${x.saved.map(lit).join(', ')}]::date[]` : `'{}'`
    return `SELECT is(private.registration_prices_problem(${jlit(x.prices)}, ${lit(ctx.last_day)}, ${lit(ctx.today)}, ${saved}), ${jlit(expected)}, ${lit(`list/${x.id}: ${x.note}`)});`
  })
  .join('\n')}

-- registration_block_rule
${block.cases
  .map((x) => {
    const target = { ...block.target_base[x.kind], ...x.target }
    const person = x.person === null ? null : { ...block.person_base, ...x.person }
    return `SELECT is(private.registration_block_rule(${jlit(target)}, ${jlit(person)}, ${lit(x.audience)}), ${jlit(x.code ? { code: x.code, message: x.message } : null)}, ${lit(`block/${x.id}: ${x.note}`)});`
  })
  .join('\n')}

SELECT * FROM finish();
ROLLBACK;
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sql = generate(JSON.parse(readFileSync(BLOCK_PATH, 'utf8')), JSON.parse(readFileSync(PRICE_PATH, 'utf8')))
  if (process.argv.includes('--stdout')) process.stdout.write(sql)
  else writeFileSync(SQL_PATH, sql)
}
