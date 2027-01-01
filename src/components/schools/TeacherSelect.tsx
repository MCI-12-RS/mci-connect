import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import { usePersonOptions } from "@/hooks/use-person-options";
import type { PersonRef } from "@/lib/schools/class-form";
import { toTeacherOption } from "@/lib/schools/person-options";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface TeacherSelectProps {
  inputId: string;
  /** A turma em edição: quem é aluno dela aparece desabilitado, com o motivo. */
  classId: string | null;
  value: readonly PersonRef[];
  onChange: (teachers: PersonRef[]) => void;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** Os professores da turma (T5, P5): membros ativos da igreja toda, com a busca no servidor. */
export function TeacherSelect({ classId, value, onChange, ...props }: TeacherSelectProps) {
  const search = useSelectSearch();
  const query = usePersonOptions({ purpose: "teacher", search: search.term, classId, enabled: search.isMenuOpen });
  const pagination = useOptionsPagination(query, toTeacherOption);
  return (
    <PaginatedSelect
      {...props}
      isMulti
      search={search}
      pagination={pagination}
      value={value.map((person) => ({ value: person.id, label: person.name }))}
      onChange={(options) => onChange(options.map((option) => ({ id: option.value, name: option.label })))}
      placeholder={SCHOOLS_TEXTS.classForm.teachersPlaceholder}
      noResultsLabel={SCHOOLS_TEXTS.classForm.noPeople}
      aria-required
    />
  );
}
