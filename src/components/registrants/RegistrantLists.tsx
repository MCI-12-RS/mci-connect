import type { ReactNode } from "react";
import { Ban, CheckCircle2, CircleSlash, Trash2 } from "lucide-react";
import { ActionsCell, ActionsHead } from "@/components/ActionsColumn";
import { InConsolidationBadge } from "@/components/consolidation/ConsolidationBadges";
import { EnrollmentStepBadge, FreeOfChargeBadge, RegistrationStatusBadge } from "@/components/registration/RegistrationBadges";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  amountLine,
  awaitsEnrollment,
  isActive,
  registrantNameId,
  type Registrant,
  type RegistrantAction,
  type RegistrantDetails,
} from "@/lib/registrants/registrant";
import { REGISTRANTS_TEXTS as TEXTS } from "@/lib/registrants/texts";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const ROW = TEXTS.row;
const COLUMNS = TEXTS.columns;

export interface RegistrantListProps {
  rows: readonly Registrant[];
  refreshing: boolean;
  /** As caixas de seleção: no celular, só no modo de seleção; na tabela, sempre que há o que aprovar. */
  selecting: boolean;
  selected: ReadonlyMap<string, string>;
  onSelect: (registrant: Registrant, checked: boolean) => void;
  actionsOf: (registrant: Registrant) => readonly RegistrantAction[];
  onAction: (action: RegistrantAction, registrant: Registrant, opener: HTMLElement | null) => void;
}

const ACTIONS: Record<RegistrantAction, Pick<RowAction, "label" | "icon">> = {
  approve: { label: TEXTS.approve.action, icon: CheckCircle2 },
  refuse: { label: TEXTS.refuse.action, icon: Ban },
  cancel: { label: TEXTS.cancel.action, icon: CircleSlash },
};

const menuOf = (registrant: Registrant, actions: readonly RegistrantAction[], onAction: RegistrantListProps["onAction"]) => (
  <RowActionsMenu
    label={SCHOOLS_TEXTS.actionsLabel(registrant.name)}
    actions={actions.map((action) => ({ ...ACTIONS[action], onSelect: (opener) => onAction(action, registrant, opener) }))}
  />
);

function SelectBox({ registrant, selected, onSelect }: Pick<RegistrantListProps, "selected" | "onSelect"> & { registrant: Registrant }) {
  if (!awaitsEnrollment(registrant)) return <span className="block h-5 w-5" />;
  return (
    // A área do toque tem 44 px; a caixa, 20.
    <label className="relative z-10 -m-3 flex h-11 w-11 cursor-pointer items-center justify-center">
      <Checkbox
        className="h-5 w-5"
        aria-label={TEXTS.selectRow(registrant.name)}
        checked={selected.has(registrant.id)}
        onCheckedChange={(checked) => onSelect(registrant, checked === true)}
      />
    </label>
  );
}

const Name = ({ registrant }: { registrant: Registrant }) => (
  <p
    id={registrantNameId(registrant.id)}
    tabIndex={-1}
    className="break-words rounded-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
  >
    {registrant.name}
    {registrant.isSelf && <span className="font-normal text-muted-foreground"> ({ROW.you})</span>}
  </p>
);

function Badges({ registrant }: { registrant: Registrant }) {
  const active = isActive(registrant);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RegistrationStatusBadge status={registrant.status} />
      {active && registrant.step && <EnrollmentStepBadge step={registrant.step} />}
      {active && registrant.details && <FreeOfChargeBadge method={registrant.details.receiptMethod} />}
      {registrant.inConsolidation && <InConsolidationBadge />}
      {registrant.deleted && (
        <StatusBadge tone="muted" icon={Trash2}>
          {ROW.deleted}
        </StatusBadge>
      )}
    </div>
  );
}

const Muted = ({ children }: { children: ReactNode }) => <p className="break-words text-sm text-muted-foreground">{children}</p>;

/** Por que a matrícula está pendente, e quem cancelou a inscrição e por quê. */
function Notes({ step, details }: { step: Registrant["step"]; details: RegistrantDetails }) {
  const { cancelled } = details;
  return (
    <>
      {step === "pending" && details.stepReason && <p className="break-words text-sm">{ROW.reason(details.stepReason)}</p>}
      {cancelled && <Muted>{ROW.cancelledOn(cancelled.date, cancelled.by)}</Muted>}
      {cancelled?.reason && <Muted>{ROW.reason(cancelled.reason)}</Muted>}
    </>
  );
}

function CardDetails({ registrant }: { registrant: Registrant }) {
  const { details } = registrant;
  if (!details) return null;
  const payment = [amountLine(details), details.receiptNumber].filter(Boolean).join(" · ");
  return (
    <div className="space-y-1">
      {payment && <p className="break-words text-sm">{payment}</p>}
      {details.cpf && <Muted>{ROW.cpf(details.cpf)}</Muted>}
      <Muted>{[details.origin, details.ministry].filter(Boolean).join(" · ")}</Muted>
      {details.cellLabel && <Muted>{ROW.cell(details.cellLabel)}</Muted>}
      <Notes step={registrant.step} details={details} />
    </div>
  );
}

/** Os inscritos em cartões, até 1279 px (T17). Aprovar e recusar ficam à vista; cancelar, no "⋯". */
export function RegistrantCards({ rows, refreshing, selecting, selected, onSelect, actionsOf, onAction }: RegistrantListProps) {
  return (
    <ul className={cn("divide-y divide-border", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((registrant) => {
        const actions = selecting ? [] : actionsOf(registrant);
        return (
          <li key={registrant.id} className="flex items-start gap-3 px-4 py-4">
            {selecting && <SelectBox registrant={registrant} selected={selected} onSelect={onSelect} />}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <Name registrant={registrant} />
                {actions.includes("cancel") && <div className="-my-2 shrink-0">{menuOf(registrant, ["cancel"], onAction)}</div>}
              </div>
              <Badges registrant={registrant} />
              <CardDetails registrant={registrant} />
              {actions.includes("approve") && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {actions.includes("refuse") && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 grow sm:grow-0"
                      aria-label={TEXTS.refuse.actionFor(registrant.name)}
                      onClick={(event) => onAction("refuse", registrant, event.currentTarget)}
                    >
                      {TEXTS.refuse.action}
                    </Button>
                  )}
                  <Button
                    type="button"
                    className="h-11 grow sm:grow-0"
                    aria-label={TEXTS.approve.actionFor(registrant.name)}
                    onClick={(event) => onAction("approve", registrant, event.currentTarget)}
                  >
                    {TEXTS.approve.action}
                  </Button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface RegistrantsTableProps extends RegistrantListProps {
  /** O gestor vê as colunas da inscrição; o professor, só o nome e a situação. */
  showDetails: boolean;
  /** Só com "Ver Dados Sensíveis" (INS-22). */
  showCpf: boolean;
}

/** Os inscritos em tabela, a partir de 1280 px (T17). */
export function RegistrantsTable({ rows, refreshing, selecting, selected, onSelect, actionsOf, onAction, showDetails, showCpf }: RegistrantsTableProps) {
  const showActions = rows.some((registrant) => actionsOf(registrant).length > 0);
  return (
    <Table>
      <caption className="sr-only">{TEXTS.caption}</caption>
      <TableHeader>
        <TableRow>
          {selecting && (
            <TableHead scope="col" className="w-12">
              <span className="sr-only">{COLUMNS.select}</span>
            </TableHead>
          )}
          <TableHead scope="col">{COLUMNS.person}</TableHead>
          <TableHead scope="col">{COLUMNS.status}</TableHead>
          {showDetails && (
            <>
              <TableHead scope="col">{COLUMNS.amount}</TableHead>
              <TableHead scope="col">{COLUMNS.origin}</TableHead>
              <TableHead scope="col">{COLUMNS.place}</TableHead>
            </>
          )}
          {showActions && <ActionsHead scope="col">{COLUMNS.actions}</ActionsHead>}
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={refreshing}>
        {rows.map((registrant) => {
          const { details } = registrant;
          return (
            <TableRow
              key={registrant.id}
              data-state={selected.has(registrant.id) ? "selected" : undefined}
              className={refreshing ? "opacity-60" : undefined}
            >
              {selecting && (
                <TableCell>
                  <SelectBox registrant={registrant} selected={selected} onSelect={onSelect} />
                </TableCell>
              )}
              <TableCell className="min-w-40">
                <Name registrant={registrant} />
                {showCpf && details?.cpf && <p className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{ROW.cpf(details.cpf)}</p>}
              </TableCell>
              <TableCell className="space-y-1">
                <Badges registrant={registrant} />
                {details && <Notes step={registrant.step} details={details} />}
              </TableCell>
              {details && (
                <>
                  <TableCell className="text-sm">
                    {amountLine(details) && <p>{amountLine(details)}</p>}
                    {details.receiptNumber && <p className="whitespace-nowrap font-mono">{details.receiptNumber}</p>}
                    {!amountLine(details) && !details.receiptNumber && TEXTS.noValue}
                  </TableCell>
                  <TableCell className="break-words text-sm">{details.origin}</TableCell>
                  <TableCell className="break-words text-sm">
                    {details.ministry && <p>{details.ministry}</p>}
                    {details.cellLabel && <Muted>{details.cellLabel}</Muted>}
                    {!details.ministry && !details.cellLabel && TEXTS.noValue}
                  </TableCell>
                </>
              )}
              {showActions && <ActionsCell>{menuOf(registrant, actionsOf(registrant), onAction)}</ActionsCell>}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
