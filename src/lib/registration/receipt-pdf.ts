// O comprovante em PDF, montado no aparelho (T16, PAD-EE-E). O `pdf-lib` só é carregado por quem baixa.

import { LOGIN_TEXTS } from "@/lib/auth/session";
import { receiptLines } from "./labels";
import { REGISTRATION_TEXTS } from "./texts";
import type { Receipt } from "./types";

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;
const LABEL_SIZE = 10;
const VALUE_SIZE = 13;

/** Troca o que a fonte não escreve: tenta sem o acento e, por último, "?". */
export function printable(text: string, supported: ReadonlySet<number>): string {
  const keep = (char: string) => supported.has(char.codePointAt(0) ?? 0);
  return [...text.normalize("NFC").replace(/\s+/gu, " ")]
    .map((char) => {
      if (keep(char)) return char;
      const base = [...char.normalize("NFD")][0] ?? "";
      return keep(base) ? base : "?";
    })
    .join("");
}

/** Quebra o texto em linhas da largura dada; a palavra maior que a linha é partida. */
export function wrapText(text: string, maxWidth: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (widthOf(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && widthOf(line + char) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  return line ? [...lines, line] : lines;
}

/** O arquivo do comprovante, pronto para baixar ou compartilhar. */
export async function buildReceiptPdf(receipt: Receipt, personName?: string): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const document = await PDFDocument.create();
  const TEXTS = REGISTRATION_TEXTS.receipt;
  document.setTitle(`${TEXTS.pdfTitle} ${receipt.number}`);
  document.setLanguage("pt-BR");
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const mono = await document.embedFont(StandardFonts.CourierBold);
  const supported = new Set(regular.getCharacterSet());
  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const ink = rgb(0.1, 0.1, 0.12);
  const soft = rgb(0.35, 0.35, 0.4);

  let y = PAGE_HEIGHT - MARGIN;
  const write = (text: string, font: typeof regular, size: number, color = ink) => {
    for (const line of wrapText(printable(text, supported), PAGE_WIDTH - 2 * MARGIN, (part) => font.widthOfTextAtSize(part, size))) {
      y -= size * 1.35;
      page.drawText(line, { x: MARGIN, y, size, font, color });
    }
  };

  write(LOGIN_TEXTS.churchName, regular, 11, soft);
  y -= 8;
  write(TEXTS.pdfTitle, bold, 20);
  y -= 8;
  write(receipt.number, mono, 18);
  y -= 10;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 1, color: rgb(0.8, 0.8, 0.84) });
  for (const { label, value } of receiptLines(receipt, personName)) {
    y -= 12;
    write(label, regular, LABEL_SIZE, soft);
    write(value, bold, VALUE_SIZE);
  }
  const bytes = await document.save();
  return new File([new Uint8Array(bytes)], TEXTS.fileName(receipt.number), { type: "application/pdf" });
}

/** Salva o arquivo no aparelho. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // O download começa depois do clique: revogar na hora o cancelaria em alguns navegadores.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** O aparelho compartilha arquivos (Web Share)? */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  return navigator.canShare({ files: [new File([""], "a.pdf", { type: "application/pdf" })] });
}
