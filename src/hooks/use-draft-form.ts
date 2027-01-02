import { useEffect, useRef, useState } from "react";

type Errors<Field extends string> = Partial<Record<Field, string>>;

interface DraftFormOptions<Values, Field extends string> {
  opening: Values;
  /** Todos os erros de uma vez (P22). */
  validate: (values: Values) => Errors<Field>;
  /** Os campos na ordem da tela. */
  fields: readonly Field[];
  /** O id do controle de cada campo, para levar o foco. */
  fieldId: (field: Field) => string;
}

/**
 * O rascunho de um formulário com listas e objetos (a escola e a turma, ESC.02), com a conferência do
 * P22: ao salvar, todos os erros de uma vez e o foco no primeiro (e, a cada nova tentativa, no
 * seguinte); ao editar, o erro que ficou certo sai e nenhum novo entra; a recusa do servidor entra no
 * campo e sai quando ele muda.
 */
export function useDraftForm<Values, Field extends string>({ opening, validate, fields, fieldId }: DraftFormOptions<Values, Field>) {
  const [values, setValues] = useState(opening);
  const [errors, setErrors] = useState<Errors<Field>>({});
  const fromServer = useRef(new Set<Field>());
  const lastFocused = useRef<Field | null>(null);
  const pendingFocus = useRef<Field | null>(null);

  // O foco depois do render: o campo já tem o erro ligado a ele, para o leitor de tela ler junto.
  useEffect(() => {
    if (!pendingFocus.current) return;
    document.getElementById(fieldId(pendingFocus.current))?.focus();
    pendingFocus.current = null;
  });

  /** `field`: o que a pessoa mudou; a recusa do servidor nele sai. */
  const update = (changes: Partial<Values>, field: Field | readonly Field[]) => {
    const changed = new Set<Field>(typeof field === "string" ? [field] : field);
    const next = { ...values, ...changes };
    setValues(next);
    const fresh = validate(next);
    setErrors((current) => {
      const kept: Errors<Field> = {};
      for (const shown of fields) {
        if (!current[shown]) continue;
        if (fromServer.current.has(shown)) {
          if (changed.has(shown)) fromServer.current.delete(shown);
          else kept[shown] = current[shown];
        } else if (fresh[shown]) kept[shown] = fresh[shown];
      }
      return kept;
    });
  };

  /** Confere tudo; com erro, leva o foco e devolve `false`. */
  const check = (): boolean => {
    const found = validate(values);
    fromServer.current.clear();
    setErrors(found);
    const wrong = fields.filter((field) => found[field]);
    if (wrong.length === 0) return true;
    const index = lastFocused.current ? wrong.indexOf(lastFocused.current) : -1;
    const next = wrong[(index + 1) % wrong.length];
    lastFocused.current = next;
    pendingFocus.current = next;
    return false;
  };

  const showServerError = (field: Field, message: string) => {
    fromServer.current.add(field);
    setErrors((current) => {
      const next = { ...current };
      next[field] = message;
      return next;
    });
    lastFocused.current = field;
    pendingFocus.current = field;
  };

  return { values, errors, errorCount: Object.keys(errors).length, update, check, showServerError };
}
