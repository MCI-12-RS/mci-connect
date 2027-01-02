// Os endereços da inscrição (INS.03, T2P e T14). Nenhum dado da pessoa vai para a URL (PAD-EE-G). Sem React.

import { oneOf, setParam } from "@/lib/filters/url";
import { REGISTRATION_TEXTS } from "./texts";
import type { RegistrationKind, RegistrationStatus } from "./types";

/**
 * O passo na URL; sem ele, a página da turma ou do evento.
 * - Sem login: `identify` (ou `check`, "Consultar inscrição"), `person` e `review`.
 * - Com login: `who`, `data` e `review`. `check` consulta por CPF e data, também com login.
 * - `done`: a situação ou o comprovante, no fim.
 */
export const REGISTRATION_STEPS = ["identify", "check", "person", "who", "data", "review", "done"] as const;
export type RegistrationStep = (typeof REGISTRATION_STEPS)[number];

/** Para quem é a inscrição, com login. */
export type RegistrationAudience = "me" | "other";

export const MY_REGISTRATIONS_PATH = "/my-registrations";

export interface RegistrationLocation {
  step?: RegistrationStep | null;
  who?: RegistrationAudience | null;
}

export function registrationSearch({ step, who }: RegistrationLocation): string {
  const params = new URLSearchParams();
  if (step) params.set("step", step);
  if (who) params.set("who", who);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** "/register/class/…": a página pública, ou um passo dela. */
export function registrationPath(kind: RegistrationKind, id: string, location: RegistrationLocation = {}): string {
  return `/register/${kind}/${id}${registrationSearch(location)}`;
}

/** O endereço inteiro da página, para copiar e enviar. */
export const registrationUrl = (kind: RegistrationKind, id: string, origin: string): string => `${origin}${registrationPath(kind, id)}`;

/** O passo e o "para quem" da URL; valores desconhecidos não valem. */
export function readRegistrationLocation(params: URLSearchParams): { step: RegistrationStep | null; who: RegistrationAudience | null } {
  const who = params.get("who");
  return {
    step: REGISTRATION_STEPS.find((step) => step === params.get("step")) ?? null,
    who: who === "me" || who === "other" ? who : null,
  };
}

/** O passo foi aberto por dentro do site: o "Voltar" usa o histórico, e não a página anterior calculada. */
export const FLOW_STATE = { registrationFlow: true };

export const cameFromFlow = (state: unknown): boolean =>
  typeof state === "object" && state !== null && "registrationFlow" in state && state.registrationFlow === true;

/** O passo anterior de quem chegou por link; `null` é a página da turma ou do evento. */
export function previousStep(step: RegistrationStep, signedIn: boolean): RegistrationStep | null {
  if (step === "person") return "identify";
  if (step === "data") return "who";
  return step === "review" ? (signedIn ? "data" : "person") : null;
}

// --- O filtro de Minhas inscrições (T16) ---

export const REGISTRATION_STATUSES: readonly RegistrationStatus[] = ["pending_payment", "confirmed", "expired", "cancelled"];
const isStatus = oneOf<RegistrationStatus>(REGISTRATION_STATUSES);

export const REGISTRATION_STATUS_OPTIONS: readonly { value: RegistrationStatus; label: string }[] = REGISTRATION_STATUSES.map((value) => ({
  value,
  label: REGISTRATION_TEXTS.badges[value],
}));

/** A Situação na URL; um valor desconhecido vale como "Todas". */
export function readStatusFilter(params: URLSearchParams): RegistrationStatus | null {
  const raw = params.get("status") ?? "";
  return isStatus(raw) ? raw : null;
}

/** Troca a Situação e volta para a página 1. */
export function writeStatusFilter(params: URLSearchParams, status: RegistrationStatus | null): URLSearchParams {
  const next = new URLSearchParams(params);
  setParam(next, "status", status);
  next.delete("page");
  return next;
}
