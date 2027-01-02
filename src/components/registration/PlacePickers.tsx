import { FieldMessages } from "@/components/members/FieldMessages";
import { FIELD_BLOCK } from "@/components/members/member-form-ui";
import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { Label } from "@/components/ui/label";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import { useCellOptionsOfCouple, useCoupleOptions, type RegistrationOptionsSource } from "@/hooks/use-registration-options";
import { cellOptionLabel } from "@/lib/registration/labels";
import type { PickedOption } from "@/lib/registration/person-form";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { CellOption, CoupleOption } from "@/lib/registration/types";

// Os seletores de ministério (o casal G12) e da célula dele (INS-12), no formulário da inscrição e no
// filtro de Inscritos.

const TEXTS = REGISTRATION_TEXTS.person;

const coupleOption = (couple: CoupleOption) => ({ value: couple.g12_id, label: couple.name });
const cellOption = (cell: CellOption) => ({ value: cell.cell_id, label: cellOptionLabel(cell) });
const toOption = (picked: PickedOption | null) => picked && { value: picked.id, label: picked.label };
const toPicked = (option: { value: string; label: string } | null): PickedOption | null => option && { id: option.value, label: option.label };

interface PickerProps {
  id: string;
  label: string;
  value: PickedOption | null;
  onChange: (picked: PickedOption | null) => void;
  source: RegistrationOptionsSource;
  isRequired?: boolean;
  error?: string;
}

export function MinistryPicker({ id, label, value, onChange, source, isRequired = false, error }: PickerProps) {
  const search = useSelectSearch();
  const pagination = useOptionsPagination(useCoupleOptions({ source, search: search.term, enabled: search.isMenuOpen }), coupleOption);
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{label}</Label>
      <PaginatedSelect
        inputId={id}
        search={search}
        pagination={pagination}
        value={toOption(value)}
        onChange={(option) => onChange(toPicked(option))}
        placeholder={TEXTS.ministryPlaceholder}
        noResultsLabel={TEXTS.ministryNone}
        isClearable={!isRequired}
        aria-required={isRequired}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <FieldMessages id={id} error={error} />
    </div>
  );
}

interface CellPickerProps extends PickerProps {
  /** O casal G12 escolhido; sem ele, não há o que escolher. */
  ministryId: string | null;
  /** O que dizer enquanto falta o ministério. */
  needsMinistryHint: string;
}

export function CellPicker({ id, label, value, onChange, source, isRequired = false, error, ministryId, needsMinistryHint }: CellPickerProps) {
  const search = useSelectSearch();
  const query = useCellOptionsOfCouple({ source, search: search.term, enabled: search.isMenuOpen, g12Id: ministryId });
  const pagination = useOptionsPagination(query, cellOption);
  const hint = error || ministryId ? null : needsMinistryHint;
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{label}</Label>
      <PaginatedSelect
        // Outro ministério, outras células: a busca começa de novo.
        key={ministryId ?? "none"}
        inputId={id}
        search={search}
        pagination={pagination}
        value={toOption(value)}
        onChange={(option) => onChange(toPicked(option))}
        placeholder={TEXTS.cellPlaceholder}
        noResultsLabel={TEXTS.cellNone}
        isDisabled={!ministryId}
        isClearable={!isRequired}
        aria-required={isRequired}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
}
