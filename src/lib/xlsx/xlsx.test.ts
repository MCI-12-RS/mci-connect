// E2.13 (DT-02, RN-09): o gravador de planilha. O teste abre o zip e lê o XML de cada parte.
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { MAX_COLUMN_WIDTH, columnLetter, escapeXml, excelDateTime, workbookParts, type XlsxSheet } from "./workbook";
import { XLSX_MIME_TYPE, writeXlsx } from "./write";

const sheet: XlsxSheet = {
  name: "Relatórios",
  columns: [{ header: "Nome" }, { header: "Oferta" }, { header: "Quando", numberWidth: 16 }, { header: "Obs", wrap: true }],
  headerTools: true,
  rows: [
    ["=1+1", { value: 50.5, style: "currency" }, { value: 46344.8333, style: "dateTime" }, "linha 1\nlinha 2"],
    ["<b>&\"x\"</b>", { value: 7, style: "integer" }, null, ""],
  ],
};
const info: XlsxSheet = { name: "Informações", rows: [["Período", "15/11/2026 a 21/11/2026"]], minWidths: [14, 30], wrapColumns: [1] };

/** O jsdom não tem `Blob.arrayBuffer`: lê pelo `FileReader`. */
function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe("helpers do gravador", () => {
  it("columnLetter: A, Z, AA, AB", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("escapeXml: escapa os cinco e tira caracteres de controle", () => {
    expect(escapeXml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;'&lt;/a&gt;");
    expect(escapeXml("a\u0000b\u0008c\td\ne")).toBe("abc\td\ne");
  });

  it("excelDateTime: número de série sem fuso", () => {
    expect(excelDateTime("1900-03-01", null)).toBe(61);
    expect(excelDateTime("2026-11-18", "20:00")).toBeCloseTo(46344 + 20 / 24, 6);
    expect(excelDateTime("2026-11-18", "00:00")).toBe(46344);
    expect(excelDateTime("18/11/2026", "20:00")).toBeNull();
  });
});

describe("workbookParts", () => {
  const parts = workbookParts([sheet, info]);

  it("tem as partes do pacote e uma folha por aba, a primeira ativa", () => {
    expect(Object.keys(parts).sort()).toEqual([
      "[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml",
      "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml",
    ]);
    expect(parts["xl/workbook.xml"]).toContain('activeTab="0"');
    expect(parts["xl/workbook.xml"]).toContain('<sheet name="Relatórios" sheetId="1" r:id="rId1"/>');
    expect(parts["xl/worksheets/sheet1.xml"]).toContain('tabSelected="1"');
    expect(parts["xl/worksheets/sheet2.xml"]).not.toContain("tabSelected");
  });

  it("RN-09: todo texto é inline string; '=1+1' nunca vira fórmula", () => {
    const xml = parts["xl/worksheets/sheet1.xml"];
    expect(xml).toContain('<is><t xml:space="preserve">=1+1</t></is>');
    expect(xml).not.toContain("<f>");
    expect(xml).toContain("&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;");
  });

  it("os números têm estilo (moeda, data/hora, inteiro) e a célula vazia não gera nó", () => {
    const xml = parts["xl/worksheets/sheet1.xml"];
    expect(xml).toContain('<c r="B2" s="3"><v>50.5</v></c>');
    expect(xml).toContain('<c r="C2" s="4"><v>46344.8333</v></c>');
    expect(xml).toContain('<c r="B3" s="2"><v>7</v></c>');
    expect(xml).not.toContain('r="C3"');
    expect(xml).not.toContain('r="D3"');
  });

  it("o cabeçalho é congelado e filtrado, com o nome oculto do filtro; a aba sem colunas não tem", () => {
    const xml = parts["xl/worksheets/sheet1.xml"];
    expect(xml).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(xml).toContain('<autoFilter ref="A1:D3"/>');
    expect(parts["xl/workbook.xml"]).toContain("_xlnm._FilterDatabase");
    expect(parts["xl/workbook.xml"]).toContain("'Relatórios'!$A$1:$D$3");
    expect(parts["xl/worksheets/sheet2.xml"]).not.toContain("autoFilter");
    expect(parts["xl/worksheets/sheet2.xml"]).not.toContain("pane");
  });

  it("as larguras têm teto e a coluna com quebra usa o estilo de quebra", () => {
    const long: XlsxSheet = { name: "x", columns: [{ header: "H", wrap: true }], rows: [["a".repeat(200)]] };
    const xml = workbookParts([long])["xl/worksheets/sheet1.xml"];
    expect(xml).toContain(`width="${MAX_COLUMN_WIDTH}"`);
    expect(xml).toContain('s="5" t="inlineStr"');
  });

  it("o nome da aba perde os caracteres proibidos e tem até 31", () => {
    const xml = workbookParts([{ name: "A[b]:c*d?e/f\\" + "z".repeat(40), rows: [] }])["xl/workbook.xml"];
    const name = /<sheet name="([^"]+)"/.exec(xml)![1];
    expect(name).not.toMatch(/[[\]:*?/\\]/);
    expect(name.length).toBeLessThanOrEqual(31);
  });

  it("um texto acima de 32.767 caracteres é cortado", () => {
    const xml = workbookParts([{ name: "x", rows: [["a".repeat(40_000)]] }])["xl/worksheets/sheet1.xml"];
    expect(/<t[^>]*>(a+)<\/t>/.exec(xml)![1].length).toBe(32_767);
  });
});

describe("writeXlsx", () => {
  it("devolve um Blob xlsx cujo zip tem as partes e o XML bem formado", async () => {
    const blob = await writeXlsx([sheet, info]);
    expect(blob.type).toBe(XLSX_MIME_TYPE);
    const files = unzipSync(await bytesOf(blob));
    expect(Object.keys(files).sort()).toContain("xl/worksheets/sheet2.xml");
    for (const [path, bytes] of Object.entries(files)) {
      const doc = new DOMParser().parseFromString(strFromU8(bytes), "application/xml");
      expect(doc.getElementsByTagName("parsererror"), path).toHaveLength(0);
    }
    const first = new DOMParser().parseFromString(strFromU8(files["xl/worksheets/sheet1.xml"]), "application/xml");
    expect(first.getElementsByTagName("row")).toHaveLength(3);
  });

  it("uma planilha de 20 mil linhas é gravada sem estourar", async () => {
    const big: XlsxSheet = { name: "Relatórios", columns: [{ header: "A" }], rows: Array.from({ length: 20_000 }, (_, i) => [`linha ${i}`]) };
    const blob = await writeXlsx([big]);
    const files = unzipSync(await bytesOf(blob));
    expect(strFromU8(files["xl/worksheets/sheet1.xml"])).toContain('r="A20001"');
  });
});
