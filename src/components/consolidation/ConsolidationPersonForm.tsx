import { useEffect, useId, useRef, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { MemberAddressSection } from "@/components/members/MemberAddressSection";
import { MemberFormDialog } from "@/components/members/MemberFormDialog";
import { MemberPersonalSection } from "@/components/members/MemberPersonalSection";
import { FormTopAlert } from "@/components/schools/FormTopAlert";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Separator } from "@/components/ui/separator";
import { useConsolidationPerson } from "@/hooks/use-consolidation";
import { useSaveConsolidationPerson, type ConsolidationSaveResult } from "@/hooks/use-consolidation-writes";
import { useMemberFormErrors } from "@/hooks/use-member-form-errors";
import { useToast } from "@/hooks/use-toast";
import { memberSaveFailureMessage, ministryFieldsView } from "@/lib/access/member-form";
import { AUDIT_SAVE_TEXTS } from "@/lib/audit/texts";
import { toMemberFormRow, type ConsolidationPerson } from "@/lib/consolidation/person";
import { REGISTRATION_SOURCE_FIELD, registrationSourceText } from "@/lib/consolidation/sources";
import { CONSOLIDATION_TEXTS } from "@/lib/consolidation/texts";
import { spToday } from "@/lib/dates/sao-paulo";
import { changedMemberFields } from "@/lib/members/changes";
import { refusalFieldsShown, shownErrorCount } from "@/lib/members/form-errors";
import { memberFormResolver, type MemberFormContext } from "@/lib/members/form-resolver";
import {
  initialMemberFormFields,
  isMemberFormDirty,
  memberWriteValues,
  storedMemberValues,
  storedRuleValues,
  type MemberFormFields,
} from "@/lib/members/form-values";
import { MEMBER_FORM_LAYOUT_TEXTS as LAYOUT } from "@/lib/members/texts";
import { legacyWarnings, visibleLegacyWarnings } from "@/lib/members/validation";

const TEXTS = CONSOLIDATION_TEXTS.edit;

// Sem o bloco ministerial, a função e a conta: a pessoa ainda não é membro (GER-07).
// O celular e o e-mail são sempre editáveis (INS-22); o que a tela não mostra vem nulo dos dois lados
// da comparação e nunca vai no envio.
const WRITE_OPTIONS = { sensitiveVisible: true, canEditMinistry: false, includeRole: false };
const NO_ROLE = { required: false, initial: null };
const VISIBILITY = {
  sensitiveVisible: true,
  canEditMinistry: false,
  pastorSwitch: false,
  leaderShown: false,
  baptismDateShown: false,
  roleSelect: false,
};

interface DialogProps {
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

function PersonForm({ person, onClose, onCloseAutoFocus }: DialogProps & { person: ConsolidationPerson }) {
  const { toast } = useToast();
  const formId = `${useId()}-consolidation-person`;
  const [row] = useState(() => toMemberFormRow(person));
  const [initialFields] = useState(() => initialMemberFormFields(row));
  const [today] = useState(() => spToday());
  const sensitiveVisible = person.sensitive_visible;
  const view = ministryFieldsView({ seesWholeChurch: false, isNew: false, saved: row });
  const context: MemberFormContext = {
    validation: {
      stored: storedRuleValues(row),
      memberId: row.id,
      today,
      sensitiveVisible: true,
      cpfHidden: !sensitiveVisible,
      canEditMinistry: false,
      seesWholeChurch: false,
    },
    view,
    role: NO_ROLE,
  };
  const form = useForm<MemberFormFields, MemberFormContext>({
    defaultValues: initialFields,
    resolver: memberFormResolver,
    context,
    reValidateMode: "onSubmit",
    shouldFocusError: false,
  });
  const errors = useMemberFormErrors(form, context);
  const values = form.watch();
  const legacy = legacyWarnings(storedRuleValues(row), { sensitiveVisible: true, readOnly: false, today });
  // Sem ver o CPF, a tela não sabe se falta um identificador; o aviso do celular vale igual.
  if (!sensitiveVisible) delete legacy.identification;
  const warnings = visibleLegacyWarnings(legacy, storedRuleValues(row), values);

  const save = useSaveConsolidationPerson();
  const busy = save.isPending;
  const [topMessage, setTopMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failure && !busy) primaryRef.current?.focus();
  }, [failure, busy]);

  const showResult = (result: ConsolidationSaveResult) => {
    switch (result.kind) {
      case "saved":
      case "unchanged":
        toast({ title: result.kind === "saved" ? TEXTS.done : AUDIT_SAVE_TEXTS.unchanged });
        onClose();
        return;
      case "gone":
        toast({ title: TEXTS.gone });
        onClose();
        return;
      case "gate":
        onClose();
        return;
      case "refused": {
        const shown = refusalFieldsShown(result.refusal.fields, VISIBILITY);
        if (Object.keys(shown).length > 0) errors.showServerErrors(shown);
        else setTopMessage(result.refusal.message);
        return;
      }
      case "failed":
        setFailure(memberSaveFailureMessage(result.cause));
    }
  };

  const submit = form.handleSubmit(
    async (fields) => {
      if (busy) return;
      setTopMessage(null);
      setFailure(null);
      const patch = changedMemberFields(storedMemberValues(row, null), memberWriteValues(fields, view, null), WRITE_OPTIONS);
      showResult(await save.save({ memberId: row.id, patch }));
    },
    () => errors.focusFirstError(),
  );

  return (
    <MemberFormDialog
      title={TEXTS.title}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      actions={{
        formId,
        primaryLabel: LAYOUT.buttons.save,
        busyLabel: LAYOUT.buttons.saving,
        busy,
        disabled: false,
        errorCount: shownErrorCount(errors.shown),
        failure,
        primaryRef,
        isDirty: () => isMemberFormDirty(initialFields, form.getValues(), view, WRITE_OPTIONS),
      }}
    >
      <FormProvider {...form}>
        <form id={formId} noValidate onSubmit={submit} className="space-y-6">
          <FormTopAlert message={topMessage} />
          <p className="break-words text-sm text-muted-foreground">
            {REGISTRATION_SOURCE_FIELD}:{" "}
            <span className="font-medium text-foreground">
              {registrationSourceText(person.registration_source, person.registration_source_name)}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">{LAYOUT.requiredNote}</p>
          <MemberPersonalSection
            ui={{ readOnly: false, errors: errors.shown, warnings, onBlurCheck: errors.checkOnBlur }}
            today={today}
            sensitiveVisible={sensitiveVisible}
            contactHint={TEXTS.contactHint}
            spouse={null}
          />
          {sensitiveVisible && (
            <>
              <Separator />
              <MemberAddressSection readOnly={false} />
            </>
          )}
        </form>
      </FormProvider>
    </MemberFormDialog>
  );
}

/** "Editar dados" (T19, INS-22): os dados pessoais do formulário de membro, lidos pela `consolidation_person`. */
export function ConsolidationPersonForm({ memberId, onClose, onCloseAutoFocus }: DialogProps & { memberId: string }) {
  const { data: person, isPending, isError, refetch } = useConsolidationPerson(memberId);
  // A troca do diálogo do carregando pelo do formulário não devolve o foco a quem abriu (WCAG 2.4.3).
  const loaded = useRef(false);
  loaded.current = !!person;
  if (person) return <PersonForm person={person} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus} />;
  return (
    <MemberFormDialog
      title={TEXTS.title}
      onClose={onClose}
      onCloseAutoFocus={(event) => {
        if (loaded.current) event.preventDefault();
        else onCloseAutoFocus(event);
      }}
    >
      {isPending ? (
        <LoadingBlocks count={3} className="h-10 w-full" />
      ) : isError ? (
        <LoadFailed what={TEXTS.loadWhat} onRetry={() => void refetch()} />
      ) : (
        <p className="text-sm">{TEXTS.gone}</p>
      )}
    </MemberFormDialog>
  );
}
