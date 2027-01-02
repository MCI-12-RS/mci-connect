// As falhas de "Em Consolidação" (CON.01): a resposta da Edge Function no formato dos erros do banco e o
// que impede a exclusão. Sem React.

import { APP_ERROR_HINT, isJsonObject, PERMISSION_DENIED, type JsonObject } from "@/lib/errors";
import type { SchoolRefusal } from "@/lib/schools/errors";

/** Os erros técnicos da função: nada certo sobre a gravação. */
const TECHNICAL_CODES: ReadonlySet<string> = new Set(["server_error", "unauthenticated", "invalid_request"]);

/** O erro de uma RPC, como o PostgREST o devolve. */
interface DatabaseError {
  code: string;
  message: string;
  details?: string;
  hint?: string;
}

const appError = (body: JsonObject, code: string, message: string, sqlState: string): DatabaseError => ({
  code: sqlState,
  message,
  details: JSON.stringify({ code, field: body.field }),
  hint: APP_ERROR_HINT,
});

/**
 * A resposta `{ error, code, field }` da `consolidation-conclude` como o erro que uma RPC daria: a
 * mesma classificação (portão, permissão, recusa e queda) serve às duas. `null` para o que não tem um
 * código de regra: vale o erro original.
 */
export function concludeErrorFromBody(body: unknown): DatabaseError | null {
  if (!isJsonObject(body) || typeof body.code !== "string" || typeof body.error !== "string") return null;
  const { code, error: message } = body;
  if (TECHNICAL_CODES.has(code)) return null;
  if (code === "forbidden") return { code: PERMISSION_DENIED, message };
  if (code === "password_change_required" || code === "session_ended") return appError(body, code, message, PERMISSION_DENIED);
  return appError(body, code, message, "22023");
}

/** As turmas e os eventos que impedem a exclusão (`person_has_active_enrollment`); `null` em outra recusa. */
export function activeEnrollmentNames(refusal: SchoolRefusal): string[] | null {
  return refusal.code === "person_has_active_enrollment" ? refusal.names : null;
}
