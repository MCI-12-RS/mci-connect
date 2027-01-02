import { Link } from "react-router-dom";
import { STRETCHED_LINK, RECORD_LINK } from "@/components/record-link";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { SchoolStatusBadge } from "@/components/schools/SchoolBadges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRowLink } from "@/hooks/use-row-link";
import type { SchoolListRow } from "@/lib/schools/fields";
import { schoolPath } from "@/lib/schools/filters";
import { schoolColorStyle } from "@/lib/schools/school-form";
import { schoolSummary } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.schools;
const COLUMNS = TEXTS.columns;
/** O estado que o "voltar" do registro lê (`cameFromList`). */
const FROM_LIST = { fromList: true };

interface SchoolRowsProps {
  rows: readonly SchoolListRow[];
  /** A lista recarrega: as linhas ficam atenuadas até a resposta. */
  refreshing: boolean;
}

/** As escolas em cartões, até 767 px (T1): o cartão inteiro abre a página (P81). */
export function SchoolCards({ rows, refreshing }: SchoolRowsProps) {
  return (
    <ul className={cn("divide-y divide-border", refreshing && "opacity-60")} aria-busy={refreshing}>
      {rows.map((school) => (
        <li key={school.id} className="relative flex gap-3 px-4 py-4">
          <span className="w-1 shrink-0 rounded-full bg-primary" style={schoolColorStyle(school.primary_color)} aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link data-school-link={school.id} to={schoolPath(school.id ?? "")} state={FROM_LIST} className={cn(STRETCHED_LINK, "min-w-0 break-words font-semibold")}>
                {school.name}
              </Link>
              {school.is_active === false && <SchoolStatusBadge active={false} />}
              {school.has_open_registrations && <TargetStateBadge state="open" />}
            </div>
            <p className="break-words text-sm text-muted-foreground">{schoolSummary(school)}</p>
            {school.description && <p className="line-clamp-2 break-words text-sm">{school.description}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** As escolas em tabela, a partir de 768 px (T1); a partir de 1024 px, com a
 * descrição e com os pré-requisitos na coluna deles, e não sob o nome. */
export function SchoolsTable({ rows, refreshing }: SchoolRowsProps) {
  const rowLink = useRowLink();
  return (
    <Table>
      <caption className="sr-only">{TEXTS.caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COLUMNS.school}</TableHead>
          <TableHead scope="col" className="hidden lg:table-cell">{COLUMNS.description}</TableHead>
          <TableHead scope="col">{COLUMNS.lessons}</TableHead>
          <TableHead scope="col" className="hidden lg:table-cell">{COLUMNS.prerequisites}</TableHead>
          <TableHead scope="col">{COLUMNS.status}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={refreshing}>
        {rows.map((school) => {
          const path = schoolPath(school.id ?? "");
          return (
            <TableRow key={school.id} className={cn("cursor-pointer", refreshing && "opacity-60")} onClick={rowLink(path, { state: FROM_LIST })}>
              <TableCell className="min-w-40">
                <Link data-school-link={school.id} to={path} state={FROM_LIST} className={cn(RECORD_LINK, "break-words font-medium")}>
                  {school.name}
                </Link>
                {!!school.prerequisite_names?.length && (
                  <p className="break-words text-sm text-muted-foreground lg:hidden">
                    {COLUMNS.prerequisites}: {school.prerequisite_names.join(", ")}
                  </p>
                )}
              </TableCell>
              <TableCell className="hidden w-full max-w-0 lg:table-cell">
                <p className="truncate text-muted-foreground" title={school.description ?? undefined}>
                  {school.description || "—"}
                </p>
              </TableCell>
              <TableCell className="tabular-nums">{school.lessons_count ?? 0}</TableCell>
              <TableCell className="hidden min-w-36 lg:table-cell">{school.prerequisite_names?.join(", ") || "—"}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <SchoolStatusBadge active={school.is_active === true} />
                  {school.has_open_registrations && <TargetStateBadge state="open" />}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
