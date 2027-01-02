import { UserRoundCheck } from "lucide-react";
import { ActionsCell, ActionsHead } from "@/components/ActionsColumn";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { RegistrationSourceBadge } from "@/components/consolidation/ConsolidationBadges";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { consolidationContact, consolidationName, type ConsolidationRow } from "@/lib/consolidation/person";
import { CONSOLIDATION_TEXTS as TEXTS } from "@/lib/consolidation/texts";
import { formatDateTimeInBrasilia } from "@/lib/format";
import { cn } from "@/lib/utils";

const COLUMNS = TEXTS.columns;

interface ConsolidationRowsProps {
  rows: readonly ConsolidationRow[];
  refreshing: boolean;
  onConclude: (person: ConsolidationRow, opener: HTMLElement) => void;
  /** "⋯": Editar dados, Escolas e Excluir. */
  actionsOf: (person: ConsolidationRow) => readonly RowAction[];
}

/** O dia do cadastro em Brasília; vazio nos cadastros sem data. */
const sinceDate = (person: ConsolidationRow): string => formatDateTimeInBrasilia(person.created_at)?.date ?? "";

function ConcludeButton({ person, onConclude, className }: Pick<ConsolidationRowsProps, "onConclude"> & { person: ConsolidationRow; className: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      className={className}
      aria-label={TEXTS.concludeLabel(consolidationName(person))}
      onClick={(event) => onConclude(person, event.currentTarget)}
    >
      <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
      {TEXTS.conclude.title}
    </Button>
  );
}

/** Em cartões, até 1279 px (T19). */
export function ConsolidationCards({ rows, refreshing, onConclude, actionsOf }: ConsolidationRowsProps) {
  return (
    <ul className={cn("divide-y divide-border", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((person) => {
        const since = sinceDate(person);
        return (
          <li key={person.member_id} className="space-y-3 px-4 py-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="break-words font-semibold">{consolidationName(person)}</p>
                <p className="break-words text-sm text-muted-foreground">{consolidationContact(person)}</p>
              </div>
              <RowActionsMenu label={TEXTS.actionsLabel(consolidationName(person))} actions={actionsOf(person)} />
            </div>
            <div className="space-y-1 text-sm text-muted-foreground">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <RegistrationSourceBadge source={person.registration_source} />
                {person.registration_source_name && <span className="min-w-0 break-words">{person.registration_source_name}</span>}
              </div>
              {since && <p>{TEXTS.since(since)}</p>}
            </div>
            <ConcludeButton person={person} onConclude={onConclude} className="h-11 w-full sm:w-auto" />
          </li>
        );
      })}
    </ul>
  );
}

/** Em tabela, a partir de 1280 px (T19). */
export function ConsolidationTable({ rows, refreshing, onConclude, actionsOf }: ConsolidationRowsProps) {
  return (
    <Table>
      <caption className="sr-only">{TEXTS.caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COLUMNS.name}</TableHead>
          <TableHead scope="col">{COLUMNS.contact}</TableHead>
          <TableHead scope="col">{COLUMNS.source}</TableHead>
          <TableHead scope="col">{COLUMNS.since}</TableHead>
          <ActionsHead scope="col">{COLUMNS.actions}</ActionsHead>
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={refreshing}>
        {rows.map((person) => (
          <TableRow key={person.member_id} className={refreshing ? "opacity-60" : undefined}>
            <TableCell className="min-w-48 break-words font-medium">{consolidationName(person)}</TableCell>
            <TableCell className="min-w-40 break-words">{consolidationContact(person)}</TableCell>
            <TableCell className="min-w-44 space-y-1">
              <RegistrationSourceBadge source={person.registration_source} />
              {person.registration_source_name && <p className="break-words text-sm">{person.registration_source_name}</p>}
            </TableCell>
            <TableCell className="whitespace-nowrap tabular-nums">{sinceDate(person) || "—"}</TableCell>
            <ActionsCell>
              <div className="flex items-center justify-end gap-1">
                <ConcludeButton person={person} onConclude={onConclude} className="h-9" />
                <RowActionsMenu label={TEXTS.actionsLabel(consolidationName(person))} actions={actionsOf(person)} />
              </div>
            </ActionsCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
