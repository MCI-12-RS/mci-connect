// A origem do cadastro (CON.01; GER-08, P6): os rótulos e as opções dos filtros. Sem React.

import { Constants, type Database } from "@/integrations/supabase/types";

export type RegistrationSource = Database["public"]["Enums"]["member_registration_source"];

/** Cada origem tem rótulo: a compilação falha se surgir uma nova sem texto. */
export const REGISTRATION_SOURCE_LABELS = {
  manual: "Cadastro manual",
  class_registration: "Inscrição em turma",
  event_registration: "Inscrição em evento",
  legacy_import: "Sistema antigo",
} as const satisfies Record<RegistrationSource, string>;

export const REGISTRATION_SOURCE_FIELD = "Origem do cadastro";

/** As origens na ordem do enum: o filtro de Membros. */
export const REGISTRATION_SOURCES: readonly RegistrationSource[] = Constants.public.Enums.member_registration_source;

/** As origens de quem está Em Consolidação: só a inscrição leva a essa etapa (GER-07). */
export const CONSOLIDATION_SOURCES = ["class_registration", "event_registration"] as const satisfies readonly RegistrationSource[];
export type ConsolidationSource = (typeof CONSOLIDATION_SOURCES)[number];

/** "Inscrição em turma · UV · 2027.1"; sem o nome, a turma ou o evento não existe mais ou a origem não tem um. */
export function registrationSourceText(source: RegistrationSource, name: string | null | undefined): string {
  return [REGISTRATION_SOURCE_LABELS[source], name?.trim()].filter(Boolean).join(" · ");
}
