// Um inscrito da aba Inscritos (T17). O professor recebe só o nome, o estado e a matrícula (ESC-16): o resto
// fica em `details`, que para ele não existe. Sem React.

import type { Database } from "@/integrations/supabase/types";
import { formatSpDate, formatSpDateTime } from "@/lib/dates/sao-paulo";
import { amountText } from "@/lib/enrollment/price";
import { formatCpf } from "@/lib/members/identifiers";
import { cellOptionLabel } from "@/lib/registration/labels";
import type { EnrollmentStep, ReceiptMethod, RegistrationKind, RegistrationStatus } from "@/lib/registration/types";
import { REGISTRANTS_TEXTS } from "./texts";

const TEXTS = REGISTRANTS_TEXTS.row;

type Functions = Database["public"]["Functions"];
type Nullable<Row, Key extends keyof Row> = Omit<Row, Key> & { [Field in Key]: Row[Field] | null };

// O gerador de tipos não marca as colunas que vêm nulas.
export type ManagerRow = Nullable<
  Functions["registrations_list"]["Returns"][number],
  | "cancel_reason" | "cancelled_at" | "cancelled_by_name" | "cell_id" | "cell_leader_name" | "cell_meeting_day" | "cell_neighborhood"
  | "confirmed_at" | "enrollment_id" | "enrollment_status" | "enrollment_step" | "expires_at" | "member_cpf" | "ministry_name"
  | "receipt_method" | "receipt_number" | "registered_by_name" | "step_reason"
>;
export type TeacherRow = Nullable<Functions["class_registrations_teacher_list"]["Returns"][number], "enrollment_step">;

export interface RegistrantDetails {
  /** Nulo também para quem não vê dados sensíveis (INS-22). */
  cpf: string | null;
  amount: number;
  receiptNumber: string | null;
  receiptMethod: ReceiptMethod | null;
  /** O prazo da vaga de quem ainda não pagou. */
  expiresAt: string | null;
  stepReason: string | null;
  isStudent: boolean;
  isApproved: boolean;
  /** Paga e ainda sem devolução: o banco não recusa nem cancela antes dela. */
  refundDue: boolean;
  /** "Inscrito por Carla · em 02/01/2027". */
  origin: string;
  /** "G12 João e Maria" ou "Convidado(a)". */
  ministry: string | null;
  cellId: string | null;
  cellLabel: string | null;
  cancelled: { date: string; by: string | null; reason: string | null } | null;
}

export interface Registrant {
  id: string;
  name: string;
  inConsolidation: boolean;
  deleted: boolean;
  isSelf: boolean;
  status: RegistrationStatus;
  step: EnrollmentStep | null;
  details: RegistrantDetails | null;
}

export const fromTeacherRow = (row: TeacherRow): Registrant => ({
  id: row.id,
  name: row.member_name,
  inConsolidation: row.member_in_consolidation,
  deleted: row.member_deleted,
  isSelf: row.is_self,
  status: row.status,
  step: row.enrollment_step,
  details: null,
});

function originOf(row: ManagerRow): string {
  const who = row.channel === "public" ? TEXTS.withoutLogin : row.registered_by_name && TEXTS.registeredBy(row.registered_by_name);
  const date = formatSpDate(row.created_at);
  return [who, date && TEXTS.on(date)].filter(Boolean).join(" · ");
}

export function fromManagerRow(row: ManagerRow): Registrant {
  return {
    id: row.id,
    name: row.member_name,
    inConsolidation: row.member_in_consolidation,
    deleted: row.member_deleted,
    isSelf: row.is_self,
    status: row.status,
    step: row.enrollment_step,
    details: {
      cpf: row.member_cpf && formatCpf(row.member_cpf),
      amount: row.amount,
      receiptNumber: row.receipt_number,
      receiptMethod: row.receipt_method,
      expiresAt: row.expires_at,
      stepReason: row.step_reason,
      isStudent: row.enrollment_id !== null,
      isApproved: row.enrollment_status === "approved",
      refundDue: row.refund_due,
      origin: originOf(row),
      ministry: row.ministry_name ? TEXTS.ministry(row.ministry_name) : row.declared_guest ? TEXTS.guest : null,
      cellId: row.cell_id,
      cellLabel:
        row.cell_id && row.cell_leader_name
          ? cellOptionLabel({
              cell_id: row.cell_id,
              leader_name: row.cell_leader_name,
              meeting_day: row.cell_meeting_day,
              neighborhood: row.cell_neighborhood,
            })
          : null,
      cancelled: row.cancelled_at
        ? { date: formatSpDate(row.cancelled_at) ?? "", by: row.cancelled_by_name, reason: row.cancel_reason }
        : null,
    },
  };
}

/** A expirada e a cancelada não ocupam vaga nem têm ações. */
export const isActive = ({ status }: Registrant): boolean => status === "pending_payment" || status === "confirmed";

/** Espera a aprovação, ou a matrícula não pôde ser feita e pode ser tentada de novo. */
export const awaitsEnrollment = (registrant: Registrant): boolean =>
  isActive(registrant) && (registrant.step === "awaiting_approval" || registrant.step === "pending");

/** O valor, e o prazo da vaga de quem ainda não pagou; gratuita e isenta têm o selo. */
export function amountLine({ amount, expiresAt }: RegistrantDetails): string | null {
  if (amount === 0) return null;
  const until = formatSpDateTime(expiresAt);
  return [amountText(amount), until && TEXTS.holdUntil(`${until.date} às ${until.time}`)].filter(Boolean).join(" · ");
}

export type RegistrantAction = "approve" | "refuse" | "cancel";

/**
 * O que o gestor pode fazer com uma inscrição. Recusar e cancelar uma paga dependem da devolução, que
 * ainda não se marca por aqui: o banco recusaria.
 */
export function registrantActions(registrant: Registrant, { kind, canChange }: { kind: RegistrationKind; canChange: boolean }): RegistrantAction[] {
  const { details } = registrant;
  if (!canChange || !details || !isActive(registrant)) return [];
  const awaits = kind === "class" && awaitsEnrollment(registrant);
  return [
    ...(awaits ? (["approve"] as const) : []),
    ...(awaits && !details.refundDue ? (["refuse"] as const) : []),
    ...(details.refundDue ? [] : (["cancel"] as const)),
  ];
}

/** O id do nome na lista: ele recebe o foco quando a ação da pessoa some depois de resolvida. */
export const registrantNameId = (registrantId: string): string => `registrant-name-${registrantId}`;
