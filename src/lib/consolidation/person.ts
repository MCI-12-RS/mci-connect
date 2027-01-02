// A pessoa Em Consolidação (CON.01, INS-22): a linha da lista, o cadastro para editar e a conversão dele
// para o formulário de membro. Sem React.

import type { Database } from "@/integrations/supabase/types";
import { maskMobileOnBlur } from "@/lib/masks";
import type { MemberRow } from "@/lib/members/fields";
import { CONSOLIDATION_TEXTS as TEXTS } from "./texts";

type Functions = Database["public"]["Functions"];
type ListRow = Functions["consolidation_list"]["Returns"][number];
type PersonRow = Functions["consolidation_person"]["Returns"][number];

/** O gerador de tipos não marca as colunas que as RPCs devolvem nulas. */
type Nullable<Row, Filled extends keyof Row> = Pick<Row, Filled> & { [Key in Exclude<keyof Row, Filled>]: Row[Key] | null };

export type ConsolidationRow = Nullable<ListRow, "member_id" | "registration_source">;

/** O celular, o e-mail, o bairro e a cidade vêm sempre; o CPF, o telefone e a rua, só com `sensitive_visible`. */
export type ConsolidationPerson = Nullable<PersonRow, "member_id" | "registration_source" | "sensitive_visible">;

export const consolidationName = (person: { name: string | null }): string => person.name?.trim() || TEXTS.unnamed;

/** O celular com a máscara ou, sem ele, o e-mail (INS-22). */
export function consolidationContact(person: { mobile_whatsapp: string | null; email: string | null }): string {
  return maskMobileOnBlur(person.mobile_whatsapp ?? "") || person.email || TEXTS.noContact;
}

/**
 * A pessoa como o formulário de membro a lê. Sem líder, cônjuge, conta nem função: quem está Em
 * Consolidação não tem nenhum deles (GER-07).
 */
export function toMemberFormRow(person: ConsolidationPerson): MemberRow {
  return {
    id: person.member_id,
    name: person.name ?? "",
    gender: person.gender ?? "",
    birth_date: person.birth_date,
    mobile_whatsapp: person.mobile_whatsapp,
    email: person.email,
    cpf: person.cpf,
    phone: person.phone,
    street: person.street,
    number: person.number,
    complement: person.complement,
    zip_code: person.zip_code,
    neighborhood: person.neighborhood,
    city: person.city,
    state: person.state,
    instagram: person.instagram,
    notes: person.notes,
    sensitive_visible: person.sensitive_visible,
    avatar_url: null,
    is_pastor: false,
    has_leadership: false,
    leader_id: null,
    leader_name: null,
    spouse_id: null,
    spouse_name: null,
    is_baptized: false,
    baptism_date: null,
    is_active: true,
    g12_level: null,
    g12_name: null,
    total_disciples: 0,
    total_cells: 0,
    auth_user_id: null,
  };
}
