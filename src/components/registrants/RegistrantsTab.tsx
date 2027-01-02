import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, UserPlus } from "lucide-react";
import { FilterChips } from "@/components/filters/FilterChips";
import { FiltersButton } from "@/components/filters/FiltersButton";
import { FiltersPanel } from "@/components/filters/FiltersPanel";
import { FiltersSheet } from "@/components/filters/FiltersSheet";
import ListPagination from "@/components/ListPagination";
import { RegisterPersonDialog } from "@/components/registrants/RegisterPersonDialog";
import { ApproveDialog, CancelRegistrationDialog, RefuseDialog } from "@/components/registrants/RegistrantDialogs";
import { RegistrantFilterFields } from "@/components/registrants/RegistrantFilterFields";
import { RegistrantCards, RegistrantsTable } from "@/components/registrants/RegistrantLists";
import { BulkActionArea, type BulkActionBarProps } from "@/components/schools/BulkActionBar";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useClampPage, useListSearchParams } from "@/hooks/use-list-search-params";
import { TABLE_MIN_WIDTH, useMinWidth, WIDE_TABLE_MIN_WIDTH } from "@/hooks/use-min-width";
import { useRegistrants } from "@/hooks/use-registrants";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useTargetSummary } from "@/hooks/use-target-summary";
import { useUrlState } from "@/hooks/use-url-state";
import { hasPermission } from "@/lib/access/access";
import { FILTER_TEXTS } from "@/lib/filters/texts";
import { formatCount } from "@/lib/format";
import {
  countRegistrantFilters,
  NO_REGISTRANT_FILTERS,
  readRegistrantFilters,
  registrantFilterChips,
  withoutRegistrantChip,
  writeRegistrantFilters,
  type RegistrantFilters,
} from "@/lib/registrants/filters";
import { awaitsEnrollment, registrantActions, registrantNameId, type Registrant, type RegistrantAction } from "@/lib/registrants/registrant";
import { REGISTRANTS_TEXTS as TEXTS } from "@/lib/registrants/texts";
import type { PickedOption } from "@/lib/registration/person-form";
import type { RegistrationTarget } from "@/services/registration/public";

interface RegistrantsTabProps {
  target: RegistrationTarget;
  /** O gestor vê e decide tudo; o professor da turma vê nome, estado e matrícula, e só inscreve (ESC-16). */
  isManager: boolean;
  /** `false` na turma encerrada e enquanto a tela sai de um registro excluído: só consulta. */
  canChange: boolean;
  /** O "hoje" do servidor. */
  today: string | null;
  /** Na turma: a aba Alunos com os aprovados. */
  onViewApproved?: () => void;
}

type OpenDialog =
  | { kind: "register" }
  | { kind: "approve"; registrants: ReadonlyMap<string, string>; bulk: boolean }
  | { kind: "refuse" | "cancel"; registrant: Registrant };

/** A aba Inscritos (T17), a mesma na turma e no evento. */
export function RegistrantsTab({ target, isManager, canChange, today, onViewApproved }: RegistrantsTabProps) {
  const id = useId();
  const { access } = useAuth();
  const isClass = target.kind === "class";
  const list = useListSearchParams();
  const { params, update } = useUrlState();
  const filters = readRegistrantFilters(params, { kind: target.kind, isManager });
  const showTable = useMinWidth(WIDE_TABLE_MIN_WIDTH);
  const inlineFilters = useMinWidth(TABLE_MIN_WIDTH);
  const query = useRegistrants({ target, isManager, params: list.params, filters });
  const { data, isPending, isPlaceholderData, isRefetching } = query;
  useClampPage(list, { data, isPlaceholderData });
  const summary = useTargetSummary(target.kind, target.id);
  const refreshing = isPlaceholderData || isRefetching;
  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;

  const searchRef = useRef<HTMLInputElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  // Quem recebeu a ação: se o botão dela sumir e a pessoa continuar na lista, o foco vai para o nome.
  const actedOn = useRef<string | null>(null);
  const returnFocus = useReturnFocus(searchRef, data, () =>
    actedOn.current ? document.getElementById(registrantNameId(actedOn.current)) : null,
  );
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  // --- Filtros ---
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<RegistrantFilters>(filters);
  const [pickedCell, setPickedCell] = useState<PickedOption | null>(null);
  /** O nome da célula do filtro: a escolhida agora ou, num link, a de qualquer inscrito da página. */
  const cellLabelOf = (cellId: string | null) =>
    pickedCell?.id === cellId ? pickedCell.label : (rows.find((row) => row.details?.cellId === cellId)?.details?.cellLabel ?? null);
  const filterCount = countRegistrantFilters(filters);
  const filtered = filterCount > 0 || list.params.search !== "" || list.searchInput.trim() !== "";
  const apply = (next: RegistrantFilters) => update((current) => writeRegistrantFilters(current, next));
  const clearAll = () => {
    apply(NO_REGISTRANT_FILTERS);
    list.setSearchInput("");
    searchRef.current?.focus();
  };
  const filterProps = { kind: target.kind, isManager, onCellPicked: setPickedCell };

  // --- Seleção para aprovar (P4) ---
  const [selectionMode, setSelectionMode] = useState(false);
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(new Map());
  const selectRef = useRef<HTMLButtonElement>(null);
  const cancelSelectionRef = useRef<HTMLButtonElement>(null);
  // "Selecionar" e "Cancelar seleção" somem ao toque: o foco segue para o controle que os substitui.
  const selectionFocus = useRef<"started" | "cancelled" | null>(null);
  useEffect(() => {
    const change = selectionFocus.current;
    selectionFocus.current = null;
    if (change === "started") cancelSelectionRef.current?.focus();
    if (change === "cancelled") (selectRef.current ?? searchRef.current)?.focus();
  }, [selectionMode, picked]);

  const canApprove = isManager && isClass && canChange;
  const awaiting = canApprove ? rows.filter(awaitsEnrollment) : [];
  // Quem já foi resolvido sai da seleção quando a lista recarrega; os das outras páginas ficam.
  const resolved = new Set(rows.filter((row) => !awaitsEnrollment(row)).map((row) => row.id));
  const selected = canApprove ? new Map([...picked].filter(([rowId]) => !resolved.has(rowId))) : new Map<string, string>();
  const selecting = canApprove && (showTable ? awaiting.length > 0 || selected.size > 0 : selectionMode);
  const showBar = canApprove && (selectionMode || selected.size > 0);
  const clearSelection = () => {
    setPicked(new Map());
    setSelectionMode(false);
  };
  const pick = (registrants: readonly Registrant[], checked = true) =>
    setPicked((current) => {
      const next = new Map(current);
      for (const { id: rowId, name } of registrants) {
        if (checked) next.set(rowId, name);
        else next.delete(rowId);
      }
      return next;
    });
  const unpick = (ids: readonly string[]) => setPicked((current) => new Map([...current].filter(([rowId]) => !ids.includes(rowId))));

  const open = (next: OpenDialog, opener: HTMLElement | null, registrantId: string | null = null) => {
    returnFocus.setOpener(opener);
    actedOn.current = registrantId;
    setDialog(next);
  };
  const onAction = (action: RegistrantAction, registrant: Registrant, opener: HTMLElement | null) =>
    open(
      action === "approve" ? { kind: "approve", registrants: new Map([[registrant.id, registrant.name]]), bulk: false } : { kind: action, registrant },
      opener,
      registrant.id,
    );
  // "Ver aprovados" sai desta aba: só depois de o bloqueio fechar, senão ele ainda prenderia o foco.
  const leavingToApproved = useRef(false);
  const dialogProps = { onClose: () => setDialog(null), onCloseAutoFocus: returnFocus.onCloseAutoFocus };

  const renderRows = () => {
    if (query.isError && !data) {
      return (
        <div className="p-4">
          <LoadFailed what={TEXTS.what} onRetry={() => void query.refetch()} />
        </div>
      );
    }
    if (isPending) {
      return (
        <div className="p-4">
          <LoadingBlocks className="h-36 w-full xl:h-14" />
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <div className="space-y-3 p-6 text-center text-sm">
          <p className="text-muted-foreground">{filtered ? TEXTS.emptyFiltered : TEXTS.empty}</p>
          {filtered && (
            <Button type="button" variant="outline" className="h-11" onClick={clearAll}>
              {FILTER_TEXTS.clearAll}
            </Button>
          )}
        </div>
      );
    }
    const listProps = {
      rows,
      refreshing,
      selecting,
      selected,
      onSelect: (registrant: Registrant, checked: boolean) => pick([registrant], checked),
      actionsOf: (registrant: Registrant) => registrantActions(registrant, { kind: target.kind, canChange: isManager && canChange }),
      onAction,
    };
    return showTable ? (
      <RegistrantsTable {...listProps} showDetails={isManager} showCpf={hasPermission(access, "view_sensitive_data")} />
    ) : (
      <RegistrantCards {...listProps} />
    );
  };

  const renderSummary = () => {
    if (summary.isError && !summary.data) return <LoadFailed what={TEXTS.summaryWhat} onRetry={() => void summary.refetch()} />;
    if (!summary.data) return <LoadingBlocks count={1} className="h-11 w-full" />;
    const { occupied, capacity, blocked, state } = summary.data;
    // Evento cancelado e turma encerrada já têm o aviso no topo da página.
    const notice = canChange && state !== "cancelled" ? blocked : null;
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          <span className="font-medium">{TEXTS.occupied(occupied, capacity)}</span>
          {notice && <span className="text-muted-foreground"> · {notice}</span>}
        </p>
        {canChange && !blocked && (
          <Button
            type="button"
            className="h-11 w-full sm:w-auto md:h-10"
            disabled={!today}
            onClick={(event) => open({ kind: "register" }, event.currentTarget)}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {TEXTS.register.action}
          </Button>
        )}
      </div>
    );
  };

  const bulkBar: BulkActionBarProps | null = showBar
    ? {
        label: TEXTS.bulkLabel,
        countText: TEXTS.selected(selected.size),
        disabled: selected.size === 0,
        actions: [
          {
            label: TEXTS.approve.bulk(selected.size),
            icon: CheckCircle2,
            onClick: (opener) => open({ kind: "approve", registrants: selected, bulk: true }, opener),
          },
        ],
        more: [],
        moreLabel: TEXTS.bulkMore,
      }
    : null;

  return (
    <div className="space-y-4">
      <BulkActionArea bar={bulkBar}>
        {renderSummary()}
        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <SearchField
                id={`${id}-search`}
                label={TEXTS.search}
                value={list.searchInput}
                onChange={list.setSearchInput}
                inputRef={searchRef}
                className="sm:w-full sm:max-w-sm"
              />
              <div className="flex flex-wrap gap-2">
                <FiltersButton
                  ref={filtersButtonRef}
                  count={filterCount}
                  mode={inlineFilters ? "panel" : "sheet"}
                  expanded={filtersOpen}
                  controlsId={`${id}-filters`}
                  onClick={() => {
                    setDraft(filters);
                    setFiltersOpen(!filtersOpen);
                  }}
                />
                {filtered && (
                  <Button type="button" variant="ghost" className="h-11 lg:h-10" onClick={clearAll}>
                    {FILTER_TEXTS.clearAll}
                  </Button>
                )}
              </div>
            </div>
            {inlineFilters && (
              <FiltersPanel id={`${id}-filters`} open={filtersOpen}>
                <RegistrantFilterFields {...filterProps} variant="popover" value={filters} onChange={apply} cellLabel={cellLabelOf(filters.cellId)} />
              </FiltersPanel>
            )}
            <FilterChips
              chips={registrantFilterChips(filters, cellLabelOf(filters.cellId))}
              onRemove={(key) => apply(withoutRegistrantChip(filters, key))}
              filtersButtonRef={filtersButtonRef}
              compact
            />
            <p role="status" aria-busy={refreshing} className="text-sm text-muted-foreground">
              {data ? `${formatCount(total)} ${total === 1 ? TEXTS.count[0] : TEXTS.count[1]}` : ""}
            </p>
            {canApprove && (awaiting.length > 0 || showBar) && (
              <div className="flex flex-wrap gap-2">
                {!showTable && !selectionMode && (
                  <Button
                    ref={selectRef}
                    type="button"
                    variant="outline"
                    className="h-11 md:h-9"
                    onClick={() => {
                      selectionFocus.current = "started";
                      setSelectionMode(true);
                    }}
                  >
                    {TEXTS.select}
                  </Button>
                )}
                {awaiting.length > 0 && (showTable || selectionMode) && (
                  <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => pick(awaiting)}>
                    {TEXTS.selectPage(awaiting.length)}
                  </Button>
                )}
                {showBar && (
                  <Button
                    ref={cancelSelectionRef}
                    type="button"
                    variant="ghost"
                    className="h-11 md:h-9"
                    onClick={() => {
                      selectionFocus.current = "cancelled";
                      clearSelection();
                    }}
                  >
                    {TEXTS.cancelSelection}
                  </Button>
                )}
              </div>
            )}
          </CardHeader>
          {renderRows()}
          {data && total > 0 && (
            <ListPagination
              page={list.params.page}
              pageSize={list.params.pageSize}
              total={total}
              itemLabel={TEXTS.count}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
            />
          )}
        </Card>
      </BulkActionArea>

      <FiltersSheet
        open={filtersOpen && !inlineFilters}
        onClose={() => setFiltersOpen(false)}
        onApply={() => {
          apply(draft);
          setFiltersOpen(false);
        }}
        onClear={() => setDraft(NO_REGISTRANT_FILTERS)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          filtersButtonRef.current?.focus();
        }}
      >
        <RegistrantFilterFields {...filterProps} variant="checkboxes" value={draft} onChange={setDraft} cellLabel={cellLabelOf(draft.cellId)} />
      </FiltersSheet>

      {dialog?.kind === "register" && summary.data && today && (
        <RegisterPersonDialog target={target} summary={summary.data} today={today} {...dialogProps} />
      )}
      {dialog?.kind === "approve" && (
        <ApproveDialog
          registrants={dialog.registrants}
          onDone={dialog.bulk ? clearSelection : () => unpick([...dialog.registrants.keys()])}
          onRemoveRefused={dialog.bulk ? unpick : undefined}
          {...dialogProps}
        />
      )}
      {dialog?.kind === "refuse" && <RefuseDialog registrant={dialog.registrant} {...dialogProps} />}
      {dialog?.kind === "cancel" && (
        <CancelRegistrationDialog
          registrant={dialog.registrant}
          onViewApproved={
            onViewApproved &&
            (() => {
              leavingToApproved.current = true;
              setDialog(null);
            })
          }
          onClose={dialogProps.onClose}
          onCloseAutoFocus={(event) => {
            if (!leavingToApproved.current) return returnFocus.onCloseAutoFocus(event);
            event.preventDefault();
            leavingToApproved.current = false;
            onViewApproved?.();
          }}
        />
      )}
    </div>
  );
}
