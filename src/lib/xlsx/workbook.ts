// Gravador mínimo de planilha do Excel (SpreadsheetML, `.xlsx`) (E2.13, DT-02, AQ-9). Puro: monta o
// texto de cada parte do pacote; a compactação fica em `write.ts`. Sem React e sem Supabase.
//
// - Todo texto é *inline string* (`t="inlineStr"`), que nunca vira fórmula (RN-09): "=1+1" fica "=1+1".
// - Números com estilo: inteiro, moeda e data/hora (número de série, sem fuso).
// - A primeira aba é a ativa; cada aba pode ter a primeira linha congelada e com o filtro ligado,
//   larguras ajustadas ao conteúdo com limite e colunas com quebra de linha.

/** O formato de uma célula numérica. */
export type NumberStyle = "integer" | "currency" | "dateTime";

/** Uma célula: texto, número (com formato) ou vazia (`null`). */
export type XlsxCell = string | { value: number; style: NumberStyle } | null;

export interface XlsxColumn {
  header: string;
  /** Quebra o texto (Endereço, Observações). */
  wrap?: boolean;
  /** A largura de um valor numérico, em caracteres, para o ajuste das larguras (ex.: "18/11/2026 20:00"). */
  numberWidth?: number;
}

export interface XlsxSheet {
  name: string;
  /** Sem `columns`, a aba não tem cabeçalho (ex.: "Informações", rótulo e valor). */
  columns?: readonly XlsxColumn[];
  rows: readonly (readonly XlsxCell[])[];
  /** Cabeçalho congelado e com filtro (só com `columns`). */
  headerTools?: boolean;
  /** As larguras mínimas de cada coluna, em caracteres, para a aba sem `columns`. */
  minWidths?: readonly number[];
  /** As colunas com quebra de linha, para a aba sem `columns` (índices a partir de 0). */
  wrapColumns?: readonly number[];
}

/** O limite de largura, em caracteres (T8: cerca de 40). */
export const MAX_COLUMN_WIDTH = 40;
/** O limite de caracteres de uma célula do Excel. */
const MAX_CELL_TEXT = 32_767;

const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// Os estilos (`cellXfs`), na ordem de `styles.xml`.
const STYLE = { default: 0, header: 1, integer: 2, currency: 3, dateTime: 4, wrap: 5 } as const;

/** Os caracteres que o XML 1.0 não aceita (controle, menos tab, LF e CR) saem do texto. */
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

export function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML_CHARS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A letra da coluna: 0 → "A", 25 → "Z", 26 → "AA". */
export function columnLetter(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

/**
 * O número de série do Excel de uma data e hora de parede ("2026-11-18", "20:00"), sem fuso: a
 * planilha mostra o que foi gravado, em Brasília. `null` se a data não for "aaaa-mm-dd".
 */
export function excelDateTime(date: string, time: string | null): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const days = (Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - EXCEL_EPOCH_UTC) / DAY_MS;
  const clock = time ? /^(\d{2}):(\d{2})/.exec(time) : null;
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2]) : 0;
  return days + minutes / 1440;
}

function cellXml(ref: string, cell: XlsxCell, wrap: boolean): string {
  if (cell === null) return "";
  if (typeof cell === "string") {
    if (cell === "") return "";
    const text = escapeXml(cell.length > MAX_CELL_TEXT ? cell.slice(0, MAX_CELL_TEXT) : cell);
    const style = wrap ? ` s="${STYLE.wrap}"` : "";
    return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
  }
  if (!Number.isFinite(cell.value)) return "";
  return `<c r="${ref}" s="${STYLE[cell.style]}"><v>${cell.value}</v></c>`;
}

/** A largura de exibição de uma célula, em caracteres (a maior linha, no texto com quebra). */
function cellWidth(cell: XlsxCell, numberWidth: number | undefined): number {
  if (cell === null) return 0;
  if (typeof cell === "string") return cell.split("\n").reduce((max, line) => Math.max(max, line.length), 0);
  if (numberWidth) return numberWidth;
  return cell.style === "currency" ? String(Math.round(cell.value)).length + 7 : String(cell.value).length;
}

function sheetXml(sheet: XlsxSheet, active: boolean): string {
  const columns = sheet.columns ?? [];
  const columnCount = sheet.rows.reduce((max, row) => Math.max(max, row.length), Math.max(columns.length, 1));
  const wrapAt = new Set(sheet.wrapColumns ?? []);
  columns.forEach((column, index) => column.wrap && wrapAt.add(index));

  // As larguras: o maior conteúdo (o cabeçalho com o botão do filtro), com o limite.
  const widths = Array.from({ length: columnCount }, (_, index) => {
    const header = columns[index]?.header;
    return Math.max(sheet.minWidths?.[index] ?? 0, header ? header.length + (sheet.headerTools ? 4 : 1) : 0);
  });
  for (const row of sheet.rows) {
    row.forEach((cell, index) => {
      const width = cellWidth(cell, columns[index]?.numberWidth) + 2;
      if (width > widths[index]) widths[index] = width;
    });
  }

  const lines: string[] = [];
  let rowNumber = 0;
  if (columns.length > 0) {
    rowNumber += 1;
    const cells = columns
      .map((column, index) => {
        const ref = `${columnLetter(index)}${rowNumber}`;
        return `<c r="${ref}" s="${STYLE.header}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(column.header)}</t></is></c>`;
      })
      .join("");
    lines.push(`<row r="${rowNumber}">${cells}</row>`);
  }
  for (const row of sheet.rows) {
    rowNumber += 1;
    let cells = "";
    for (let index = 0; index < row.length; index += 1) {
      cells += cellXml(`${columnLetter(index)}${rowNumber}`, row[index], wrapAt.has(index));
    }
    lines.push(`<row r="${rowNumber}">${cells}</row>`);
  }

  const lastRef = `${columnLetter(columnCount - 1)}${Math.max(rowNumber, 1)}`;
  const tools = sheet.headerTools && columns.length > 0;
  const pane = tools
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
    : "";
  const cols = widths
    .map((width, index) => {
      const capped = Math.min(MAX_COLUMN_WIDTH, Math.max(width, 6));
      return `<col min="${index + 1}" max="${index + 1}" width="${capped}" customWidth="1"/>`;
    })
    .join("");
  return (
    XML_HEAD +
    `<worksheet xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
    `<dimension ref="A1:${lastRef}"/>` +
    `<sheetViews><sheetView workbookViewId="0"${active ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${cols}</cols>` +
    `<sheetData>${lines.join("")}</sheetData>` +
    (tools ? `<autoFilter ref="A1:${lastRef}"/>` : "") +
    "</worksheet>"
  );
}

/** O nome da aba: até 31 caracteres, sem `[]:*?/\`. */
function sheetName(name: string): string {
  return name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Planilha";
}

const STYLES_XML =
  XML_HEAD +
  `<styleSheet xmlns="${MAIN_NS}">` +
  '<numFmts count="2">' +
  '<numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/>' +
  '<numFmt numFmtId="165" formatCode="dd/mm/yyyy\\ hh:mm"/>' +
  "</numFmts>" +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="6">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  "</cellXfs>" +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

/** As partes do pacote, pelo caminho, prontas para compactar. A primeira aba é a ativa. */
export function workbookParts(sheets: readonly XlsxSheet[]): Record<string, string> {
  const names = sheets.map((sheet) => sheetName(sheet.name));
  const parts: Record<string, string> = {
    "[Content_Types].xml":
      XML_HEAD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets
        .map(
          (_, index) =>
            `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join("") +
      "</Types>",
    "_rels/.rels":
      XML_HEAD +
      `<Relationships xmlns="${PKG_REL_NS}">` +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>",
    "xl/_rels/workbook.xml.rels":
      XML_HEAD +
      `<Relationships xmlns="${PKG_REL_NS}">` +
      sheets
        .map(
          (_, index) =>
            `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
        )
        .join("") +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      "</Relationships>",
    "xl/workbook.xml":
      XML_HEAD +
      `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
      '<bookViews><workbookView activeTab="0"/></bookViews>' +
      `<sheets>${names.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets>` +
      definedNames(sheets, names) +
      "</workbook>",
    "xl/styles.xml": STYLES_XML,
  };
  sheets.forEach((sheet, index) => {
    parts[`xl/worksheets/sheet${index + 1}.xml`] = sheetXml(sheet, index === 0);
  });
  return parts;
}

/** O nome oculto do filtro, que o Excel grava junto do `autoFilter`. */
function definedNames(sheets: readonly XlsxSheet[], names: readonly string[]): string {
  const items = sheets.flatMap((sheet, index) => {
    if (!sheet.headerTools || !sheet.columns?.length) return [];
    const last = columnLetter(sheet.columns.length - 1);
    const lastRow = Math.max(sheet.rows.length + 1, 1);
    const quoted = `'${names[index].replace(/'/g, "''")}'`;
    return [
      `<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">${escapeXml(`${quoted}!$A$1:$${last}$${lastRow}`)}</definedName>`,
    ];
  });
  return items.length > 0 ? `<definedNames>${items.join("")}</definedNames>` : "";
}
