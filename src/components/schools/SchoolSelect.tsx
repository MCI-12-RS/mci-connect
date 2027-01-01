import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import { useSchoolOptions, type SchoolOptionRow } from "@/hooks/use-schools";
import type { SelectOption } from "@/lib/selectors";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const toOption = (school: SchoolOptionRow): SelectOption => ({ value: school.id ?? "", label: school.name ?? "" });

interface CommonProps {
  inputId: string;
  placeholder: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

interface SchoolSelectProps extends CommonProps {
  value: { id: string; name: string } | null;
  /** A escola escolhida, com a quantidade de aulas; `null` ao limpar. */
  onChange: (school: SchoolOptionRow | null) => void;
  activeOnly?: boolean;
  isClearable?: boolean;
  noResultsLabel?: string;
  /** Como cada escola aparece (a já concluída desabilitada, na certificação). */
  option?: (school: SchoolOptionRow) => SelectOption;
  "aria-required"?: boolean;
}

/** Seletor de uma escola, com a busca no servidor (a escola da turma e o filtro de Turmas). */
export function SchoolSelect({ value, onChange, activeOnly = false, noResultsLabel, option = toOption, ...props }: SchoolSelectProps) {
  const search = useSelectSearch();
  const query = useSchoolOptions({ search: search.term, enabled: search.isMenuOpen, activeOnly });
  const pagination = useOptionsPagination(query, option);
  return (
    <PaginatedSelect
      {...props}
      search={search}
      pagination={pagination}
      value={value ? { value: value.id, label: value.name } : null}
      onChange={(chosen) => {
        const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
        onChange(chosen ? (rows.find((school) => school.id === chosen.value) ?? null) : null);
      }}
      noResultsLabel={noResultsLabel ?? SCHOOLS_TEXTS.schoolForm.noSchools}
    />
  );
}

interface SchoolMultiSelectProps extends CommonProps {
  value: readonly { id: string; name: string }[];
  onChange: (schools: { id: string; name: string }[]) => void;
  /** A própria escola, que não é pré-requisito dela mesma. */
  excludeId: string | null;
}

/** Os pré-requisitos da escola (T3). */
export function SchoolMultiSelect({ value, onChange, excludeId, ...props }: SchoolMultiSelectProps) {
  const search = useSelectSearch();
  const query = useSchoolOptions({ search: search.term, enabled: search.isMenuOpen, excludeId });
  const pagination = useOptionsPagination(query, toOption);
  return (
    <PaginatedSelect
      {...props}
      isMulti
      search={search}
      pagination={pagination}
      value={value.map((school) => ({ value: school.id, label: school.name }))}
      onChange={(options) => onChange(options.map((option) => ({ id: option.value, name: option.label })))}
      noResultsLabel={SCHOOLS_TEXTS.schoolForm.noSchools}
    />
  );
}
