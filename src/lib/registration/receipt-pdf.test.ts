import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { receipt } from "@/test/registration-fixtures";
import { buildReceiptPdf, printable, wrapText } from "./receipt-pdf";

const readBytes = (file: File) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error("sem bytes")));
    reader.onerror = () => reject(reader.error ?? new Error("leitura"));
    reader.readAsArrayBuffer(file);
  });

describe("o comprovante em PDF", () => {
  it("gera um arquivo de uma página, com o número no nome", async () => {
    const file = await buildReceiptPdf(receipt({ person_name: "Łucja \u{1F600} São José" }));
    expect(file.name).toBe("comprovante-INS-2027-000123.pdf");
    expect(file.type).toBe("application/pdf");
    const document = await PDFDocument.load(await readBytes(file));
    expect(document.getPageCount()).toBe(1);
    expect(document.getTitle()).toBe("Comprovante de inscrição INS-2027-000123");
  });

  it("troca o que a fonte não escreve e quebra as linhas longas", () => {
    const supported = new Set([..."abcdeo ?"].map((char) => char.codePointAt(0) ?? 0));
    expect(printable("aé\nõ漢", supported)).toBe("ae o?");
    const width = (text: string) => text.length;
    expect(wrapText("aa bb cc", 5, width)).toEqual(["aa bb", "cc"]);
    expect(wrapText("aaaaaaa b", 3, width)).toEqual(["aaa", "aaa", "a b"]);
  });
});
