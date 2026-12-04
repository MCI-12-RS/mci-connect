// A compactação da planilha (E2.13, DT-02): o `fflate` (MIT) é carregado só aqui, por `import()`, e
// fica num pedaço à parte do build. Sem React e sem Supabase.

import { workbookParts, type XlsxSheet } from "./workbook";

export const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** O arquivo `.xlsx` das abas, na ordem (a primeira é a ativa). */
export async function writeXlsx(sheets: readonly XlsxSheet[]): Promise<Blob> {
  const { strToU8, zipSync } = await import("fflate");
  const parts = workbookParts(sheets);
  const files: Record<string, Uint8Array> = {};
  for (const [path, xml] of Object.entries(parts)) files[path] = strToU8(xml);
  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped], { type: XLSX_MIME_TYPE });
}
