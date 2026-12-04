// E2.13: a regra pura da exportação (RN-03, RN-06, RN-08, RN-09; DT-04, DT-08; AQ-1, AQ-10). A tabela
// de casos das semanas e dos textos dos filtros é a do banco (supabase/tests/fixtures/report-export-cases.json).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPORT_MAX_WEEKS,
  appliedSearchText,
  exportFileName,
  exportFilterTexts,
  exportInfoRows,
  exportRowCells,
  exportSheets,
  exportWeeks,
  isExportPeriodRefusal,
  parseExportResponse,
  readExportRow,
  toCellReportsExportArgs,
  weekStartOf,
  type ExportResponse,
  type ExportRow,
} from "./export";
import { EMPTY_CELL_REPORT_FILTERS, cellIdentityChipText, cellReportFilterChips } from "./filters";
import { EXPORT_TEXTS } from "./export-texts";
import { CELL_REPORT_FILTER_TEXTS } from "./filter-texts";

interface WeekCase {
  from: string | null;
  to: string | null;
  first_week?: string;
  end?: string;
  count?: number;
  error?: string;
}
const cases: {
  max_weeks: number;
  now: string;
  weeks: WeekCase[];
  labels: Record<string, string | number | string[]>;
} = JSON.parse(readFileSync(resolve(__dirname, "../../../supabase/tests/fixtures/report-export-cases.json"), "utf8"));
// "Hoje" do servidor na tabela: 24/11/2026 21:00 em Brasília.
const TODAY = cases.now.slice(0, 10);

describe("RN-03: as semanas da exportação, pela tabela de casos do banco (DT-04)", () => {
  it("o limite de semanas é o da tabela", () => {
    expect(EXPORT_MAX_WEEKS).toBe(cases.max_weeks);
  });

  it.each(cases.weeks)("Dado De $from e Até $to, então $first_week a $end ($count) ou a recusa $error", (c) => {
    const result = exportWeeks({ from: c.from, to: c.to }, TODAY);
    if (c.error) {
      expect(result).toEqual({ kind: "refused", refusal: c.error });
      expect(isExportPeriodRefusal(c.error)).toBe(true);
    } else {
      expect(result.kind).toBe("ok");
      if (result.kind === "ok") {
        expect(result.weeks.start).toBe(c.first_week);
        expect(result.weeks.end).toBe(c.end);
        expect(result.weeks.count).toBe(c.count);
      }
    }
  });

  it("Dado o domingo 00:00 e o sábado 23:59 de Brasília, então o domingo é o início da semana", () => {
    expect(weekStartOf("2026-11-22")).toBe("2026-11-22");
    expect(weekStartOf("2026-11-28")).toBe("2026-11-22");
    expect(weekStartOf("2026-11-21")).toBe("2026-11-15");
  });

  it("Dado um período de semanas inteiras no passado, então não avisa semanas parciais nem futuras", () => {
    const result = exportWeeks({ from: "2026-11-15", to: "2026-11-21" }, TODAY);
    expect(result.kind === "ok" && result.weeks).toMatchObject({ partialWeeks: false, futureWeeks: false });
  });

  it("Dado De no meio da semana e Até no futuro, então avisa semanas parciais e futuras", () => {
    const result = exportWeeks({ from: "2026-11-20", to: "2026-12-12" }, TODAY);
    expect(result.kind === "ok" && result.weeks).toMatchObject({ partialWeeks: true, futureWeeks: true, count: 2 });
  });

  it("Dada data que não existe, então pede o período", () => {
    expect(exportWeeks({ from: "2026-02-30", to: "2026-03-01" }, TODAY)).toEqual({ kind: "refused", refusal: "export_period_required" });
  });
});

describe("DT-08: os textos dos filtros são os dos chips da lista (a mesma tabela do banco)", () => {
  const chip = (label: string, value: string) => CELL_REPORT_FILTER_TEXTS.chips.labeled(label, value);

  it("Líder, G12, Tipo e Reunião dão os textos da tabela", () => {
    const filters = {
      ...EMPTY_CELL_REPORT_FILTERS,
      leaderIds: ["l1"],
      g12Ids: ["g1"],
      types: ["evangelistic" as const],
      held: "no" as const,
    };
    const texts = cellReportFilterChips(filters, { leader: () => "Ana", g12: () => "Pedro" }).map((c) => c.text);
    expect(texts[0]).toBe(String(cases.labels.leader).replace("{name}", "Ana"));
    expect(texts[1]).toBe(String(cases.labels.g12).replace("{name}", "Pedro"));
    expect(texts).toContain(String(cases.labels.held_no));
    expect(chip("Reunião", "Célula realizada")).toBe(cases.labels.held_yes);
    expect(texts.some((t) => t.startsWith(String(cases.labels.type).replace("{type}", "")))).toBe(true);
  });

  it("A Célula e a Busca seguem o modelo da tabela", () => {
    expect(cellIdentityChipText({ leader_name: "André Souza", meeting_day: "Quarta", meeting_time: "20:00:00" })).toBe(
      String(cases.labels.cell).replace("{leader}", "André Souza").replace("{day}", "Quarta").replace("{time}", "20:00"),
    );
    expect(EXPORT_TEXTS.searchFilter("fé")).toBe(String(cases.labels.search).replace("{text}", "fé"));
    expect(EXPORT_TEXTS.searchLabelMaxLength).toBe(cases.labels.search_max_length);
    expect(CELL_REPORT_FILTER_TEXTS.cell.unavailable).toBe(cases.labels.cell_unavailable);
  });

  it("A ordem do aviso é a da tabela: Célula, chips sem De e Até, Busca por último", () => {
    const texts = exportFilterTexts({
      cellChip: "Célula de X · Terça · 19:00",
      chips: [
        { key: "leaders:0", text: "Líder: Ana" },
        { key: "from", text: "De: 01/11/2026" },
        { key: "to", text: "Até: 20/11/2026" },
        { key: "held", text: "Reunião: Célula realizada" },
      ],
      search: "  fé  ",
    });
    expect(texts).toEqual(["Célula de X · Terça · 19:00", "Líder: Ana", "Reunião: Célula realizada", "Busca: “fé”"]);
  });
});

describe("Pedido: os argumentos da cell_reports_export (RN-02, RN-07)", () => {
  it("Dados os filtros aplicados e a busca digitada, então manda os da lista mais o texto da busca", () => {
    const args = toCellReportsExportArgs(
      { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-15", to: "2026-11-21", held: "yes", leaderIds: ["a", "b"] },
      "  Amizade  ",
    );
    expect(args).toMatchObject({ _date_from: "2026-11-15", _date_to: "2026-11-21", _held: true, _leader_ids: ["a", "b"], _search_label: "Amizade" });
    expect(args._search).toHaveLength(1);
  });

  it("Dada uma busca vazia ou só de símbolos, então não manda busca nem rótulo", () => {
    const args = toCellReportsExportArgs(EMPTY_CELL_REPORT_FILTERS, "   ");
    expect(args._search).toBeUndefined();
    expect(args._search_label).toBeUndefined();
    expect(appliedSearchText("   ")).toBeNull();
  });

  it("Dada uma busca com mais de 100 caracteres, então o rótulo guarda só 100", () => {
    expect(appliedSearchText("a".repeat(150))).toHaveLength(100);
  });
});

const held: unknown[] = ["2026-11-15", 10001, "name", "Pedro", "Ana", "Rua das Flores", "100", "Centro", "held", "2026-11-18", "20:00", 50.5, 9, 2, null, "Boa", false];
const notHeld: unknown[] = ["2026-11-15", 10002, "pastors", null, "Samuel", null, null, null, "not_held", null, null, null, null, null, "Chuva", "Voltamos", true];
const notSent: unknown[] = ["2026-11-15", 10003, "none", null, "Carla", "Rua B", null, null, "not_sent", null, null, null, null, null, null, null, false];

describe("Contratos: a leitura da tupla e da resposta", () => {
  it("Dada a tupla de uma célula realizada, então lê os 17 campos", () => {
    expect(readExportRow(held as never)).toEqual({
      week: "2026-11-15", code: 10001, g12Kind: "name", g12Name: "Pedro", leader: "Ana", street: "Rua das Flores", number: "100",
      neighborhood: "Centro", situation: "held", date: "2026-11-18", time: "20:00", offering: 50.5, participants: 9, visitors: 2,
      reason: null, observations: "Boa", cellDeleted: false,
    });
  });

  it("Dada uma tupla curta, de situação ou G12 desconhecidos, então recusa", () => {
    expect(readExportRow(held.slice(0, 10) as never)).toBeNull();
    expect(readExportRow(held.map((v, i) => (i === 8 ? "x" : v)) as never)).toBeNull();
    expect(readExportRow(held.map((v, i) => (i === 2 ? "x" : v)) as never)).toBeNull();
    expect(readExportRow("nada" as never)).toBeNull();
  });

  it("Dada a resposta ok, então lê semanas, filtros, autor, hora e linhas", () => {
    const parsed = parseExportResponse({
      result: "ok", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 }, filters: ["Reunião: Célula realizada", 3],
      generated_by: "Rita", generated_at: "2026-11-24T21:00", row_count: 1, rows: [held],
    } as never);
    expect(parsed).toMatchObject({ result: "ok", filters: ["Reunião: Célula realizada"], generatedBy: "Rita", generatedAt: "2026-11-24T21:00", rowCount: 1 });
    expect(parsed?.result === "ok" && parsed.rows).toHaveLength(1);
  });

  it("Dada a resposta vazia, então lê só as semanas; formato errado vira nulo", () => {
    expect(parseExportResponse({ result: "empty", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 } } as never)).toEqual({
      result: "empty", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 },
    });
    expect(parseExportResponse(null)).toBeNull();
    expect(parseExportResponse({ result: "ok", weeks: { start: "a" }, rows: [] } as never)).toBeNull();
    expect(parseExportResponse({ result: "ok", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 }, rows: [["curta"]] } as never)).toBeNull();
  });
});

const row = (tuple: unknown[]) => readExportRow(tuple as never) as ExportRow;

describe("RN-06: as 13 colunas de cada situação", () => {
  it("Dada a célula realizada, então traz data e hora, oferta, números e as observações", () => {
    const cells = exportRowCells(row(held));
    expect(cells).toHaveLength(13);
    expect(cells[0]).toBe("15/11/2026 a 21/11/2026");
    expect(cells[1]).toEqual({ value: 10001, style: "integer" });
    expect(cells.slice(2, 7)).toEqual(["Pedro", "Ana", "Rua das Flores, 100", "Centro", "Célula realizada"]);
    expect(cells[7]).toMatchObject({ style: "dateTime" });
    expect(cells[8]).toEqual({ value: 50.5, style: "currency" });
    expect(cells[9]).toEqual({ value: 9, style: "integer" });
    expect(cells[10]).toEqual({ value: 2, style: "integer" });
    expect(cells[11]).toBe("Boa");
    expect(cells[12]).toBeNull();
  });

  it("Dado 'Não houve célula' de líder pastor e célula excluída, então Pastores, motivo · observações e Sim, sem números", () => {
    const cells = exportRowCells(row(notHeld));
    expect(cells[2]).toBe("Pastores");
    expect(cells[4]).toBeNull();
    expect(cells[6]).toBe("Não houve célula");
    expect(cells.slice(7, 11)).toEqual([null, null, null, null]);
    expect(cells[11]).toBe("Chuva · Voltamos");
    expect(cells[12]).toBe("Sim");
  });

  it("Dada a célula sem relatório e sem G12, então 'Relatório não enviado' e o G12 é '—'", () => {
    const cells = exportRowCells(row(notSent));
    expect(cells[2]).toBe("—");
    expect(cells[6]).toBe("Relatório não enviado");
    expect(cells.slice(7, 12)).toEqual([null, null, null, null, null]);
  });

  it("Dado texto que parece fórmula, então segue como texto (RN-09)", () => {
    const cells = exportRowCells(row(held.map((v, i) => (i === 4 ? "=1+1" : v))));
    expect(cells[3]).toBe("=1+1");
  });
});

describe("RN-08, RN-09: as abas e o nome do arquivo", () => {
  const response: Extract<ExportResponse, { result: "ok" }> = {
    result: "ok", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 }, filters: ["Líder: Ana", "Tipo: Discipulado"],
    generatedBy: "Rita Moraes", generatedAt: "2026-11-24T21:00", rowCount: 2, rows: [row(held), row(notSent)],
  };

  it("Dada a resposta, então 'Relatórios' vem primeiro, com o cabeçalho e as linhas, e depois 'Informações'", () => {
    const sheets = exportSheets(response);
    expect(sheets.map((s) => s.name)).toEqual(["Relatórios", "Informações"]);
    expect(sheets[0].columns?.map((c) => c.header)).toHaveLength(13);
    expect(sheets[0].headerTools).toBe(true);
    expect(sheets[0].rows).toHaveLength(2);
  });

  it("A aba Informações traz período, filtros (rótulo só na primeira), autor, data e hora, situações e escopo", () => {
    const rows = exportInfoRows(response);
    expect(rows[0][0]).toBe("Período");
    expect(rows[1]).toEqual(["Filtros", "Líder: Ana"]);
    expect(rows[2]).toEqual([null, "Tipo: Discipulado"]);
    expect(rows).toContainEqual(["Gerada por", "Rita Moraes"]);
    expect(rows).toContainEqual(["Gerada em", "24/11/2026 às 21:00 (horário de Brasília)"]);
    expect(rows.at(-1)).toEqual([null, "A planilha tem só o que Rita Moraes vê no sistema."]);
  });

  it("Dado nenhum filtro, então 'Filtros' diz 'Nenhum'", () => {
    expect(exportInfoRows({ ...response, filters: [] })[1]).toEqual(["Filtros", "Nenhum"]);
  });

  it("O nome do arquivo não tem acento nem espaço", () => {
    expect(exportFileName({ start: "2026-11-15", end: "2026-11-21" })).toBe("Relatorios_2026-11-15_a_2026-11-21.xlsx");
  });
});
