// A Edge Function `registration-public` (INS.02, DT-EE-18): o único caminho da inscrição sem login. Só com a
// chave pública, por `fetch`, como a `sign-in`. CPF, nascimento e a credencial vão no corpo e no cabeçalho,
// nunca na URL nem em log.

import type { JsonObject } from "@/lib/errors";
import { readPublicResponse, TRY_AGAIN, type RegistrationOutcome } from "@/lib/registration/outcome";
import type { PersonPayload } from "@/lib/registration/person-form";
import {
  parseCells,
  parseCouples,
  parseReason,
  parseReceipt,
  parseRegistrationPage,
  parseSituation,
  type CellOption,
  type CoupleOption,
  type Receipt,
  type RegistrationKind,
  type RegistrationPage,
  type RegistrationReason,
  type RegistrationSituation,
} from "@/lib/registration/types";

export const REGISTRATION_TIMEOUT_MS = 20_000;

export interface RegistrationTarget {
  kind: RegistrationKind;
  id: string;
}

export interface PublicIdentity {
  cpf: string;
  /** "aaaa-mm-dd". */
  birthDate: string;
}

export interface IdentifyResult {
  token: string;
  /** Já tem cadastro; sem inscrição, só o primeiro nome aparece. */
  known: boolean;
  firstName: string | null;
  registration: RegistrationSituation | null;
  /** O que impede a inscrição desta pessoa (INS-02). */
  blocked: RegistrationReason | null;
}

export interface PublicStatus {
  firstName: string | null;
  registration: RegistrationSituation | null;
  receipt: Receipt | null;
}

export interface PublicSubmitResult {
  firstName: string | null;
  registration: RegistrationSituation;
}

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

async function call<T>(body: JsonObject, read: (answer: JsonObject) => T | null, credential?: string): Promise<RegistrationOutcome<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REGISTRATION_TIMEOUT_MS);
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/registration-public`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        ...(credential ? { "X-Registration-Token": credential } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const answer: unknown = await response.json();
    return readPublicResponse(response.status, answer, read);
  } catch {
    return TRY_AGAIN;
  } finally {
    clearTimeout(timer);
  }
}

export const fetchPublicPage = (target: RegistrationTarget): Promise<RegistrationOutcome<RegistrationPage>> =>
  call({ action: "page", ...target }, (answer) => parseRegistrationPage(answer.page));

export const identifyPublic = (
  target: RegistrationTarget,
  { cpf, birthDate }: PublicIdentity,
  challengeToken: string,
): Promise<RegistrationOutcome<IdentifyResult>> =>
  call({ action: "identify", ...target, cpf, birth_date: birthDate, turnstile_token: challengeToken }, (answer) => {
    const token = text(answer.token);
    if (!token) return null;
    return {
      token,
      known: answer.known === true,
      firstName: text(answer.first_name),
      registration: parseSituation(answer.registration),
      blocked: parseReason(answer.blocked),
    };
  });

/** A situação pela credencial, ao recarregar: não conta nos limites da identificação. */
export const fetchPublicStatus = (target: RegistrationTarget, credential: string): Promise<RegistrationOutcome<PublicStatus>> =>
  call(
    { action: "status", ...target },
    (answer) => ({
      firstName: text(answer.first_name),
      registration: parseSituation(answer.registration),
      receipt: parseReceipt(answer.receipt),
    }),
    credential,
  );

export interface PublicSubmitRequest {
  /** Um por tentativa de inscrição: reenviar não cria outra (INS-14). */
  registrationId: string;
  /** Nulo quando a pessoa já tem cadastro. */
  person: PersonPayload | null;
  consentVersion: string;
  challengeToken: string;
}

export const submitPublic = (
  target: RegistrationTarget,
  { registrationId, person, consentVersion, challengeToken }: PublicSubmitRequest,
  credential: string,
): Promise<RegistrationOutcome<PublicSubmitResult>> =>
  call(
    {
      action: "submit",
      ...target,
      registration_id: registrationId,
      person,
      consent_version: consentVersion,
      turnstile_token: challengeToken,
    },
    (answer) => {
      const registration = parseSituation(answer.registration);
      return registration ? { firstName: text(answer.first_name), registration } : null;
    },
    credential,
  );

interface OptionsPage {
  patterns: string[];
  limit: number;
  offset: number;
}

export const fetchPublicCouples = (page: OptionsPage, credential: string): Promise<RegistrationOutcome<CoupleOption[]>> =>
  call({ action: "options", what: "couples", ...page }, (answer) => parseCouples(answer.items), credential);

export const fetchPublicCells = (g12Id: string, page: OptionsPage, credential: string): Promise<RegistrationOutcome<CellOption[]>> =>
  call({ action: "options", what: "cells", g12_id: g12Id, ...page }, (answer) => parseCells(answer.items), credential);
