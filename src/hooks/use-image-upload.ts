import { useEffect, useRef, useState } from "react";
import { requestGate, requestSessionCheck } from "@/lib/auth/session-check";
import { fileProblem, IMAGE_TEXTS, sizeProblem, type ImageKind, type ImageSize } from "@/lib/images/rules";
import { uploadImage } from "@/services/images/upload";

/** As medidas, lidas pelo navegador; `null` se ele não abre o arquivo. */
function measure(url: string): Promise<ImageSize | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/**
 * A escolha da imagem (PAD-EE-B): o que está fora do padrão é recusado antes do envio; o resto vai na
 * hora para a `entity-image`, e o formulário grava só o caminho. A que não for salva é apagada pelo servidor.
 */
export function useImageUpload(kind: ImageKind, onUploaded: (path: string) => void) {
  const [error, setError] = useState<string | null>(null);
  /** O arquivo sendo conferido ou enviado, para a prévia. */
  const [sendingUrl, setSendingUrl] = useState<string | null>(null);
  // O envio demora: o resultado vai para o formulário de agora, com o que foi digitado enquanto isso.
  const latest = useRef(onUploaded);
  latest.current = onUploaded;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Devolve o motivo da recusa, ou o caminho. */
  const send = async (file: File, url: string): Promise<string | null> => {
    const size = await measure(url);
    const problem = size ? sizeProblem(size) : IMAGE_TEXTS.type;
    if (problem) return problem;
    const result = await uploadImage(kind, file);
    if (result.kind === "gate") {
      requestGate(result.code);
      return null;
    }
    if (result.kind === "done") {
      if (mounted.current) latest.current(result.path);
      return null;
    }
    if (result.kind === "forbidden") requestSessionCheck();
    return result.message;
  };

  const choose = async (file: File) => {
    const problem = fileProblem(file);
    setError(problem);
    if (problem) return;
    const url = URL.createObjectURL(file);
    setSendingUrl(url);
    try {
      const refusal = await send(file, url);
      if (mounted.current) setError(refusal);
    } finally {
      URL.revokeObjectURL(url);
      if (mounted.current) setSendingUrl(null);
    }
  };

  return { choose, error, clearError: () => setError(null), sendingUrl, isSending: sendingUrl !== null };
}

export type ImageUpload = ReturnType<typeof useImageUpload>;
