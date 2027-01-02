import { useId, useState } from "react";
import { MultiChoiceFilter } from "@/components/filters/MultiChoiceFilter";
import { Button } from "@/components/ui/button";
import { CellPicker, MinistryPicker } from "@/components/registration/PlacePickers";
import { ENROLLMENT_STEP_OPTIONS, type RegistrantFilters } from "@/lib/registrants/filters";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";
import { REGISTRATION_STATUS_OPTIONS } from "@/lib/registration/paths";
import type { PickedOption } from "@/lib/registration/person-form";
import type { RegistrationKind } from "@/lib/registration/types";

const TEXTS = REGISTRANTS_TEXTS.filters;

interface RegistrantFilterFieldsProps {
  kind: RegistrationKind;
  isManager: boolean;
  /** Caixas à vista no `Sheet` ou em `Popover` no painel (P51). */
  variant: "checkboxes" | "popover";
  value: RegistrantFilters;
  onChange: (value: RegistrantFilters) => void;
  cellLabel: string | null;
  onCellPicked: (cell: PickedOption | null) => void;
}

/** Os filtros de Inscritos (T17). O professor filtra só pelo que vê: o estado e a matrícula (ESC-16). */
export function RegistrantFilterFields({ kind, isManager, variant, value, onChange, cellLabel, onCellPicked }: RegistrantFilterFieldsProps) {
  const id = useId();
  const [ministry, setMinistry] = useState<PickedOption | null>(null);
  const pickCell = (cell: PickedOption | null) => {
    onCellPicked(cell);
    onChange({ ...value, cellId: cell?.id ?? null });
  };
  return (
    <>
      <MultiChoiceFilter
        legend={TEXTS.status}
        options={REGISTRATION_STATUS_OPTIONS}
        values={value.statuses}
        onChange={(statuses) => onChange({ ...value, statuses })}
        variant={variant}
      />
      {kind === "class" && (
        <MultiChoiceFilter
          legend={TEXTS.step}
          options={ENROLLMENT_STEP_OPTIONS}
          values={value.steps}
          onChange={(steps) => onChange({ ...value, steps })}
          variant={variant}
        />
      )}
      {isManager && (
        <>
          <MinistryPicker
            id={`${id}-ministry`}
            label={TEXTS.ministry}
            value={ministry}
            onChange={(next) => {
              setMinistry(next);
              if (value.cellId) pickCell(null);
            }}
            source={{ kind: "session" }}
          />
          <CellPicker
            id={`${id}-cell`}
            label={TEXTS.cell}
            value={value.cellId ? { id: value.cellId, label: cellLabel ?? TEXTS.unknownCell } : null}
            onChange={pickCell}
            source={{ kind: "session" }}
            ministryId={ministry?.id ?? null}
            needsMinistryHint={TEXTS.cellHint}
          />
          {/* Num link, só se sabe a célula: sem o ministério, o seletor fica desabilitado. */}
          {value.cellId && !ministry && (
            <Button
              type="button"
              variant="outline"
              className="h-11 lg:h-10"
              onClick={() => {
                // O botão some: o foco segue para o seletor ao lado.
                document.getElementById(`${id}-ministry`)?.focus();
                pickCell(null);
              }}
            >
              {TEXTS.clearCell}
            </Button>
          )}
        </>
      )}
    </>
  );
}
