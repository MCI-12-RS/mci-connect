// Leitura dos eventos de exportação na Auditoria (E2.13, T10; RN-11, AQ-8). O servidor grava em
// `metadata` as semanas (`weeks: { start, end, count }`), os textos dos filtros como estavam na
// exportação (`filters`) e o número de linhas (`rows`); a tela só mostra o que vem, sem JSON nem
// identificador (P32, RN-20 do E2.05). Sem React e sem Supabase.

import type { Json } from "@/integrations/supabase/types";
import { formatCount } from "@/lib/format";
import { weekRangeText } from "@/lib/cell-reports/export-texts";
import { AUDIT_TEXTS } from "./texts";

export interface ExportEventLike {
  action: string;
  metadata: Json | null;
}

export interface ExportEventMetadata {
  weeks: { start: string; end: string; count: number } | null;
  filters: string[];
  rows: number | null;
}

type JsonObject = { [key: string]: Json | undefined };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** É uma exportação (a ação "Exportação", da entidade "Relatório"). */
export function isExportEvent(event: Pick<ExportEventLike, "action">): boolean {
  return event.action === "export";
}

/** O `metadata` da exportação, lido sem confiar no formato: o que não casa fica de fora. */
export function readExportEventMetadata(value: Json | null | undefined): ExportEventMetadata {
  if (!isObject(value)) return { weeks: null, filters: [], rows: null };
  const weeks = isObject(value.weeks) ? value.weeks : null;
  const start = weeks && typeof weeks.start === "string" ? weeks.start : null;
  const end = weeks && typeof weeks.end === "string" ? weeks.end : null;
  const count = weeks && typeof weeks.count === "number" ? weeks.count : null;
  return {
    weeks: start && end && count !== null ? { start, end, count } : null,
    filters: Array.isArray(value.filters) ? value.filters.flatMap((item) => (typeof item === "string" && item ? [item] : [])) : [],
    rows: typeof value.rows === "number" ? value.rows : null,
  };
}

const T = AUDIT_TEXTS.exportEvent;

/** A segunda linha (T10): os filtros, até 3, separados por "; ", e "e mais {N}", ou "Sem filtros". */
export function exportEventSecondLine(event: ExportEventLike): string {
  const { filters } = readExportEventMetadata(event.metadata);
  if (filters.length === 0) return T.noFilters;
  const shown = filters.slice(0, 3).join("; ");
  return filters.length > 3 ? `${shown}${AUDIT_TEXTS.secondLine.andMore(filters.length - 3)}` : shown;
}

/** O painel (T10): "Semanas", "Filtros" (a lista, ou "Nenhum") e "Linhas". */
export interface ExportEventDetails {
  weeks: string | null;
  filters: string[];
  rows: string | null;
}

export function exportEventDetails(event: ExportEventLike): ExportEventDetails {
  const metadata = readExportEventMetadata(event.metadata);
  return {
    weeks: metadata.weeks ? weekRangeText(metadata.weeks.start, metadata.weeks.end, metadata.weeks.count) : null,
    filters: metadata.filters,
    rows: metadata.rows === null ? null : formatCount(metadata.rows),
  };
}
