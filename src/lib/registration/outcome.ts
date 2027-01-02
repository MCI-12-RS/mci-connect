// As respostas da inscrição, com e sem login, numa forma só (DT-EE-18). Sem React.

import { gateCode, isJsonObject, parseAppError, PERMISSION_DENIED, type JsonObject } from "@/lib/errors";

export type RegistrationFailure =
  /** Uma regra: no campo, se houver, ou o motivo em texto. */
  | { kind: "refused"; code: string; message: string; fields: string[] }
  | { kind: "locked"; minutes: number }
  /** A credencial venceu: identificar de novo. */
  | { kind: "session_expired" }
  /** O Turnstile recusou (ou o token já foi usado). */
  | { kind: "challenge_failed" }
  | { kind: "not_found" }
  /** O portão da senha já foi avisado e leva à troca ou ao login. */
  | { kind: "gate" }
  /** Perdeu a permissão com a tela aberta. */
  | { kind: "forbidden" }
  /** Rede, tempo-limite, 5xx e resposta fora do contrato: nada foi perdido. */
  | { kind: "try_again" };

export type RegistrationOutcome<T> = { kind: "ok"; data: T } | RegistrationFailure;

export const TRY_AGAIN: RegistrationFailure = { kind: "try_again" };

const string = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

function minutesOf(value: unknown): number {
  return typeof value === "number" && value > 0 ? Math.ceil(value) : 1;
}

/** Os campos da recusa: `fields`, ou o `field` único. */
function refusedFields(body: JsonObject): string[] {
  const list = Array.isArray(body.fields) ? body.fields.filter((item): item is string => typeof item === "string") : [];
  const single = string(body.field);
  return list.length > 0 ? list : single ? [single] : [];
}

function refusal(body: JsonObject, fallbackCode: string): RegistrationFailure {
  const message = string(body.message);
  if (!message) return TRY_AGAIN;
  return { kind: "refused", code: string(body.code) ?? fallbackCode, message, fields: refusedFields(body) };
}

/** A resposta da `registration-public`, pelo status e pelo corpo. */
export function readPublicResponse<T>(status: number, body: unknown, read: (body: JsonObject) => T | null): RegistrationOutcome<T> {
  if (!isJsonObject(body)) return TRY_AGAIN;
  switch (status) {
    case 200: {
      const data = body.result === "ok" ? read(body) : null;
      return data === null ? TRY_AGAIN : { kind: "ok", data };
    }
    case 400:
      return body.result === "invalid" ? refusal(body, "invalid") : TRY_AGAIN;
    case 401:
      return body.result === "session_expired" ? { kind: "session_expired" } : TRY_AGAIN;
    case 403:
      return { kind: "challenge_failed" };
    case 404:
      return body.result === "not_found" ? { kind: "not_found" } : TRY_AGAIN;
    case 422:
      return refusal(body, "refused");
    case 429:
      return { kind: "locked", minutes: minutesOf(body.retry_after_minutes) };
    default:
      return TRY_AGAIN;
  }
}

/** O erro de uma RPC de inscrição, com login. */
export function failureFromError(error: unknown): RegistrationFailure {
  if (gateCode(error)) return { kind: "gate" };
  const app = parseAppError(error);
  if (!app) return isJsonObject(error) && error.code === PERMISSION_DENIED ? { kind: "forbidden" } : TRY_AGAIN;
  if (app.code === "class_not_found" || app.code === "event_not_found") return { kind: "not_found" };
  return { kind: "refused", code: app.code, message: app.message, fields: refusedFields(app.detail) };
}

/** O JSON da `registration_submit`: criada, recusada ou bloqueada. */
export function readSubmitResult<T>(value: unknown, read: (body: JsonObject) => T | null): RegistrationOutcome<T> {
  if (!isJsonObject(value)) return TRY_AGAIN;
  if (value.result === "refused") return refusal(value, "refused");
  if (value.result === "locked") return { kind: "locked", minutes: minutesOf(value.retry_after_minutes) };
  const data = value.result === "ok" ? read(value) : null;
  return data === null ? TRY_AGAIN : { kind: "ok", data };
}
