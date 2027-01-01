import { SingleChoiceFilter } from "@/components/filters/SingleChoiceFilter";
import { SchoolSelect } from "@/components/schools/SchoolSelect";
import { Label } from "@/components/ui/label";
import { CLASS_STATUS_OPTIONS, type ClassFilters } from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.classes;
const SCHOOL_ID = "classes-filter-school";

interface ClassFilterFieldsProps {
  /** Opções lado a lado no `Sheet`; `Select` na linha dos filtros do computador (P52). */
  variant: "radio" | "select";
  value: ClassFilters;
  onChange: (filters: ClassFilters) => void;
  schoolName: (schoolId: string) => string;
  onSchoolPicked: (schoolId: string, name: string) => void;
}

/** Os filtros de Turmas (T4): a escola e a situação. */
export function ClassFilterFields({ variant, value, onChange, schoolName, onSchoolPicked }: ClassFilterFieldsProps) {
  return (
    <div className={variant === "select" ? "flex min-w-0 flex-1 items-end gap-3" : "space-y-6"}>
      <div className="min-w-0 flex-1 space-y-1">
        <Label htmlFor={SCHOOL_ID}>{TEXTS.school}</Label>
        <SchoolSelect
          inputId={SCHOOL_ID}
          value={value.school ? { id: value.school, name: schoolName(value.school) } : null}
          onChange={(school) => {
            if (school?.id) onSchoolPicked(school.id, school.name ?? "");
            onChange({ ...value, school: school?.id ?? null });
          }}
          placeholder={TEXTS.schoolPlaceholder}
          isClearable
        />
      </div>
      <div className={variant === "select" ? "w-44 shrink-0" : undefined}>
        <SingleChoiceFilter
          legend={TEXTS.status}
          options={CLASS_STATUS_OPTIONS}
          value={value.status}
          onChange={(status) => onChange({ ...value, status })}
          variant={variant}
          layout="stacked"
          allLabel={TEXTS.statusAll}
        />
      </div>
    </div>
  );
}
