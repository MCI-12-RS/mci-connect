import { useId, useState } from "react";
import { InConsolidationBadge } from "@/components/consolidation/ConsolidationBadges";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePersonOptions } from "@/hooks/use-person-options";
import { REGISTRANTS_TEXTS } from "@/lib/registrants/texts";
import type { PickedOption } from "@/lib/registration/person-form";
import { cn } from "@/lib/utils";
import type { RegistrationTarget } from "@/services/registration/public";

const TEXTS = REGISTRANTS_TEXTS.register;
const SEARCH_DELAY_MS = 300;

interface PersonSearchProps {
  target: RegistrationTarget;
  searchId: string;
  value: PickedOption | null;
  onChange: (person: PickedOption) => void;
  disabled: boolean;
  /** Ninguém foi escolhido ao enviar (P22). */
  error: string | null;
}

/** O seletor de uma pessoa já cadastrada (P5): a busca é no servidor, e quem não pode vem com o motivo. */
export function PersonSearch({ target, searchId, value, onChange, disabled, error }: PersonSearchProps) {
  const id = useId();
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const people = usePersonOptions({
    purpose: "registration",
    search: term,
    classId: target.kind === "class" ? target.id : null,
    eventId: target.kind === "event" ? target.id : null,
    enabled: true,
  });
  const rows = people.data?.pages.flatMap((page) => page.items) ?? [];

  const renderPeople = () => {
    if (people.isError && !people.data) return <LoadFailed what={TEXTS.peopleWhat} onRetry={() => void people.refetch()} />;
    if (people.isPending) return <LoadingBlocks className="h-12 w-full" />;
    if (rows.length === 0) return <p className="py-4 text-sm">{TEXTS.empty}</p>;
    return (
      <>
        <RadioGroup
          aria-label={TEXTS.people}
          value={value?.id ?? ""}
          onValueChange={(personId) => {
            const person = rows.find((row) => row.member_id === personId);
            if (person) onChange({ id: person.member_id, label: person.name });
          }}
          className={cn("gap-0 divide-y", search.trim() !== term && "opacity-60")}
        >
          {rows.map((person) => {
            const inputId = `${id}-${person.member_id}`;
            const reason = person.block_message;
            return (
              <label
                key={person.member_id}
                htmlFor={inputId}
                className={cn("flex min-h-12 items-center gap-3 py-2 text-sm", reason ? "cursor-not-allowed" : "cursor-pointer")}
              >
                <RadioGroupItem
                  id={inputId}
                  value={person.member_id}
                  disabled={!!reason || disabled}
                  aria-describedby={reason ? `${inputId}-reason` : undefined}
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className={cn("flex flex-wrap items-center gap-2 break-words", reason && "text-muted-foreground")}>
                    {person.name}
                    {person.in_consolidation && <InConsolidationBadge />}
                  </span>
                  {reason && (
                    <span id={`${inputId}-reason`} className="block break-words">
                      {reason}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </RadioGroup>
        {people.hasNextPage && (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={people.isFetchingNextPage}
            onClick={() => void people.fetchNextPage()}
          >
            {people.isFetchingNextPage ? TEXTS.loading : TEXTS.loadMore}
          </Button>
        )}
      </>
    );
  };

  return (
    <div className="space-y-3">
      <SearchField id={searchId} label={TEXTS.search} value={search} onChange={setSearch} error={error} />
      {/* A busca pode tirar a pessoa escolhida da lista: ela continua dita aqui. */}
      <p role="status" className="break-words text-sm font-medium empty:hidden">
        {value && TEXTS.chosen(value.label)}
      </p>
      {renderPeople()}
    </div>
  );
}
