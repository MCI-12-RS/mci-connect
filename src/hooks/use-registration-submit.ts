import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { requestGate, requestSessionCheckOnDenied } from "@/lib/auth/session-check";
import { gateCode } from "@/lib/errors";
import { refreshAfterRegistrationWrite } from "@/lib/query-refresh";
import { failureFromError, readSubmitResult, type RegistrationOutcome } from "@/lib/registration/outcome";
import type { PersonPayload } from "@/lib/registration/person-form";
import { parseSituation, type RegistrationSituation } from "@/lib/registration/types";
import { REGISTRATION_TIMEOUT_MS, type RegistrationTarget } from "@/services/registration/public";

export interface RegistrationSubmitRequest {
  /** Um por tentativa de inscrição: reenviar não cria outra (INS-14). */
  registrationId: string;
  target: RegistrationTarget;
  channel: Database["public"]["Enums"]["registration_channel"];
  /** Alguém já cadastrado, pelo gestor ou professor (INS-28). */
  memberId?: string;
  /** Outra pessoa, com os dados dela (INS-11). */
  person?: PersonPayload;
  consentVersion?: string;
}

const REREAD_AFTER: readonly RegistrationOutcome<unknown>["kind"][] = ["ok", "refused", "try_again"];

async function submit({ registrationId, target, channel, memberId, person, consentVersion }: RegistrationSubmitRequest): Promise<RegistrationOutcome<RegistrationSituation>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REGISTRATION_TIMEOUT_MS);
  try {
    const { data, error } = await supabase
      .rpc("registration_submit", {
        _id: registrationId,
        _kind: target.kind,
        _target_id: target.id,
        _channel: channel,
        ...(memberId ? { _member_id: memberId } : {}),
        ...(person ? { _person: person } : {}),
        ...(consentVersion ? { _consent_version: consentVersion } : {}),
      })
      .abortSignal(controller.signal);
    if (!error) return readSubmitResult(data, (answer) => parseSituation(answer.registration));
    const gate = gateCode(error);
    if (gate) requestGate(gate);
    else requestSessionCheckOnDenied(error);
    return failureFromError(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A inscrição com login (`registration_submit`): a própria, a de outra pessoa ou a feita pelo gestor ou
 * professor. Não lança nas recusas: resolve com a resposta classificada. Relê o que as telas mostram também
 * na recusa (as vagas podem ter acabado) e sem resposta (a inscrição pode ter sido gravada).
 */
export function useRegistrationSubmit() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: submit,
    onSettled: (outcome) => {
      if (!outcome || REREAD_AFTER.includes(outcome.kind)) void refreshAfterRegistrationWrite(queryClient);
    },
  });
}
