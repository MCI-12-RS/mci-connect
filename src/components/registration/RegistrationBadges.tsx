import { Ban, CheckCircle2, CircleAlert, CircleDot, Clock, Lock, PenLine, Tag, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import StatusBadge, { type StatusTone } from "@/components/StatusBadge";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { EnrollmentStep, ReceiptMethod, RegistrationPage, RegistrationStatus } from "@/lib/registration/types";

// Os badges da inscrição (P6 de Escolas e Eventos): ícone e texto, nunca só a cor.

const TEXTS = REGISTRATION_TEXTS.badges;

interface BadgeLook {
  tone: StatusTone;
  icon: LucideIcon;
}

const STATUS: Readonly<Record<RegistrationStatus, BadgeLook>> = {
  pending_payment: { tone: "warning", icon: Clock },
  confirmed: { tone: "success", icon: CheckCircle2 },
  expired: { tone: "muted", icon: TimerOff },
  cancelled: { tone: "destructive", icon: XCircle },
};

const ENROLLMENT: Readonly<Record<EnrollmentStep, BadgeLook>> = {
  awaiting_approval: { tone: "warning", icon: Clock },
  pending: { tone: "warning", icon: CircleAlert },
  enrolled: { tone: "success", icon: CheckCircle2 },
};

/** "Aguardando pagamento", "Confirmada", "Expirada" ou "Cancelada". */
export const RegistrationStatusBadge = ({ status }: { status: RegistrationStatus }) => (
  <StatusBadge {...STATUS[status]}>{TEXTS[status]}</StatusBadge>
);

/** "Aguardando aprovação", "Matrícula pendente" ou "Matriculado(a)". */
export const EnrollmentStepBadge = ({ step }: { step: EnrollmentStep }) => <StatusBadge {...ENROLLMENT[step]}>{TEXTS[step]}</StatusBadge>;

/** "Isento(a)" ou "Gratuito"; nos pagos, nada. */
export const FreeOfChargeBadge = ({ method }: { method: ReceiptMethod | null }) =>
  method === "exempt" || method === "free" ? (
    <StatusBadge tone="muted" icon={Tag}>
      {TEXTS[method]}
    </StatusBadge>
  ) : null;

/** O aluno matriculado pela coordenação, sem inscrição (ESC-11). */
export const DirectEnrollmentBadge = () => (
  <StatusBadge tone="muted" icon={PenLine}>
    {TEXTS.direct}
  </StatusBadge>
);

/** As inscrições da turma ou do evento: abertas, esgotadas, encerradas ou evento cancelado. */
export function TargetStateBadge({ page }: { page: Pick<RegistrationPage, "state" | "blocked"> }) {
  if (page.state === "cancelled") return <StatusBadge tone="destructive" icon={XCircle}>{TEXTS.eventCancelled}</StatusBadge>;
  if (page.blocked?.code === "sold_out") return <StatusBadge tone="warning" icon={Ban}>{TEXTS.soldOut}</StatusBadge>;
  if (page.state !== "open" || page.blocked) return <StatusBadge tone="muted" icon={Lock}>{TEXTS.closed}</StatusBadge>;
  return <StatusBadge tone="success" icon={CircleDot}>{TEXTS.open}</StatusBadge>;
}
