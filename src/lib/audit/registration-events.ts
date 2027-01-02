// A configuração das inscrições na Auditoria (INS.01; GER-06, DT-EE-31): vem no evento da turma ou do
// evento, em `changes.registration`, com tudo (`all`) na primeira vez e só o que mudou (`changed`)
// depois. Lê por type guards, como `events.ts`. Sem React e sem Supabase.

import type { Json } from "@/integrations/supabase/types";
import { AUDIT_TEXTS } from "@/lib/audit/texts";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { formatCurrency } from "@/lib/format";

const T = AUDIT_TEXTS.registrations;
const CHANGE = AUDIT_TEXTS.change;

type JsonObject = { [key: string]: Json | undefined };
type ConfigField = keyof typeof T.fields;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isConfigField(value: unknown): value is ConfigField {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(T.fields, value);
}

const CONFIG_FIELDS = Object.keys(T.fields).filter(isConfigField);
const MONEY_FIELDS: readonly ConfigField[] = ["installments_above"];

interface ConfigChange {
  field: ConfigField;
  from: Json | undefined;
  to: Json | undefined;
}

export interface RegistrationConfigChanges {
  /** Na primeira configuração, os campos preenchidos. */
  all: { field: ConfigField; value: Json | undefined }[];
  changed: ConfigChange[];
}

export function readRegistrationConfig(value: Json | null | undefined): RegistrationConfigChanges {
  const source = isObject(value) && isObject(value.registration) ? value.registration : {};
  const { all, changed } = source;
  return {
    all: isObject(all)
      ? CONFIG_FIELDS.filter((field) => !isEmpty(all[field])).map((field) => ({ field, value: all[field] }))
      : [],
    changed: Array.isArray(changed)
      ? changed.flatMap((item) =>
          isObject(item) && isConfigField(item.field) ? [{ field: item.field, from: item.from, to: item.to }] : [],
        )
      : [],
  };
}

function isEmpty(value: Json | undefined): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

/** "R$ 120,00 até 10/04/2027; R$ 180,00". */
function priceText(item: Json): string[] {
  if (!isObject(item) || typeof item.amount !== "number") return [];
  const amount = formatCurrency(item.amount);
  return [typeof item.until === "string" ? T.priceUntil(amount, formatIsoDateBr(item.until)) : amount];
}

function codeLabel(value: string): string {
  const codes: Readonly<Record<string, string>> = T.values;
  return codes[value] ?? value;
}

function valueText(field: ConfigField, value: Json | undefined): string {
  if (value === null || value === undefined || isEmpty(value)) return T.emptyValue[field] ?? CHANGE.empty;
  if (typeof value === "boolean") return value ? CHANGE.yes : CHANGE.no;
  if (typeof value === "number") return MONEY_FIELDS.includes(field) ? formatCurrency(value) : String(value);
  if (typeof value === "string") return field === "deadline" ? formatIsoDateBr(value) : codeLabel(value);
  if (!Array.isArray(value)) return CHANGE.empty;
  return field === "prices"
    ? value.flatMap(priceText).join("; ")
    : value.flatMap((item) => (typeof item === "string" ? [codeLabel(item)] : [])).join(", ");
}

/** A parte da segunda linha: "Inscrições" quando a configuração mudou junto. */
export function registrationConfigSummary(changes: RegistrationConfigChanges): string[] {
  return changes.changed.length > 0 || changes.all.length > 0 ? [T.summary] : [];
}

/** A lista do painel: "Vagas: 40" ou "Vagas: de 40 para 50". */
export function registrationConfigLists(changes: RegistrationConfigChanges): { key: string; title: string; items: string[] }[] {
  const items = [
    ...changes.all.map(({ field, value }) => T.item(T.fields[field], valueText(field, value))),
    ...changes.changed.map(({ field, from, to }) =>
      T.item(T.fields[field], T.change(valueText(field, from), valueText(field, to))),
    ),
  ];
  return items.length > 0 ? [{ key: "registration", title: T.title, items }] : [];
}
