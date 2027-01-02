// Envio de imagem à Edge Function `entity-image` (PAD-EE-B, DT-EE-29). `fetch` direto, para ler o
// status e a mensagem do servidor sem depender do `FunctionsHttpError`.

import { supabase } from "@/integrations/supabase/client";
import { DELETION_TEXTS } from "@/lib/deletion/texts";
import { isGateCode, isJsonObject, type GateCode } from "@/lib/errors";
import { IMAGE_TEXTS, type ImageKind } from "@/lib/images/rules";

/** O arquivo pode ter 2 MB numa conexão de celular: mais tempo que o das outras gravações. */
export const IMAGE_UPLOAD_TIMEOUT_MS = 60_000;

export type ImageUploadResult =
  /** O caminho que a `save_school` e a `save_church_event` recebem. */
  | { kind: "done"; path: string }
  /** A senha precisa ser trocada ou a sessão acabou (E2.03). */
  | { kind: "gate"; code: GateCode }
  | { kind: "forbidden"; message: string }
  | { kind: "refused"; message: string };

const failed: ImageUploadResult = { kind: "refused", message: IMAGE_TEXTS.failed };

/** Lê a resposta da função. Fora do contrato ou 5xx: a mensagem genérica. */
export function parseImageResponse(status: number, body: unknown): ImageUploadResult {
  const data = isJsonObject(body) ? body : {};
  if (status === 200 && isJsonObject(data.image) && typeof data.image.path === "string") {
    return { kind: "done", path: data.image.path };
  }
  if (isGateCode(data.code)) return { kind: "gate", code: data.code };
  if (status === 403) return { kind: "forbidden", message: DELETION_TEXTS.permissionDenied };
  if ((status === 413 || status === 422) && typeof data.error === "string") return { kind: "refused", message: data.error };
  return failed;
}

export async function uploadImage(kind: ImageKind, file: Blob): Promise<ImageUploadResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_UPLOAD_TIMEOUT_MS);
  try {
    const { data } = await supabase.auth.getSession();
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/entity-image?kind=${kind}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": file.type,
      },
      body: file,
      signal: controller.signal,
    });
    return parseImageResponse(response.status, await response.json().catch((): null => null));
  } catch {
    return failed;
  } finally {
    clearTimeout(timer);
  }
}
