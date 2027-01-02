import { useId, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ReadOnlyValue } from "@/components/members/FormFieldParts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMember } from "@/hooks/use-member";
import { useMemberSave } from "@/hooks/use-member-save";
import { usePersonForm } from "@/hooks/use-person-form";
import { REGISTRATION_QUERY_ROOT } from "@/hooks/use-registration-page";
import { useSlowPending } from "@/hooks/use-slow-pending";
import { memberSaveFailureMessage } from "@/lib/access/member-form";
import { SAVE_TEXTS } from "@/lib/hierarchy/texts";
import type { MemberRow } from "@/lib/members/fields";
import { ownDataPatch, ownPersonValues } from "@/lib/registration/own-data";
import { reviewRows } from "@/lib/registration/person-form";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import { ActionAlert, FlowStep, SubmitFooter } from "./FlowStep";
import { OwnDataFields } from "./PersonFields";

const TEXTS = REGISTRATION_TEXTS.own;
const STEP = { step: 2, total: 3 };

interface OwnDataStepProps {
  memberId: string;
  today: string;
  canEdit: boolean;
  /** Falta dado obrigatório no cadastro (INS-10). */
  incomplete: boolean;
  onBack: () => void;
  onContinue: () => void;
}

/** "Meus dados" (INS-09): o próprio cadastro, editável ou só para conferir. */
export function OwnDataStep({ memberId, ...props }: OwnDataStepProps) {
  const member = useMember(memberId);
  if (member.data) return props.canEdit ? <EditOwnData member={member.data} {...props} /> : <ReadOwnData member={member.data} {...props} />;
  return (
    <FlowStep title={TEXTS.title} progress={STEP} onBack={props.onBack}>
      {member.isPending ? (
        <Skeleton className="h-64 w-full" aria-busy="true" />
      ) : (
        <>
          <ActionAlert>{TEXTS.loadFailed}</ActionAlert>
          <Button type="button" variant="outline" className="h-11" onClick={() => void member.refetch()}>
            {REGISTRATION_TEXTS.tryAgain}
          </Button>
        </>
      )}
    </FlowStep>
  );
}

type OwnDataProps = Omit<OwnDataStepProps, "memberId"> & { member: MemberRow };

const OwnMinistry = ({ member }: { member: MemberRow }) => <ReadOnlyValue label={TEXTS.ministry} value={member.g12_name ?? TEXTS.noMinistry} />;

function ReadOwnData({ member, incomplete, onBack, onContinue }: OwnDataProps) {
  return (
    <FlowStep
      title={TEXTS.title}
      progress={STEP}
      onBack={onBack}
      footer={
        <>
          {incomplete && <ActionAlert>{TEXTS.incomplete}</ActionAlert>}
          <Button type="button" className="h-11 w-full" disabled={incomplete} onClick={onContinue}>
            {REGISTRATION_TEXTS.continue}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{TEXTS.readOnly}</p>
      <div className="space-y-4">
        {reviewRows({ ...ownPersonValues(member), ministry: null }).map(({ label, value }) => (
          <ReadOnlyValue key={label} label={label} value={value} />
        ))}
        <OwnMinistry member={member} />
      </div>
    </FlowStep>
  );
}

function EditOwnData({ member, today, onBack, onContinue }: OwnDataProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  // O que abriu o formulário: uma releitura no meio da edição não muda a comparação.
  const [stored] = useState(member);
  const form = usePersonForm({ mode: "own", today, initial: ownPersonValues(stored), idPrefix: "own" });
  const { save, isPending } = useMemberSave();
  const slow = useSlowPending(isPending);
  const [failure, setFailure] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    if (isPending || !form.check()) return;
    const result = await save({ kind: "update", memberId: stored.id ?? "", patch: ownDataPatch(stored, form.values), loadedUpdatedAt: stored.updated_at });
    switch (result?.kind) {
      case "saved":
        void queryClient.invalidateQueries({ queryKey: REGISTRATION_QUERY_ROOT });
        return onContinue();
      case "unchanged":
        return onContinue();
      case "refused": {
        const fields = Object.entries(result.refusal.fields);
        const shown = fields.length > 0 && fields.every(([field, message]) => form.showRefusal({ code: "", message: message ?? "", fields: [field] }));
        return shown ? undefined : setFailure(result.refusal.message);
      }
      case "failed":
        return setFailure(memberSaveFailureMessage(result.cause));
      case "gone":
        return setFailure(TEXTS.loadFailed);
    }
  };

  return (
    <FlowStep
      title={TEXTS.title}
      progress={STEP}
      onBack={isPending ? undefined : onBack}
      footer={
        <SubmitFooter
          formId={formId}
          label={REGISTRATION_TEXTS.continue}
          busyLabel={TEXTS.saving}
          busy={isPending}
          errorCount={form.errorCount}
          failure={failure}
          slowText={slow ? SAVE_TEXTS.stillSaving : null}
        />
      }
    >
      <p className="text-sm text-muted-foreground">{TEXTS.savesToMember}</p>
      <form id={formId} onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
        <OwnMinistry member={member} />
        <OwnDataFields form={form} />
      </form>
    </FlowStep>
  );
}
