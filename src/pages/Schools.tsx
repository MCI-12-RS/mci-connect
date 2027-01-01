import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import ListPagination from "@/components/ListPagination";
import { SingleChoiceFilter } from "@/components/filters/SingleChoiceFilter";
import { SchoolForm } from "@/components/schools/SchoolForm";
import { SchoolCards, SchoolsTable } from "@/components/schools/SchoolLists";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useListReturnFocus } from "@/hooks/use-list-return-focus";
import { useClampPage, useListSearchParams } from "@/hooks/use-list-search-params";
import { COMPACT_TABLE_MIN_WIDTH, useMinWidth } from "@/hooks/use-min-width";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useSchoolsList } from "@/hooks/use-schools";
import { useUrlState } from "@/hooks/use-url-state";
import { canCreateSchools } from "@/lib/access/access";
import { FILTER_TEXTS } from "@/lib/filters/texts";
import { formatCount } from "@/lib/format";
import { readSchoolStatus, SCHOOL_STATUS_OPTIONS, schoolPath, writeSchoolStatus } from "@/lib/schools/filters";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.schools;

/** Escolas (T1): o catálogo, para quem tem "Ver Escolas", o gestor e os professores de turma (ESC-30). */
const Schools = () => {
  const list = useListSearchParams();
  const { access } = useAuth();
  const navigate = useNavigate();
  const showTable = useMinWidth(COMPACT_TABLE_MIN_WIDTH);
  const { params, update } = useUrlState();
  const status = readSchoolStatus(params);
  const query = useSchoolsList(list.params, status);
  const { data, isPending, isPlaceholderData, isRefetching } = query;
  useClampPage(list, { data, isPlaceholderData });
  const refreshing = isPlaceholderData || isRefetching;
  const total = data?.total ?? 0;

  const searchRef = useRef<HTMLInputElement>(null);
  const returnFocus = useReturnFocus(searchRef, data);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useListReturnFocus("schools", !!data && !isPlaceholderData, headingRef);
  const [creating, setCreating] = useState(false);

  const filtered = status !== null || list.params.search !== "" || list.searchInput.trim() !== "";
  const clearAll = () => {
    update((current) => writeSchoolStatus(current, null));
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
          <LoadingBlocks />
        </div>
      );
    }
    if (data && data.rows.length > 0) {
      return showTable ? (
        <SchoolsTable rows={data.rows} refreshing={refreshing} />
      ) : (
        <SchoolCards rows={data.rows} refreshing={refreshing} />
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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl outline-none font-bold md:text-3xl">{TEXTS.title}</h1>
            <p className="text-sm text-muted-foreground">{TEXTS.subtitle}</p>
          </div>
          {canCreateSchools(access) && (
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
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <SearchField
                id="schools-search"
                label={TEXTS.search}
                value={list.searchInput}
                onChange={list.setSearchInput}
                inputRef={searchRef}
                className="sm:w-full sm:max-w-sm"
              />
              <div className="sm:w-44 [&_button]:h-11 lg:[&_button]:h-10">
                <SingleChoiceFilter
                  legend={TEXTS.status}
                  options={SCHOOL_STATUS_OPTIONS}
                  value={status}
                  onChange={(next) => update((current) => writeSchoolStatus(current, next))}
                  variant="select"
                  allLabel={TEXTS.statusAll}
                />
              </div>
            </div>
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

      {creating && (
        <SchoolForm
          school={null}
          onClose={() => setCreating(false)}
          onCreated={(id) => navigate(schoolPath(id))}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
    </AppLayout>
  );
};

export default Schools;
