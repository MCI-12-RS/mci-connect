// E2.05 (DT-06): a lista única de campos da Auditoria vive em três lugares que precisam ser iguais:
// a carga de private.audit_fields (migrations e205_02_schema, esc01_03_audit, con01_02_members e ins01_03_audit), o JSON compartilhado
// (supabase/tests/fixtures/audit-fields.json) e o pgTAP gerado dele (e205_02_audit_fields). O PR 4
// acrescenta os rótulos da tela (src/lib/audit/fields.ts), conferidos contra o mesmo JSON.
// Para corrigir: node supabase/tests/fixtures/generate-audit-fields.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const generator = resolve(root, "supabase/tests/fixtures/generate-audit-fields.mjs");
const sqlPath = resolve(root, "supabase/tests/database/e205_02_audit_fields.test.sql");
const migrationsDir = resolve(root, "supabase/migrations");
/** As migrations que carregam a lista. A `con01_02_members` só acrescenta um campo de membro; a `ins01_03_audit` regrava a da escola. */
const FIELD_MIGRATIONS = ["_e205_02_schema.sql", "_esc01_03_audit.sql", "_con01_02_members.sql", "_ins01_03_audit.sql"];

interface AuditField {
  field: string;
  show_values: boolean;
  value_type: string;
}
interface AuditFieldsFixture {
  entities: Record<string, AuditField[]>;
}

const fixture: AuditFieldsFixture = JSON.parse(
  readFileSync(resolve(root, "supabase/tests/fixtures/audit-fields.json"), "utf8"),
);

describe("E2.05 DT-06: lista única de campos da Auditoria", () => {
  it("o SQL gerado do pgTAP está em dia com o JSON", () => {
    const expected = execFileSync("node", [generator, "--stdout"], { encoding: "utf8" });
    expect(readFileSync(sqlPath, "utf8"), "rode: node supabase/tests/fixtures/generate-audit-fields.mjs").toBe(expected);
  });

  it("o JSON é igual à carga de private.audit_fields nas migrations (campo, valor, tipo e ordem)", () => {
    const files = readdirSync(migrationsDir);
    const migrations = FIELD_MIGRATIONS.map((suffix) => {
      const file = files.find((f) => f.endsWith(suffix));
      expect(file, `migration *${suffix}`).toBeDefined();
      return readFileSync(resolve(migrationsDir, file ?? ""), "utf8");
    });
    const readRows = (migration: string) => [...migration.matchAll(/\('(\w+)', '(\w+)',\s+(true|false),\s+'(\w+)',\s+(\d+)\)/g)].map((m) => ({
      entity: m[1],
      field: m[2],
      show_values: m[3] === "true",
      value_type: m[4],
      position: Number(m[5]),
    }));
    // Uma migration depois pode regravar a entidade inteira: vale a última carga de cada uma.
    const last = new Map<string, number>();
    const loads = migrations.map(readRows);
    loads.forEach((load, i) => load.forEach((r) => { if (r.position === 1) last.set(r.entity, i); }));
    const rows = loads.flatMap((load, i) => load.filter((r) => i >= (last.get(r.entity) ?? 0)));
    const fromJson = Object.entries(fixture.entities).flatMap(([entity, fields]) =>
      fields.map((f, i) => ({ entity, field: f.field, show_values: f.show_values, value_type: f.value_type, position: i + 1 })),
    );
    // A ordem das entidades não importa (um campo novo vem numa migration depois); a dos campos, sim.
    const byEntity = (list: typeof rows) => [...list].sort((a, b) => a.entity.localeCompare(b.entity) || a.position - b.position);
    expect(byEntity(rows)).toEqual(byEntity(fromJson));
  });
});
