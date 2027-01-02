import type { Page } from "@playwright/test";

// Imagens feitas no próprio navegador do teste, no tamanho pedido.

export const PNG_BUCKET = "public-images";

export async function pngFile(page: Page, width: number, height: number) {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#1d4ed8";
        context.fillRect(0, 0, w, h);
      }
      return canvas.toDataURL("image/png").split(",")[1] ?? "";
    },
    [width, height] as const,
  );
  return { name: `arte-${width}x${height}.png`, mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}
