import type { RegistrationKind } from "@/lib/registrations/price-rule";

/** A página pública da turma ou do evento (T2P, INS-24). */
export const registrationPath = (kind: RegistrationKind, id: string): string => `/register/${kind}/${id}`;

/** O endereço inteiro, para copiar e enviar. */
export const registrationUrl = (kind: RegistrationKind, id: string, origin: string): string =>
  `${origin}${registrationPath(kind, id)}`;

/** As inscrições de quem está logado (T16). */
export const MY_REGISTRATIONS_PATH = "/my-registrations";
