// E2.13 (DT-04, DT-08): o pgTAP das semanas e dos textos dos filtros da exportação é gerado da tabela
// única de casos (supabase/tests/fixtures/report-export-cases.json). Este teste falha se o SQL gravado
// estiver desatualizado ou se o limite do JSON divergir da migration e da tela.
// Para corrigir: node supabase/tests/fixtures/generate-report-export-cases.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPORT_MAX_WEEKS, appliedSearchText } from "@/lib/cell-reports/export";
import { toSearchPatterns } from "@/lib/search";

const root = resolve(__dirname, "../..");
const generator = resolve(root, "supabase/tests/fixtures/generate-report-export-cases.mjs");
const sqlPath = resolve(root, "supabase/tests/database/e213_02_cases.test.sql");
const migrationsDir = resolve(root, "supabase/migrations");
const migration = readFileSync(resolve(migrationsDir, readdirSync(migrationsDir).find((f) => f.endsWith("_e213_03_export.sql"))!), "utf8");
const cases: {
  max_weeks: number;
  weeks: { error?: string }[];
  search_patterns: { input: string; patterns: string[] }[];
} = JSON.parse(
  readFileSync(resolve(root, "supabase/tests/fixtures/report-export-cases.json"), "utf8"),
);

describe("E2.13 DT-04, DT-08: tabela única de casos da exportação", () => {
  it("o SQL gerado do pgTAP está em dia com o JSON de casos", () => {
    const expected = execFileSync("node", [generator, "--stdout"], { encoding: "utf8" });
    expect(readFileSync(sqlPath, "utf8")).toBe(expected);
  });

  it("o limite de semanas é o mesmo no JSON, na migration e na tela", () => {
    expect(cases.max_weeks).toBe(EXPORT_MAX_WEEKS);
    expect(migration).toMatch(new RegExp(`cell_report_export_max_weeks\\(\\)[\\s\\S]{0,160}SELECT ${cases.max_weeks} `));
  });

  it("as três recusas de período aparecem nos casos e na migration", () => {
    const errors = new Set(cases.weeks.flatMap((w) => (w.error ? [w.error] : [])));
    expect([...errors].sort()).toEqual(["export_period_not_started", "export_period_required", "export_period_too_long"]);
    for (const code of errors) expect(migration).toContain(`'${code}'`);
  });

  // E2.16: o servidor aceita o texto digitado só quando os padrões dele são os aplicados; o espelho
  // (private.cell_report_export_search_patterns) é conferido pelo pgTAP e213_02 com estes mesmos casos.
  it.each(cases.search_patterns)("os padrões de $input são os da tela", ({ input, patterns }) => {
    expect(toSearchPatterns(input)).toEqual(patterns);
  });

  it("o texto digitado que a tela manda dá os mesmos padrões que ela aplica", () => {
    for (const { input } of cases.search_patterns) {
      const label = appliedSearchText(input);
      if (label) expect(toSearchPatterns(label)).toEqual(toSearchPatterns(input));
    }
  });
});
