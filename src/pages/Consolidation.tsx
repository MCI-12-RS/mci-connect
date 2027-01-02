import { useRef, useState } from "react";
import { GraduationCap, Pencil, Trash2 } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import ListPagination from "@/components/ListPagination";
import type { RowAction } from "@/components/RowActionsMenu";
import { ConcludeConsolidationForm } from "@/components/consolidation/ConcludeConsolidationForm";
import { ConsolidationCards, ConsolidationTable } from "@/components/consolidation/ConsolidationLists";
import { ConsolidationPersonForm } from "@/components/consolidation/ConsolidationPersonForm";
import { DeleteConsolidationFlow } from "@/components/consolidation/DeleteConsolidationFlow";
import { FilterChips } from "@/components/filters/FilterChips";
import { FiltersButton } from "@/components/filters/FiltersButton";
import { FiltersSheet } from "@/components/filters/FiltersSheet";
import { MultiChoiceFilter } from "@/components/filters/MultiChoiceFilter";
import { MemberSchoolsSheet } from "@/components/schools/MemberSchoolsSheet";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useConsolidationList } from "@/hooks/use-consolidation";
import { useClampPage, useListSearchParams } from "@/hooks/use-list-search-params";
import { TABLE_MIN_WIDTH, useMinWidth, WIDE_TABLE_MIN_WIDTH } from "@/hooks/use-min-width";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useUrlState } from "@/hooks/use-url-state";
import {
  CONSOLIDATION_SOURCE_OPTIONS,
  consolidationSourceChips,
  readConsolidationSources,
  writeConsolidationSources,
} from "@/lib/consolidation/filters";
import { consolidationName, type ConsolidationRow } from "@/lib/consolidation/person";
import type { ConsolidationSource } from "@/lib/consolidation/sources";
import { CONSOLIDATION_TEXTS as TEXTS } from "@/lib/consolidation/texts";
import { FILTER_TEXTS } from "@/lib/filters/texts";
import { formatCount } from "@/lib/format";

type DialogKind = "conclude" | "edit" | "schools" | "delete";

/** Quem a ação aberta toca, com o nome da abertura: a lista recarrega antes de o diálogo fechar. */
interface OpenDialog {
  kind: DialogKind;
  person: { id: string; name: string };
}

/** Em Consolidação (T19): quem chegou por uma inscrição e ainda não é membro (GER-07). */
const Consolidation = () => {
  const list = useListSearchParams();
  const { params, update } = useUrlState();
  const sources = readConsolidationSources(params);
  const showTable = useMinWidth(WIDE_TABLE_MIN_WIDTH);
  // O filtro fica à vista a partir de 1024 px e, abaixo, no `Sheet` com os chips (P50).
  const inlineFilters = useMinWidth(TABLE_MIN_WIDTH);
  const query = useConsolidationList(list.params, sources);
  const { data, isPending, isPlaceholderData, isRefetching } = query;
  useClampPage(list, { data, isPlaceholderData });
  const refreshing = isPlaceholderData || isRefetching;
  const total = data?.total ?? 0;

  const searchRef = useRef<HTMLInputElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useReturnFocus(searchRef, data);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<ConsolidationSource[]>(sources);

  const filtered = sources.length > 0 || list.params.search !== "" || list.searchInput.trim() !== "";
  const apply = (next: readonly ConsolidationSource[]) => update((current) => writeConsolidationSources(current, next));
  const clearAll = () => {
    apply([]);
    list.setSearchInput("");
    searchRef.current?.focus();
  };

  const open = (kind: DialogKind, row: ConsolidationRow, opener: HTMLElement | null) => {
    returnFocus.setOpener(opener);
    setDialog({ kind, person: { id: row.member_id, name: consolidationName(row) } });
  };
  const actionsOf = (row: ConsolidationRow): RowAction[] => [
    { label: TEXTS.actions.edit, icon: Pencil, onSelect: (trigger) => open("edit", row, trigger) },
    { label: TEXTS.actions.schools, icon: GraduationCap, onSelect: (trigger) => open("schools", row, trigger) },
    { label: TEXTS.actions.delete, icon: Trash2, onSelect: (trigger) => open("delete", row, trigger) },
  ];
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
    if (data && data.rows.length > 0) {
      const Rows = showTable ? ConsolidationTable : ConsolidationCards;
      return (
        <Rows
          rows={data.rows}
          refreshing={refreshing}
          onConclude={(row, opener) => open("conclude", row, opener)}
          actionsOf={actionsOf}
        />
      );
    }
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
  };

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold md:text-3xl">{TEXTS.title}</h1>
          <p className="text-sm text-muted-foreground">{TEXTS.subtitle}</p>
        </div>

        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
              <SearchField
                id="consolidation-search"
                label={TEXTS.search}
                placeholder={TEXTS.searchPlaceholder}
                value={list.searchInput}
                onChange={list.setSearchInput}
                inputRef={searchRef}
                className="lg:w-full lg:max-w-sm"
              />
              {inlineFilters ? (
                <div className="w-64 min-w-0">
                  <MultiChoiceFilter
                    legend={TEXTS.source}
                    options={CONSOLIDATION_SOURCE_OPTIONS}
                    values={sources}
                    onChange={apply}
                    variant="popover"
                  />
                </div>
              ) : (
                <div>
                  <FiltersButton
                    ref={filtersButtonRef}
                    count={sources.length > 0 ? 1 : 0}
                    mode="sheet"
                    expanded={sheetOpen}
                    onClick={() => {
                      setDraft(sources);
                      setSheetOpen(true);
                    }}
                  />
                </div>
              )}
              {filtered && (
                <Button type="button" variant="ghost" className="h-11 self-start lg:h-10 lg:self-auto" onClick={clearAll}>
                  {FILTER_TEXTS.clearAll}
                </Button>
              )}
            </div>
            {!inlineFilters && (
              <FilterChips
                chips={consolidationSourceChips(sources)}
                onRemove={(key) => apply(sources.filter((source) => source !== key))}
                filtersButtonRef={filtersButtonRef}
                compact
              />
            )}
            <p role="status" aria-busy={refreshing} className="text-sm text-muted-foreground">
              {data ? `${formatCount(total)} ${total === 1 ? TEXTS.count[0] : TEXTS.count[1]}` : ""}
            </p>
          </CardHeader>
          {renderRows()}
          {data && (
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
      </div>

      <FiltersSheet
        open={sheetOpen && !inlineFilters}
        onClose={() => setSheetOpen(false)}
        onApply={() => {
          apply(draft);
          setSheetOpen(false);
        }}
        onClear={() => setDraft([])}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          filtersButtonRef.current?.focus();
        }}
      >
        <MultiChoiceFilter
          legend={TEXTS.source}
          options={CONSOLIDATION_SOURCE_OPTIONS}
          values={draft}
          onChange={setDraft}
          variant="checkboxes"
        />
      </FiltersSheet>

      {dialog?.kind === "conclude" && <ConcludeConsolidationForm person={dialog.person} {...dialogProps} />}
      {dialog?.kind === "edit" && <ConsolidationPersonForm memberId={dialog.person.id} {...dialogProps} />}
      {dialog?.kind === "schools" && <MemberSchoolsSheet member={dialog.person} {...dialogProps} />}
      {dialog?.kind === "delete" && <DeleteConsolidationFlow person={dialog.person} {...dialogProps} />}
    </AppLayout>
  );
};

export default Consolidation;
