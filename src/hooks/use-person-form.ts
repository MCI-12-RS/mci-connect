import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { handleGateError } from "@/lib/auth/session-check";
import { useDraftForm } from "@/hooks/use-draft-form";
import { isJsonObject } from "@/lib/errors";
import { isValidCpf, normalizeDigits } from "@/lib/members/identifiers";
import {
  EMPTY_PERSON,
  PERSON_FIELDS,
  personPayload,
  refusalMessage,
  refusedPersonFields,
  validatePerson,
  type PersonErrors,
  type PersonField,
  type PersonFormMode,
  type PersonFormValues,
  type PersonPayload,
} from "@/lib/registration/person-form";

interface CpfLookup {
  cpf: string;
  status: "checking" | "new" | "registered" | "refused";
  message: string | null;
}

interface PersonFormOptions {
  mode: PersonFormMode;
  /** O "hoje" do servidor, para o limite da data de nascimento. */
  today: string;
  /** Os valores ao abrir. Em "Meus dados", o que está gravado. */
  initial?: PersonFormValues;
  /** Diferente em cada formulário da mesma página. */
  idPrefix?: string;
}

export interface PersonForm {
  mode: PersonFormMode;
  today: string;
  values: PersonFormValues;
  errors: PersonErrors;
  errorCount: number;
  update: (changes: Partial<PersonFormValues>, field: PersonField) => void;
  /** Confere tudo; com erro, leva o foco ao primeiro e devolve `false` (P22). */
  check: () => boolean;
  /** Põe a recusa do servidor nos campos dela. `false`: nenhum campo desta tela. */
  showRefusal: (refusal: { code: string; message: string; fields: string[] }) => boolean;
  fieldId: (field: PersonField | "zip_code" | "street" | "number" | "complement" | "neighborhood" | "city" | "state" | "guest" | "has_cell") => string;
  /** "Outra pessoa": confere o CPF ao sair do campo, uma vez por CPF (INS-11). */
  checkCpf: () => void;
  checkingCpf: boolean;
  /** O CPF já tem cadastro: a inscrição vai para ele, e ministério e célula não são pedidos. */
  existingPerson: boolean;
  payload: () => PersonPayload;
}

/** O formulário da pessoa da inscrição (T14): "Primeira vez", "Outra pessoa" e "Meus dados". */
export function usePersonForm({ mode, today, initial = EMPTY_PERSON, idPrefix = "person" }: PersonFormOptions): PersonForm {
  const [lookup, setLookup] = useState<CpfLookup | null>(null);
  const lookupRef = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const lookupFor = (values: PersonFormValues) => (lookup && lookup.cpf === normalizeDigits(values.cpf) ? lookup : null);
  const fieldId = (field: string) => `${idPrefix}-${field}`;
  const draft = useDraftForm<PersonFormValues, PersonField>({
    opening: initial,
    fields: PERSON_FIELDS,
    fieldId,
    validate: (values) => {
      const found = lookupFor(values);
      const errors = validatePerson(values, { mode, today, existingPerson: found?.status === "registered", stored: initial });
      if (!errors.cpf && found?.status === "refused" && found.message) errors.cpf = found.message;
      return errors;
    },
  });

  const current = lookupFor(draft.values);
  // O próprio CPF e o indisponível aparecem ao sair do campo, sem levar o foco.
  const errors: PersonErrors =
    !draft.errors.cpf && current?.status === "refused" && current.message ? { ...draft.errors, cpf: current.message } : draft.errors;

  const checkCpf = () => {
    const cpf = normalizeDigits(draft.values.cpf);
    if (mode !== "other" || !cpf || !isValidCpf(cpf) || lookupRef.current === cpf) return;
    lookupRef.current = cpf;
    setLookup({ cpf, status: "checking", message: null });
    const settle = (next: CpfLookup | null) => {
      // Só a resposta do CPF que está no campo vale; sem resposta, o envio confere de novo.
      if (!mounted.current || lookupRef.current !== cpf) return;
      if (!next) lookupRef.current = null;
      setLookup(next);
    };
    void supabase.rpc("registration_cpf_check", { _cpf: cpf }).then(({ data, error }) => {
      if (error || !isJsonObject(data)) {
        if (error) handleGateError(error);
        return settle(null);
      }
      const message = typeof data.message === "string" ? data.message : null;
      switch (data.result) {
        case "registered":
          return settle({ cpf, status: "registered", message });
        case "own_cpf":
        case "unavailable":
        case "invalid":
          return settle({ cpf, status: "refused", message });
        case "new":
          return settle({ cpf, status: "new", message: null });
        default:
          return settle(null);
      }
    });
  };

  const showRefusal: PersonForm["showRefusal"] = (refusal) => {
    const fields = refusedPersonFields(refusal.fields);
    // De trás para a frente: o foco fica no primeiro campo.
    for (const field of [...fields].reverse()) draft.showServerError(field, refusalMessage(refusal, field, fields.length));
    return fields.length > 0;
  };

  const existingPerson = current?.status === "registered";
  return {
    mode,
    today,
    values: draft.values,
    errors,
    errorCount: Object.keys(errors).length,
    update: draft.update,
    check: draft.check,
    showRefusal,
    fieldId,
    checkCpf,
    checkingCpf: current?.status === "checking",
    existingPerson,
    payload: () => personPayload(draft.values, { existingPerson }),
  };
}
