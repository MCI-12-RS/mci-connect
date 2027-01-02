import { useId, useState, type FormEvent } from "react";
import { Info, X } from "lucide-react";
import { InConsolidationBadge } from "@/components/consolidation/ConsolidationBadges";
import { FormDialog } from "@/components/form/FormDialog";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { LoadFailed, LoadingBlocks, SearchField } from "@/components/schools/SchoolScreenParts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { usePersonOptions } from "@/hooks/use-person-options";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useEnrollMembers } from "@/hooks/use-school-writes";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useToast } from "@/hooks/use-toast";
import type { RefusedItem } from "@/lib/schools/errors";
import { enrollBlockReason, enrollNote } from "@/lib/schools/person-options";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.enroll;
const SEARCH_DELAY_MS = 300;

interface EnrollDialogProps {
  classId: string;
  /** A turma cobra inscrição: a matrícula direta não passa pelo pagamento. */
  isPaid: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Matricular alunos (T8, P5): a busca no servidor, quem não pode vem desabilitado com o motivo, e a
 * matrícula é tudo ou nada. Recusado o lote, a escolha fica, e um toque retira os recusados.
 */
export function EnrollDialog({ classId, isPaid, onClose, onCloseAutoFocus }: EnrollDialogProps) {
  const formId = useId();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(new Map());
  const [refused, setRefused] = useState<readonly RefusedItem[]>([]);
  const people = usePersonOptions({ purpose: "student", search: term, classId, enabled: true });
  const rows = people.data?.pages.flatMap((page) => page.items) ?? [];

  const enroll = useEnrollMembers();
  const result = useSchoolFormResult({ onClose, busy: enroll.isPending });

  const toggle = (id: string, name: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Map(current);
      if (checked) next.set(id, name);
      else next.delete(id);
      return next;
    });
  // A recusa traz um item por problema; a pessoa aparece uma vez, com todos os motivos.
  const showRefused = (items: readonly RefusedItem[]) => {
    const byPerson = new Map<string, RefusedItem>();
    for (const item of items) {
      const previous = byPerson.get(item.id);
      byPerson.set(item.id, previous ? { ...previous, message: `${previous.message} ${item.message}` } : item);
    }
    setRefused([...byPerson.values()]);
  };
  // Os recusados que continuam na seleção: o aviso some quando o último sai.
  const pendingRefused = refused.filter((item) => selected.has(item.id));
  const removeRefused = () => {
    const ids = new Set(refused.map((item) => item.id));
    setSelected((current) => new Map([...current].filter(([id]) => !ids.has(id))));
    setRefused([]);
    document.getElementById(`${formId}-search`)?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (enroll.isPending || selected.size === 0) return;
    result.reset();
    setRefused([]);
    const response = await enroll.send({ classId, memberIds: [...selected.keys()] });
    if (response.kind === "refused" && response.refusal.items.length > 0) {
      showRefused(response.refusal.items);
      return;
    }
    result.settle(response, (count) => {
      toast({ title: TEXTS.done(count) });
      onClose();
    });
  };

  const renderPeople = () => {
    if (people.isError && !people.data) return <LoadFailed what={TEXTS.what} onRetry={() => void people.refetch()} />;
    if (people.isPending) return <LoadingBlocks className="h-12 w-full" />;
    if (rows.length === 0) {
      return <p className="py-4 text-sm">{TEXTS.empty}</p>;
    }
    return (
      <>
        <ul className={cn("divide-y", search.trim() !== term && "opacity-60")}>
          {rows.map((person) => {
            const reason = enrollBlockReason(person);
            const note = reason ?? enrollNote(person);
            const inputId = `${formId}-${person.member_id}`;
            return (
              <li key={person.member_id}>
                <label
                  htmlFor={inputId}
                  className={cn("flex min-h-12 items-center gap-3 py-2 text-sm", reason ? "cursor-not-allowed" : "cursor-pointer")}
                >
                  <Checkbox
                    id={inputId}
                    className="h-5 w-5"
                    disabled={!!reason || enroll.isPending}
                    checked={selected.has(person.member_id)}
                    onCheckedChange={(checked) => toggle(person.member_id, person.name, checked === true)}
                    aria-describedby={note ? `${inputId}-note` : undefined}
                  />
                  <span className="min-w-0">
                    <span className={cn("block break-words", reason && "text-muted-foreground")}>{person.name}</span>
                    {person.in_consolidation && <InConsolidationBadge />}
                    {note && (
                      <span id={`${inputId}-note`} className="block break-words text-xs text-muted-foreground">
                        {note}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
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
    <FormDialog
      title={TEXTS.title}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit(selected.size),
        busyLabel: TEXTS.busy,
        busy: enroll.isPending,
        disabled: selected.size === 0,
        errorCount: 0,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty: () => selected.size > 0,
      }}
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <FormTopAlert message={result.topMessage} />
        {isPaid && (
          <Alert role="note">
            <Info className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{TEXTS.paidNotice}</AlertDescription>
          </Alert>
        )}
        {pendingRefused.length > 0 && (
          <FormTopAlert message={TEXTS.refused}>
            <ul className="list-disc space-y-1 pl-5">
              {pendingRefused.map((item) => (
                <li key={item.id} className="break-words">
                  {item.name}: {item.message}
                </li>
              ))}
            </ul>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={removeRefused}>
              {TEXTS.removeRefused(pendingRefused.length)}
            </Button>
          </FormTopAlert>
        )}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <SearchField id={`${formId}-search`} label={TEXTS.search} value={search} onChange={setSearch} />
            {renderPeople()}
          </div>
          {/* No celular, os escolhidos ficam depois da lista, que não pode sair do lugar a cada toque; a contagem está no botão. */}
          <section aria-labelledby={`${formId}-selected`} className={cn("min-w-0 space-y-2", selected.size === 0 && "max-md:hidden")}>
            <h3 id={`${formId}-selected`} role="status" className="font-sans text-sm font-medium">
              {TEXTS.selected(selected.size)}
            </h3>
            <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto md:max-h-none">
              {[...selected].map(([id, name]) => (
                <li key={id} className="max-w-full">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 max-w-full gap-1 rounded-full px-3 font-normal md:h-9"
                    disabled={enroll.isPending}
                    aria-label={TEXTS.removeSelected(name)}
                    onClick={() => toggle(id, name, false)}
                  >
                    <span className="truncate">{name}</span>
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </form>
    </FormDialog>
  );
}
