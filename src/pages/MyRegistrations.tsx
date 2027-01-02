import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Clock } from "lucide-react";
import AppLayout from "@/components/AppLayout";
import ListPagination from "@/components/ListPagination";
import { SingleChoiceFilter } from "@/components/filters/SingleChoiceFilter";
import { MyRegistrationCards, MyRegistrationsTable } from "@/components/registration/MyRegistrationList";
import { ReceiptSheet } from "@/components/registration/ReceiptSheet";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { useClampPage, useListSearchParams } from "@/hooks/use-list-search-params";
import { useMinWidth, WIDE_TABLE_MIN_WIDTH } from "@/hooks/use-min-width";
import { useHasPendingPayment, useMyRegistrations } from "@/hooks/use-my-registrations";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useUrlState } from "@/hooks/use-url-state";
import { FILTER_TEXTS } from "@/lib/filters/texts";
import { formatCount } from "@/lib/format";
import { CHURCH_EVENTS_PATH, readStatusFilter, REGISTRATION_STATUS_OPTIONS, writeStatusFilter } from "@/lib/registration/paths";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";

const TEXTS = REGISTRATION_TEXTS.mine;

/** Minhas inscrições (T16): as próprias, as feitas para outros e as matrículas diretas. Não há cancelar (INS-15). */
const MyRegistrations = () => {
  const list = useListSearchParams();
  const { params, update } = useUrlState();
  const status = readStatusFilter(params);
  const query = useMyRegistrations(list.params, status);
  const { data, isPending, isPlaceholderData, isRefetching } = query;
  useClampPage(list, { data, isPlaceholderData });
  const { data: hasPending } = useHasPendingPayment();
  const showTable = useMinWidth(WIDE_TABLE_MIN_WIDTH);
  const headingRef = useHeadingFocus("my-registrations");
  const returnFocus = useReturnFocus(headingRef, data);
  const [receiptOf, setReceiptOf] = useState<string | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const refreshing = isPlaceholderData || isRefetching;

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
      const List = showTable ? MyRegistrationsTable : MyRegistrationCards;
      return (
        <List
          rows={data.rows}
          refreshing={refreshing}
          onOpenReceipt={(row, opener) => {
            returnFocus.setOpener(opener);
            setReceiptOf(row.registration_id);
          }}
        />
      );
    }
    return (
      <div className="space-y-3 p-6 text-center text-sm">
        <p className="text-muted-foreground">{status ? TEXTS.emptyFiltered : TEXTS.empty}</p>
        {status ? (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              update((current) => writeStatusFilter(current, null));
              filterRef.current?.querySelector("button")?.focus();
            }}
          >
            {FILTER_TEXTS.clearAll}
          </Button>
        ) : (
          <Button asChild variant="outline" className="h-11">
            <Link to={CHURCH_EVENTS_PATH}>{TEXTS.viewEvents}</Link>
          </Button>
        )}
      </div>
    );
  };

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-6">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold outline-none md:text-3xl">{TEXTS.title}</h1>
          <p className="text-sm text-muted-foreground">{TEXTS.subtitle}</p>
        </div>
        {hasPending && (
          <Alert>
            <Clock className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{TEXTS.awaitingPayment}</AlertDescription>
          </Alert>
        )}
        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <div ref={filterRef} className="sm:w-56 [&_button]:h-11 lg:[&_button]:h-10">
              <SingleChoiceFilter
                legend={TEXTS.status}
                options={REGISTRATION_STATUS_OPTIONS}
                value={status}
                onChange={(next) => update((current) => writeStatusFilter(current, next))}
                variant="select"
                allLabel={TEXTS.statusAll}
              />
            </div>
            <p role="status" aria-busy={refreshing} className="text-sm text-muted-foreground">
              {data ? `${formatCount(data.total)} ${data.total === 1 ? TEXTS.count[0] : TEXTS.count[1]}` : ""}
            </p>
          </CardHeader>
          {renderRows()}
          {data && data.total > 0 && (
            <ListPagination
              page={list.params.page}
              pageSize={list.params.pageSize}
              total={data.total}
              itemLabel={TEXTS.count}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
            />
          )}
        </Card>
        <p className="text-sm text-muted-foreground">{REGISTRATION_TEXTS.done.noCancel}</p>
      </div>
      <ReceiptSheet registrationId={receiptOf} onClose={() => setReceiptOf(null)} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />
    </AppLayout>
  );
};

export default MyRegistrations;
