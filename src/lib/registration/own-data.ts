// "Meus dados" na inscrição (INS-09): o próprio cadastro no formulário e só o que mudou de volta. Sem React.

import { cpfDisplayValue, mobileDisplayValue, maskCep } from "@/lib/masks";
import { changedMemberFields } from "@/lib/members/changes";
import type { MemberRow, MemberWrite } from "@/lib/members/fields";
import { realEmail, storedMemberValues } from "@/lib/members/form-values";
import { EMPTY_PERSON, type PersonFormValues } from "./person-form";

export function ownPersonValues(member: MemberRow): PersonFormValues {
  return {
    ...EMPTY_PERSON,
    name: member.name ?? "",
    gender: member.gender ?? "",
    birth_date: member.birth_date ?? "",
    cpf: cpfDisplayValue(member.cpf),
    mobile_whatsapp: mobileDisplayValue(member.mobile_whatsapp),
    email: realEmail(member.email) ?? "",
    phone: member.phone ?? "",
    zip_code: maskCep(member.zip_code ?? ""),
    street: member.street ?? "",
    number: member.number ?? "",
    complement: member.complement ?? "",
    neighborhood: member.neighborhood ?? "",
    city: member.city ?? "",
    state: member.state ?? "",
    // Só para a Revisão: o ministério do cadastro não muda por aqui.
    ministry: member.g12_name ? { id: "", label: member.g12_name } : null,
  };
}

/** O que mudou, com a regra do formulário de membro; vazio quando nada mudou. */
export function ownDataPatch(member: MemberRow, values: PersonFormValues): MemberWrite {
  const stored = storedMemberValues(member, null);
  const edited = {
    ...stored,
    name: values.name,
    gender: values.gender,
    birth_date: values.birth_date,
    cpf: values.cpf,
    mobile_whatsapp: values.mobile_whatsapp,
    email: values.email,
    phone: values.phone,
    zip_code: values.zip_code,
    street: values.street,
    number: values.number,
    complement: values.complement,
    neighborhood: values.neighborhood,
    city: values.city,
    state: values.state,
  };
  return changedMemberFields(stored, edited, { sensitiveVisible: member.sensitive_visible === true, canEditMinistry: false, includeRole: false });
}
