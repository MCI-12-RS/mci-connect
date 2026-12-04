// A exportação dos relatórios para Excel (E2.13): as semanas e as recusas antes do pedido (DT-04,
// AQ-1), os argumentos da `cell_reports_export`, a leitura da resposta (Contratos), as abas da
// planilha (RN-06, RN-08, RN-09) e o nome do arquivo (AQ-10). Puro: sem React e sem Supabase.
//
// O servidor confere tudo de novo e é quem vale. A tabela de casos das semanas é a mesma do banco
// (`supabase/tests/fixtures/report-export-cases.json`).

import type { Database, Json } from "@/integrations/supabase/types";
import { parseIsoDate, toIsoDate, formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { toSearchPatterns } from "@/lib/search";
import type { XlsxCell, XlsxColumn, XlsxSheet } from "@/lib/xlsx/workbook";
import { excelDateTime } from "@/lib/xlsx/workbook";
import { effectiveReportDates, toCellReportsListArgs, type CellReportFilters } from "./filters";
import { EXPORT_TEXTS, SPREADSHEET_TEXTS, weekRangeText } from "./export-texts";

export type CellReportsExportArgs = Database["public"]["Functions"]["cell_reports_export"]["Args"];

/** O limite de semanas (`private.cell_report_export_max_weeks()`). */
export const EXPORT_MAX_WEEKS = 13;

/** As recusas de período (RN-03), na ordem do servidor. */
export const EXPORT_PERIOD_REFUSALS = ["export_period_required", "export_period_not_started", "export_period_too_long"] as const;
export type ExportPeriodRefusal = (typeof EXPORT_PERIOD_REFUSALS)[number];

export function isExportPeriodRefusal(code: string): code is ExportPeriodRefusal {
  return EXPORT_PERIOD_REFUSALS.some((refusal) => refusal === code);
}

// --- Semanas (DT-04) ---

function shiftDays(date: string, days: number): string {
  const parsed = parseIsoDate(date);
  if (!parsed) throw new RangeError(`Data inválida: ${date}`);
  const shifted = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  return toIsoDate({ year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() });
}

function weekday(date: string): number {
  const parsed = parseIsoDate(date);
  if (!parsed) throw new RangeError(`Data inválida: ${date}`);
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

/** O domingo da semana de uma data (`public.week_start`). */
export function weekStartOf(date: string): string {
  return shiftDays(date, -weekday(date));
}

/** Dias entre duas datas ("aaaa-mm-dd"). */
function daysBetween(from: string, to: string): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  if (!a || !b) throw new RangeError("Data inválida");
  return (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000;
}

export interface ExportWeeks {
  /** O domingo da primeira semana. */
  start: string;
  /** O sábado da última (limitada à semana atual). */
  end: string;
  count: number;
  /** "As semanas entram inteiras…": "De" não é domingo ou "Até" não é sábado. */
  partialWeeks: boolean;
  /** "As semanas que ainda não começaram não entram.": "Até" passa da semana atual. */
  futureWeeks: boolean;
}

export type ExportWeeksResult = { kind: "ok"; weeks: ExportWeeks } | { kind: "refused"; refusal: ExportPeriodRefusal };

/**
 * As semanas da exportação com o Período aplicado e o "hoje" do servidor (RN-03, AQ-1): as que têm
 * pelo menos um dia no Período, inteiras, até a semana atual. Sem "De" ou "Até" (ou invertidas),
 * nenhuma semana que já começou, ou mais de 13 semanas: a recusa, na ordem do servidor.
 */
export function exportWeeks(filters: Pick<CellReportFilters, "from" | "to">, today: string): ExportWeeksResult {
  const { from, to } = effectiveReportDates(filters);
  if (!from || !to || !parseIsoDate(from) || !parseIsoDate(to)) return { kind: "refused", refusal: "export_period_required" };
  const currentWeek = weekStartOf(today);
  const start = weekStartOf(from);
  if (start > currentWeek) return { kind: "refused", refusal: "export_period_not_started" };
  const toWeek = weekStartOf(to);
  const lastWeek = toWeek < currentWeek ? toWeek : currentWeek;
  const count = daysBetween(start, lastWeek) / 7 + 1;
  if (count > EXPORT_MAX_WEEKS) return { kind: "refused", refusal: "export_period_too_long" };
  return {
    kind: "ok",
    weeks: {
      start,
      end: shiftDays(lastWeek, 6),
      count,
      partialWeeks: weekday(from) !== 0 || weekday(to) !== 6,
      futureWeeks: toWeek > currentWeek,
    },
  };
}

// --- Pedido ---

/** A busca que vale: o texto digitado, aparado e com até 100 caracteres, só se ele der padrões. */
export function appliedSearchText(search: string): string | null {
  const text = search.trim().slice(0, EXPORT_TEXTS.searchLabelMaxLength);
  return toSearchPatterns(text).length > 0 ? text : null;
}

/** Os argumentos da `cell_reports_export`: os da lista (aplicados) e o texto digitado da busca. */
export function toCellReportsExportArgs(filters: CellReportFilters, search: string): CellReportsExportArgs {
  const args: CellReportsExportArgs = { ...toCellReportsListArgs(filters, search) };
  const label = appliedSearchText(search);
  if (label && args._search) args._search_label = label;
  return args;
}

/**
 * "Outros filtros" do aviso (RN-03, T3): o texto do chip da Célula, os dos outros chips sem "De" e
 * "Até" (na ordem dos chips) e, por último, a busca.
 */
export function exportFilterTexts(input: { cellChip: string | null; chips: readonly { key: string; text: string }[]; search: string }): string[] {
  const texts: string[] = [];
  if (input.cellChip) texts.push(input.cellChip);
  for (const chip of input.chips) if (chip.key !== "from" && chip.key !== "to") texts.push(chip.text);
  const search = appliedSearchText(input.search);
  if (search) texts.push(EXPORT_TEXTS.searchFilter(search));
  return texts;
}

// --- Resposta (Contratos) ---

export type ExportSituation = "held" | "not_held" | "not_sent" | "not_yet";
export type ExportG12Kind = "pastors" | "name" | "none";

/** Uma linha da planilha, lida da tupla da resposta. */
export interface ExportRow {
  week: string;
  code: number | null;
  g12Kind: ExportG12Kind;
  g12Name: string | null;
  leader: string | null;
  street: string | null;
  number: string | null;
  neighborhood: string | null;
  situation: ExportSituation;
  date: string | null;
  time: string | null;
  offering: number | null;
  participants: number | null;
  visitors: number | null;
  reason: string | null;
  observations: string | null;
  cellDeleted: boolean;
}

export interface ExportWeeksRange {
  start: string;
  end: string;
  count: number;
}

export type ExportResponse =
  | {
      result: "ok";
      weeks: ExportWeeksRange;
      filters: string[];
      generatedBy: string;
      /** "AAAA-MM-DDTHH:MM", em Brasília. */
      generatedAt: string;
      rowCount: number;
      rows: ExportRow[];
    }
  | { result: "empty"; weeks: ExportWeeksRange };

type JsonObject = { [key: string]: Json | undefined };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const text = (value: Json | undefined): string | null => (typeof value === "string" && value !== "" ? value : null);
const num = (value: Json | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

const SITUATIONS: readonly ExportSituation[] = ["held", "not_held", "not_sent", "not_yet"];
const G12_KINDS: readonly ExportG12Kind[] = ["pastors", "name", "none"];

function isSituation(value: Json | undefined): value is ExportSituation {
  return SITUATIONS.some((item) => item === value);
}

function isG12Kind(value: Json | undefined): value is ExportG12Kind {
  return G12_KINDS.some((item) => item === value);
}

/** A tupla `[semana, número, g12_kind, g12_name, líder, rua, número do endereço, bairro, situação, data, "HH:MM", oferta, participantes, visitantes, motivo, observações, célula excluída]`. */
export function readExportRow(value: Json | undefined): ExportRow | null {
  if (!Array.isArray(value) || value.length < 17) return null;
  const week = text(value[0]);
  const situation = value[8];
  const g12Kind = value[2];
  if (!week || !isSituation(situation) || !isG12Kind(g12Kind)) return null;
  return {
    week,
    code: num(value[1]),
    g12Kind,
    g12Name: text(value[3]),
    leader: text(value[4]),
    street: text(value[5]),
    number: text(value[6]),
    neighborhood: text(value[7]),
    situation,
    date: text(value[9]),
    time: text(value[10]),
    offering: num(value[11]),
    participants: num(value[12]),
    visitors: num(value[13]),
    reason: text(value[14]),
    observations: text(value[15]),
    cellDeleted: value[16] === true,
  };
}

function readWeeks(value: Json | undefined): ExportWeeksRange | null {
  if (!isObject(value)) return null;
  const start = text(value.start);
  const end = text(value.end);
  const count = num(value.count);
  return start && end && count !== null ? { start, end, count } : null;
}

/** A resposta da `cell_reports_export`, conferida; `null` se o formato não casar (vale a falha). */
export function parseExportResponse(value: Json | null | undefined): ExportResponse | null {
  if (!isObject(value)) return null;
  const weeks = readWeeks(value.weeks);
  if (!weeks) return null;
  if (value.result === "empty") return { result: "empty", weeks };
  if (value.result !== "ok" || !Array.isArray(value.rows)) return null;
  const rows: ExportRow[] = [];
  for (const item of value.rows) {
    const row = readExportRow(item);
    if (!row) return null;
    rows.push(row);
  }
  const filters = Array.isArray(value.filters) ? value.filters.flatMap((item) => (typeof item === "string" ? [item] : [])) : [];
  return {
    result: "ok",
    weeks,
    filters,
    generatedBy: text(value.generated_by) ?? "",
    generatedAt: text(value.generated_at) ?? "",
    rowCount: num(value.row_count) ?? rows.length,
    rows,
  };
}

// --- Planilha (RN-06, RN-09) ---

/** O nome do arquivo, pelas semanas da resposta (AQ-10). */
export function exportFileName(weeks: Pick<ExportWeeksRange, "start" | "end">): string {
  return SPREADSHEET_TEXTS.fileName(weeks.start, weeks.end);
}

const S = SPREADSHEET_TEXTS;

const REPORT_COLUMNS: readonly XlsxColumn[] = [
  { header: S.columns[0] },
  { header: S.columns[1] },
  { header: S.columns[2] },
  { header: S.columns[3] },
  { header: S.columns[4], wrap: true },
  { header: S.columns[5] },
  { header: S.columns[6] },
  { header: S.columns[7], numberWidth: 16 },
  { header: S.columns[8] },
  { header: S.columns[9] },
  { header: S.columns[10] },
  { header: S.columns[11], wrap: true },
  { header: S.columns[12] },
];

function g12Text(row: ExportRow): string {
  if (row.g12Kind === "pastors") return S.pastors;
  if (row.g12Kind === "none") return S.noG12;
  return row.g12Name ?? S.noG12;
}

function addressText(row: ExportRow): string | null {
  if (!row.street) return null;
  return S.address(row.street, row.number ?? "");
}

function observationsText(row: ExportRow): string | null {
  const parts = row.situation === "not_held" ? [row.reason, row.observations] : [row.observations];
  const present = parts.filter((part): part is string => !!part);
  return present.length > 0 ? present.join(S.observationsSeparator) : null;
}

const integer = (value: number | null): XlsxCell => (value === null ? null : { value, style: "integer" });

/** As 13 colunas de uma linha (RN-06). Os dados do relatório só vêm na resposta quando valem. */
export function exportRowCells(row: ExportRow): XlsxCell[] {
  const held = row.situation === "held";
  const dateTime = held && row.date ? excelDateTime(row.date, row.time) : null;
  return [
    S.week(row.week, shiftDays(row.week, 6)),
    integer(row.code),
    g12Text(row),
    row.leader,
    addressText(row),
    row.neighborhood,
    S.situations[row.situation],
    dateTime === null ? null : { value: dateTime, style: "dateTime" },
    held && row.offering !== null ? { value: row.offering, style: "currency" } : null,
    held ? integer(row.participants) : null,
    held ? integer(row.visitors) : null,
    observationsText(row),
    row.cellDeleted ? S.deleted : null,
  ];
}

/** A aba "Informações" (RN-09): rótulo e valor, uma informação por linha. */
export function exportInfoRows(response: Extract<ExportResponse, { result: "ok" }>): XlsxCell[][] {
  const I = S.info;
  const rows: XlsxCell[][] = [[I.period, weekRangeText(response.weeks.start, response.weeks.end, response.weeks.count)]];
  if (response.filters.length === 0) rows.push([I.filters, I.none]);
  else response.filters.forEach((filter, index) => rows.push([index === 0 ? I.filters : null, filter]));
  rows.push([I.generatedBy, response.generatedBy]);
  const [date, time] = response.generatedAt.split("T");
  rows.push([I.generatedAt, I.generatedAtValue(date ? formatIsoDateBr(date) : "", time ?? "")]);
  SITUATIONS.forEach((situation, index) => rows.push([index === 0 ? I.situation : null, I.situationMeanings[situation]]));
  rows.push([null, I.scope(response.generatedBy)]);
  return rows;
}

/** As duas abas: "Relatórios" (a ativa, com o cabeçalho congelado e o filtro) e "Informações". */
export function exportSheets(response: Extract<ExportResponse, { result: "ok" }>): XlsxSheet[] {
  return [
    { name: S.reportsSheet, columns: REPORT_COLUMNS, headerTools: true, rows: response.rows.map(exportRowCells) },
    { name: S.infoSheet, rows: exportInfoRows(response), minWidths: [14, 30], wrapColumns: [1] },
  ];
}
