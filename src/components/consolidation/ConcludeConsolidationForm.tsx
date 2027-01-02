import { useId, useState, type FormEvent } from "react";
import { FormDialog } from "@/components/form/FormDialog";
import { FieldMessages } from "@/components/members/FieldMessages";
import { ReadOnlyValue } from "@/components/members/FormFieldParts";
import { FIELD_BLOCK } from "@/components/members/member-form-ui";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { Label } from "@/components/ui/label";
import { useConsolidationLeaderOptions, type LeaderOptionRow } from "@/hooks/use-consolidation";
import { useConcludeConsolidation } from "@/hooks/use-consolidation-writes";
import { useDraftForm } from "@/hooks/use-draft-form";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import { useSchoolFormResult } from "@/hooks/use-school-form-result";
import { useToast } from "@/hooks/use-toast";
import { fieldA11yProps } from "@/lib/a11y";
import { CONSOLIDATION_TEXTS } from "@/lib/consolidation/texts";
import { SCHOOL_DIALOG_TEXTS, SCHOOLS_TEXTS } from "@/lib/schools/texts";
import type { SelectOption } from "@/lib/selectors";

const TEXTS = CONSOLIDATION_TEXTS.conclude;
const LEADER_ID = "consolidation-leader";

interface ConcludeForm {
  leader: SelectOption | null;
}
type ConcludeField = "leader_id";
const FIELDS: readonly ConcludeField[] = ["leader_id"];

const toLeaderOption = (leader: LeaderOptionRow): SelectOption => ({ value: leader.member_id, label: leader.name });

const validate = ({ leader }: ConcludeForm): Partial<Record<ConcludeField, string>> =>
  leader ? {} : { leader_id: TEXTS.leaderRequired };

interface LeaderSelectProps {
  value: SelectOption | null;
  onChange: (leader: SelectOption | null) => void;
  isDisabled: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** O líder: os membros ativos da igreja toda, só com o nome (INS-21). */
function LeaderSelect(props: LeaderSelectProps) {
  const search = useSelectSearch();
  const query = useConsolidationLeaderOptions({ search: search.term, enabled: search.isMenuOpen });
  const pagination = useOptionsPagination(query, toLeaderOption);
  return (
    <PaginatedSelect
      {...props}
      inputId={LEADER_ID}
      search={search}
      pagination={pagination}
      placeholder={TEXTS.leaderPlaceholder}
      noResultsLabel={TEXTS.noLeaders}
      isClearable={false}
      aria-required
    />
  );
}

interface ConcludeConsolidationFormProps {
  person: { id: string; name: string };
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** "Concluir consolidação" (T19, GER-07, UX-EE-43): a pessoa vira membro, com o líder escolhido e conta de acesso. */
export function ConcludeConsolidationForm({ person, onClose, onCloseAutoFocus }: ConcludeConsolidationFormProps) {
  const formId = `${useId()}-conclude`;
  const { toast } = useToast();
  const [opening] = useState<ConcludeForm>({ leader: null });
  const form = useDraftForm<ConcludeForm, ConcludeField>({ opening, validate, fields: FIELDS, fieldId: () => LEADER_ID });
  const { leader } = form.values;
  const conclude = useConcludeConsolidation();
  const result = useSchoolFormResult({
    form: { fields: FIELDS, showServerError: form.showServerError },
    onClose,
    busy: conclude.isPending,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (conclude.isPending) return;
    result.reset();
    if (!form.check() || !leader) return;
    const sent = await conclude.send({ memberId: person.id, leaderId: leader.value });
    if (sent.kind === "gone") {
      // Outra pessoa a concluiu ou excluiu: não há mais o que concluir.
      toast({ title: sent.message });
      onClose();
      return;
    }
    result.settle(sent, () => {
      toast({ title: TEXTS.done });
      onClose();
    });
  };

  return (
    <FormDialog
      title={TEXTS.title}
      texts={SCHOOL_DIALOG_TEXTS}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: TEXTS.submit,
        busyLabel: TEXTS.busy,
        busy: conclude.isPending,
        disabled: false,
        errorCount: form.errorCount,
        failure: result.failure,
        primaryRef: result.primaryRef,
        isDirty: () => leader !== null,
      }}
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} className="space-y-6">
        <FormTopAlert message={result.topMessage} />
        <p className="text-sm text-muted-foreground">{SCHOOLS_TEXTS.requiredNote}</p>
        <ReadOnlyValue label={TEXTS.person} value={person.name} />
        <div className={FIELD_BLOCK}>
          <Label htmlFor={LEADER_ID}>{TEXTS.leader}</Label>
          <LeaderSelect
            value={leader}
            onChange={(chosen) => form.update({ leader: chosen }, "leader_id")}
            isDisabled={conclude.isPending}
            {...fieldA11yProps(LEADER_ID, { error: form.errors.leader_id })}
          />
          <FieldMessages id={LEADER_ID} error={form.errors.leader_id} />
        </div>
        <p className="text-sm">{TEXTS.consequence}</p>
      </form>
    </FormDialog>
  );
}
