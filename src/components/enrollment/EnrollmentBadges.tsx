import { Ban, CircleDot, Lock, UserRound, XCircle, type LucideIcon } from "lucide-react";
import StatusBadge, { type StatusTone } from "@/components/StatusBadge";
import type { TargetState } from "@/lib/enrollment/target";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";

const STATES: Record<TargetState, { tone: StatusTone; icon: LucideIcon }> = {
  open: { tone: "success", icon: CircleDot },
  sold_out: { tone: "muted", icon: Ban },
  closed: { tone: "muted", icon: Lock },
  cancelled: { tone: "destructive", icon: XCircle },
};

/** "Inscrições abertas", "Esgotado", "Inscrições encerradas" ou "Cancelado" (T1, T2, T11). */
export function TargetStateBadge({ state }: { state: TargetState }) {
  return (
    <StatusBadge {...STATES[state]} className="whitespace-nowrap">
      {ENROLLMENT_TEXTS.states[state]}
    </StatusBadge>
  );
}

/** Quem veio de uma inscrição e ainda não é membro (GER-07). */
export function InConsolidationBadge() {
  return (
    <StatusBadge tone="muted" icon={UserRound} className="whitespace-nowrap">
      {ENROLLMENT_TEXTS.inConsolidation}
    </StatusBadge>
  );
}
