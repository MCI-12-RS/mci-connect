import { Check, CheckCircle2, CircleDot, Clock, FileText, Lock, Minus, PauseCircle, RotateCcw, PenLine, X, XCircle, type LucideIcon } from "lucide-react";
import { InConsolidationBadge } from "@/components/consolidation/ConsolidationBadges";
import StatusBadge, { type StatusTone } from "@/components/StatusBadge";
import type { EnrollmentRow, EnrollmentStatus } from "@/lib/schools/fields";
import { inflectedGender, type ShownLessonState } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

// Os badges de Escolas e Turmas (ESC.02, P6): ícone e texto, nunca só a cor.

interface BadgeStyle {
  tone: StatusTone;
  icon: LucideIcon;
}

const STATUS_STYLES: Record<EnrollmentStatus, BadgeStyle> = {
  in_progress: { tone: "muted", icon: Clock },
  approved: { tone: "success", icon: CheckCircle2 },
  failed: { tone: "destructive", icon: XCircle },
};

const LESSON_STYLES: Record<ShownLessonState, BadgeStyle> = {
  present: { tone: "success", icon: Check },
  makeup: { tone: "success", icon: RotateCcw },
  absent: { tone: "destructive", icon: X },
  absent_justified: { tone: "warning", icon: FileText },
  not_recorded: { tone: "muted", icon: Minus },
};

/** A situação do aluno, flexionada pelo gênero quando ele é conhecido. */
export function EnrollmentStatusBadge({ status, gender }: { status: EnrollmentStatus | null; gender: string | null }) {
  if (!status) return null;
  return (
    <StatusBadge {...STATUS_STYLES[status]} className="whitespace-nowrap">
      {SCHOOLS_TEXTS.badges.status[status][inflectedGender(gender)]}
    </StatusBadge>
  );
}

/** A presença numa aula. */
export function LessonStateBadge({ state }: { state: ShownLessonState }) {
  return (
    <StatusBadge {...LESSON_STYLES[state]} className="whitespace-nowrap">
      {SCHOOLS_TEXTS.badges.attendance[state]}
    </StatusBadge>
  );
}

/** "Aberta" ou "Encerrada". */
export function ClassSituationBadge({ closed }: { closed: boolean }) {
  return closed ? (
    <StatusBadge tone="muted" icon={Lock} className="whitespace-nowrap">
      {SCHOOLS_TEXTS.classes.closed}
    </StatusBadge>
  ) : (
    <StatusBadge tone="success" icon={CircleDot} className="whitespace-nowrap">
      {SCHOOLS_TEXTS.classes.open}
    </StatusBadge>
  );
}

/** "Inativa"; na tabela, também "Ativa". */
export function SchoolStatusBadge({ active }: { active: boolean }) {
  return active ? (
    <StatusBadge tone="success">{SCHOOLS_TEXTS.schools.active}</StatusBadge>
  ) : (
    <StatusBadge tone="muted" icon={PauseCircle}>
      {SCHOOLS_TEXTS.schools.inactive}
    </StatusBadge>
  );
}

/** O aluno com o cadastro inativo. */
function InactiveStudentBadge({ gender }: { gender: string | null }) {
  return (
    <StatusBadge tone="muted" icon={PauseCircle}>
      {SCHOOLS_TEXTS.students.inactive[inflectedGender(gender)]}
    </StatusBadge>
  );
}

/** Os selos do aluno (T8): a situação, o cadastro inativo, Em Consolidação e, na turma com inscrições, a matrícula direta. */
export function StudentBadges({ student, showDirect }: { student: EnrollmentRow; showDirect: boolean }) {
  return (
    <>
      <EnrollmentStatusBadge status={student.status} gender={student.member_gender} />
      {student.member_is_active === false && <InactiveStudentBadge gender={student.member_gender} />}
      {student.member_in_consolidation && <InConsolidationBadge />}
      {showDirect && student.is_direct && (
        <StatusBadge tone="muted" icon={PenLine} className="whitespace-nowrap">
          {SCHOOLS_TEXTS.students.direct}
        </StatusBadge>
      )}
    </>
  );
}

/** A certificação concedida pelo gestor, sem turma (T13). */
export function ManualCertificationBadge() {
  return (
    <StatusBadge tone="muted" icon={PenLine}>
      {SCHOOLS_TEXTS.memberSchools.manual}
    </StatusBadge>
  );
}
