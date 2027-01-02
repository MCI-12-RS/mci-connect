// A imagem de escola e de evento (PAD-EE-B, ESC-40, EVT-04): as regras conferidas antes do envio. Sem
// React. O servidor (`entity-image`) confere de novo, com as mesmas mensagens.

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const IMAGE_MAX_BYTES = 2_097_152;
const MIN_WIDTH = 1280;
const MIN_HEIGHT = 720;
const MAX_SIDE = 8192;
const RATIO = 16 / 9;
const RATIO_TOLERANCE = 0.01;

/** Para qual cadastro a imagem é enviada. */
export type ImageKind = "school" | "event";

export const IMAGE_TEXTS = {
  hint: "Opcional. JPEG, PNG ou WebP, na proporção 16:9 (mínimo 1280×720), até 2 MB.",
  choose: "Escolher imagem",
  replace: "Trocar imagem",
  remove: "Remover imagem",
  previewAlt: "Prévia da imagem escolhida",
  sending: "Enviando a imagem…",
  tooLarge: "A imagem pode ter no máximo 2 MB.",
  type: "Não foi possível ler a imagem. Envie um arquivo JPEG, PNG ou WebP, sem animação.",
  failed: "Não foi possível enviar a imagem. Verifique a conexão e tente de novo.",
} as const;

export interface ImageSize {
  width: number;
  height: number;
}

/** O que se sabe do arquivo antes de abri-lo; `null`: pode seguir. */
export function fileProblem({ type, size }: { type: string; size: number }): string | null {
  if (!IMAGE_TYPES.some((accepted) => accepted === type)) return IMAGE_TEXTS.type;
  return size > IMAGE_MAX_BYTES ? IMAGE_TEXTS.tooLarge : null;
}

/** As medidas: 16:9 com 1% de tolerância, no mínimo 1280×720; a recusa diz as da imagem. */
export function sizeProblem({ width, height }: ImageSize): string | null {
  let rule: string | null = null;
  if (Math.abs(width / height / RATIO - 1) > RATIO_TOLERANCE) rule = "A imagem precisa ter proporção 16:9.";
  else if (width < MIN_WIDTH || height < MIN_HEIGHT) rule = `A imagem precisa ter no mínimo ${MIN_WIDTH}×${MIN_HEIGHT}.`;
  else if (Math.max(width, height) > MAX_SIDE) rule = `A imagem pode ter no máximo ${MAX_SIDE} pontos de lado.`;
  return rule && `${rule} A sua tem ${width}×${height}.`;
}

/** O endereço público de uma imagem enviada. */
export const publicImageUrl = (path: string): string =>
  `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/public-images/${path}`;
