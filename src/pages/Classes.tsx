import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import ListPagination from "@/components/ListPagination";
import { FilterChips } from "@/components/filters/FilterChips";
import { FiltersButton } from "@/components/filters/FiltersButton";
import { FiltersSheet } from "@/components/filters/FiltersSheet";
import { ClassFilterFields } from "@/components/schools/ClassFilterFields";
import { ClassForm } from "@/components/schools/ClassForm";
import { ClassCards, ClassesTable } from "@/components/schools/ClassLists";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useListReturnFocus } from "@/hooks/use-list-return-focus";
import { useClampPage, useListSearchParams } from "@/hooks/use-list-search-params";
import { COMPACT_TABLE_MIN_WIDTH, TABLE_MIN_WIDTH, useMinWidth } from "@/hooks/use-min-width";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useClassesList } from "@/hooks/use-school-classes";
import { useSchool } from "@/hooks/use-schools";
import { useUrlState } from "@/hooks/use-url-state";
import { canManageSchools } from "@/lib/access/access";
import { FILTER_TEXTS } from "@/lib/filters/texts";
import { formatCount } from "@/lib/format";
import {
  classFilterChips,
  classPath,
  countClassFilters,
  EMPTY_CLASS_FILTERS,
  readClassFilters,
  writeClassFilters,
  type ClassFilters,
} from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.classes;
const FILTERS_ID = "classes-filters";

/** Turmas (T4): todas para o gestor e as que leciona para o professor. */
const Classes = () => {
  const list = useListSearchParams();
  const { access } = useAuth();
  const navigate = useNavigate();
  const showTable = useMinWidth(COMPACT_TABLE_MIN_WIDTH);
  // Os filtros ficam à vista a partir de 1024 px e, abaixo, no `Sheet` com os chips (P50).
  const inlineFilters = useMinWidth(TABLE_MIN_WIDTH);
  const { params, update } = useUrlState();
  const filters = readClassFilters(params);
  const query = useClassesList(list.params, filters);
  const { data, isPending, isPlaceholderData, isRefetching } = query;
  useClampPage(list, { data, isPlaceholderData });
  const refreshing = isPlaceholderData || isRefetching;
  const total = data?.total ?? 0;

  const searchRef = useRef<HTMLInputElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useReturnFocus(searchRef, data);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useListReturnFocus("classes", !!data && !isPlaceholderData, headingRef);
  const [creating, setCreating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<ClassFilters>(filters);

  // Os nomes escolhidos agora; o da URL vem da própria escola.
  const [pickedNames, setPickedNames] = useState<ReadonlyMap<string, string>>(new Map());
  const pickName = (id: string, name: string) => setPickedNames((current) => new Map(current).set(id, name));
  const filteredSchool = useSchool(filters.school, { enabled: !!filters.school && !pickedNames.has(filters.school) });
  const schoolName = (id: string): string => {
    const known = pickedNames.get(id) ?? (filteredSchool.data?.id === id ? filteredSchool.data.name : null);
    return known ?? (filteredSchool.isPending ? "…" : TEXTS.schoolUnavailable);
  };

  const canManage = canManageSchools(access);
  const filterCount = countClassFilters(filters);
  const filtered = filterCount > 0 || list.params.search !== "" || list.searchInput.trim() !== "";
  const apply = (next: ClassFilters) => update((current) => writeClassFilters(current, next));
  const clearAll = () => {
    apply(EMPTY_CLASS_FILTERS);
    list.setSearchInput("");
    searchRef.current?.focus();
  };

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
          <LoadingBlocks className="h-28 w-full" />
        </div>
      );
    }
    if (data && data.rows.length > 0) {
      return showTable ? (
        <ClassesTable rows={data.rows} refreshing={refreshing} />
      ) : (
        <ClassCards rows={data.rows} refreshing={refreshing} />
      );
    }
    const empty = canManage ? TEXTS.empty : TEXTS.emptyTeacher;
    return (
      <div className="space-y-3 p-6 text-center text-sm">
        <p className="text-muted-foreground">{filtered ? TEXTS.emptyFiltered : empty}</p>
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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl outline-none font-bold md:text-3xl">{TEXTS.title}</h1>
          {canManage && (
            <Button
              className="h-11 w-full sm:w-auto md:h-10"
              onClick={(event) => {
                returnFocus.setOpener(event.currentTarget);
                setCreating(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {TEXTS.create}
            </Button>
          )}
        </div>

        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
              <SearchField
                id="classes-search"
                label={TEXTS.search}
                placeholder={TEXTS.searchPlaceholder}
                value={list.searchInput}
                onChange={list.setSearchInput}
                inputRef={searchRef}
                className="lg:w-full lg:max-w-sm"
              />
              {inlineFilters ? (
                <ClassFilterFields variant="select" value={filters} onChange={apply} schoolName={schoolName} onSchoolPicked={pickName} />
              ) : (
                <div>
                  <FiltersButton
                    ref={filtersButtonRef}
                    count={filterCount}
                    mode="sheet"
                    expanded={sheetOpen}
                    controlsId={FILTERS_ID}
                    onClick={() => {
                      setDraft(filters);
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
                chips={classFilterChips(filters, filters.school ? schoolName(filters.school) : "")}
                onRemove={(key) => apply({ ...filters, [key]: null })}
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
        onClear={() => setDraft(EMPTY_CLASS_FILTERS)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          filtersButtonRef.current?.focus();
        }}
      >
        <ClassFilterFields variant="radio" value={draft} onChange={setDraft} schoolName={schoolName} onSchoolPicked={pickName} />
      </FiltersSheet>

      {creating && (
        <ClassForm
          mode={{ kind: "create", school: null }}
          onClose={() => setCreating(false)}
          onCreated={(id) => navigate(classPath(id, "class"))}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
    </AppLayout>
  );
};

export default Classes;
