import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { MyRegistration } from "@/hooks/use-my-registrations";
import { formatCurrency } from "@/lib/format";
import { madeByText, payUntilText, targetFullName, targetPeriod } from "@/lib/registration/labels";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import { cn } from "@/lib/utils";
import { DirectEnrollmentBadge, EnrollmentStepBadge, FreeOfChargeBadge, RegistrationStatusBadge } from "./RegistrationBadges";

const TEXTS = REGISTRATION_TEXTS.mine;

interface MyRegistrationListProps {
  rows: readonly MyRegistration[];
  refreshing: boolean;
  /** Abre o comprovante; `opener` recebe o foco de volta. */
  onOpenReceipt: (row: MyRegistration, opener: HTMLElement) => void;
}

const keyOf = (row: MyRegistration) => row.registration_id ?? row.enrollment_id ?? row.target_id;
const personOf = (row: MyRegistration) => (row.is_self ? TEXTS.you : (row.person_name ?? ""));
/** Quem fez só importa na própria inscrição: as dos outros, foi a própria pessoa que fez. */
const madeByOf = (row: MyRegistration) => (row.is_self ? madeByText(row.made_by) : null);

function Badges({ row }: { row: MyRegistration }) {
  const ended = row.status === "expired" || row.status === "cancelled";
  return (
    <div className="flex flex-wrap gap-2">
      {row.status && <RegistrationStatusBadge status={row.status} />}
      {row.is_direct && <DirectEnrollmentBadge />}
      {!ended && row.enrollment_step && <EnrollmentStepBadge step={row.enrollment_step} />}
      {!ended && <FreeOfChargeBadge method={row.receipt_method} />}
    </div>
  );
}

const PendingPayment = ({ row }: { row: MyRegistration }) =>
  row.status === "pending_payment" ? (
    <p className="text-sm">{[formatCurrency(row.amount ?? 0), payUntilText(row.expires_at)].filter(Boolean).join(" · ")}</p>
  ) : null;

function Actions({ row, onOpenReceipt }: { row: MyRegistration; onOpenReceipt: MyRegistrationListProps["onOpenReceipt"] }) {
  const name = targetFullName(row);
  return (
    <div className="flex flex-wrap gap-2">
      {row.receipt_number && row.registration_id && (
        <Button type="button" variant="outline" className="h-11" aria-label={`${REGISTRATION_TEXTS.page.viewReceipt}: ${name}, ${personOf(row)}`} onClick={(event) => onOpenReceipt(row, event.currentTarget)}>
          {REGISTRATION_TEXTS.page.viewReceipt}
        </Button>
      )}
      {row.kind === "class" && row.is_self && row.enrollment_id && (
        <Button asChild variant="outline" className="h-11">
          <Link to={`/classes/${row.target_id}`} aria-label={`${REGISTRATION_TEXTS.page.viewClass}: ${name}`}>
            {REGISTRATION_TEXTS.page.viewClass}
          </Link>
        </Button>
      )}
    </div>
  );
}

/** Minhas inscrições em cartões, até 1279 px (T16). */
export function MyRegistrationCards({ rows, refreshing, onOpenReceipt }: MyRegistrationListProps) {
  return (
    <ul className={cn("divide-y divide-border", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((row) => (
        <li key={keyOf(row)} className="space-y-3 px-4 py-4">
          <div className="space-y-1">
            <p className="break-words font-semibold">{targetFullName(row)}</p>
            <p className="text-sm text-muted-foreground">{targetPeriod({ ...row, ends_at: null }, row.kind)}</p>
            <p className="break-words text-sm">{[personOf(row), madeByOf(row)].filter(Boolean).join(" · ")}</p>
          </div>
          <Badges row={row} />
          <PendingPayment row={row} />
          {row.receipt_number && <p className="break-all font-mono text-sm">{row.receipt_number}</p>}
          <Actions row={row} onOpenReceipt={onOpenReceipt} />
        </li>
      ))}
    </ul>
  );
}

/** Minhas inscrições em tabela, a partir de 1280 px. */
export function MyRegistrationsTable({ rows, refreshing, onOpenReceipt }: MyRegistrationListProps) {
  const COLUMNS = TEXTS.columns;
  return (
    <Table>
      <caption className="sr-only">{TEXTS.caption}</caption>
      <TableHeader>
        <TableRow>
          {[COLUMNS.target, COLUMNS.person, COLUMNS.date, COLUMNS.status, COLUMNS.receipt].map((label) => (
            <TableHead key={label} scope="col">{label}</TableHead>
          ))}
          <TableHead scope="col"><span className="sr-only">{COLUMNS.actions}</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={refreshing}>
        {rows.map((row) => (
          <TableRow key={keyOf(row)} className={cn(refreshing && "opacity-60")}>
            <TableCell className="break-words font-medium">{targetFullName(row)}</TableCell>
            <TableCell>
              <p className="break-words">{personOf(row)}</p>
              {madeByOf(row) && <p className="text-sm text-muted-foreground">{madeByOf(row)}</p>}
            </TableCell>
            <TableCell>{targetPeriod({ ...row, ends_at: null }, row.kind) || "—"}</TableCell>
            <TableCell className="space-y-1">
              <Badges row={row} />
              <PendingPayment row={row} />
            </TableCell>
            <TableCell className="whitespace-nowrap font-mono text-sm">{row.receipt_number ?? "—"}</TableCell>
            <TableCell><Actions row={row} onOpenReceipt={onOpenReceipt} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
