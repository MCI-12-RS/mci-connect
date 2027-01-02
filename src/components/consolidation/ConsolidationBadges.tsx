import { Signpost, UserRound } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { REGISTRATION_SOURCE_LABELS, type RegistrationSource } from "@/lib/consolidation/sources";
import { IN_CONSOLIDATION_LABEL } from "@/lib/consolidation/texts";

// Os badges da consolidação e da origem do cadastro (P6, GER-07 e GER-08): ícone e texto.

/** Quem foi cadastrado por uma inscrição e ainda não é membro. */
export function InConsolidationBadge() {
  return (
    <StatusBadge tone="muted" icon={UserRound} className="whitespace-nowrap">
      {IN_CONSOLIDATION_LABEL}
    </StatusBadge>
  );
}

/** Como o cadastro nasceu: "Inscrição em turma", "Cadastro manual"… */
export function RegistrationSourceBadge({ source }: { source: RegistrationSource }) {
  return (
    <Badge variant="outline" className="gap-1 whitespace-nowrap">
      <Signpost className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {REGISTRATION_SOURCE_LABELS[source]}
    </Badge>
  );
}
