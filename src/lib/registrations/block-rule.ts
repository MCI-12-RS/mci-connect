// Por que uma inscrição não é aceita (INS-02, INS-03, INS-23; ESC-04, ESC-09, ESC-12, ESC-13). Espelho de
// private.registration_block_rule: o banco decide, e a tela mostra antes. As duas leem
// registration-block-cases.json. Datas e horas de Brasília, sem fuso.
import type { RegistrationKind } from "./price-rule";

export interface RegistrationTargetFacts {
  kind: RegistrationKind;
  state: "open" | "off" | "closed" | "cancelled";
  now: string;
  /** Só no evento. */
  starts_at: string | null;
  start_date: string;
  last_day: string;
  has_price: boolean;
  /** Nulo: sem limite. */
  seats_left: number | null;
  /** Nulo: todos. */
  gender: "M" | "F" | null;
  min_age: number | null;
  max_age: number | null;
  accepts_guests: boolean;
}

export interface RegistrationPersonFacts {
  is_registered: boolean;
  is_student: boolean;
  is_teacher: boolean;
  is_member: boolean;
  is_active: boolean;
  has_required_data: boolean;
  gender: "M" | "F" | null;
  birth_date: string | null;
  /** Cursando a escola, ou inscrita em outra turma dela. */
  elsewhere: boolean;
  missing_prerequisites: string[];
}

/** Quem lê a mensagem. */
export type RegistrationAudience = "self" | "other" | "staff" | "public";

export interface RegistrationBlock {
  code: string;
  message: string;
}

const PUBLIC_HINT = " Se você já é membro, entre com a sua conta ou procure a secretaria da igreja.";

/** Anos completos em `on`. */
export function ageOn(birthDate: string, on: string): number {
  const years = Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return on.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

function ageMessage(min: number | null, max: number | null): string {
  if (max === null) return `Esta inscrição é para pessoas a partir de ${min} anos.`;
  if (min === null) return `Esta inscrição é para pessoas até ${max} anos.`;
  return `Esta inscrição é para pessoas de ${min} a ${max} anos.`;
}

function targetBlock(target: RegistrationTargetFacts): RegistrationBlock | null {
  if (target.state === "cancelled") return { code: "event_cancelled", message: "Este evento foi cancelado." };
  const started = target.kind === "event" && target.starts_at !== null && target.now >= target.starts_at;
  if (target.state !== "open" || target.now.slice(0, 10) > target.last_day || started || !target.has_price) {
    return { code: "registrations_closed", message: "Inscrições encerradas." };
  }
  return null;
}

/** O primeiro motivo da recusa, ou nulo. Sem `person`, só o que depende da turma ou do evento. */
export function registrationBlock(
  target: RegistrationTargetFacts,
  person: RegistrationPersonFacts | null,
  audience: RegistrationAudience,
): RegistrationBlock | null {
  const isClass = target.kind === "class";
  const isSelf = audience === "self";
  const hint = audience === "public" ? PUBLIC_HINT : "";
  // A terceiros, a recusa por inatividade ou cadastro incompleto não diz o motivo (INS-13).
  const notEligible: RegistrationBlock = {
    code: "person_not_eligible",
    message: `Não foi possível inscrever esta pessoa ${isClass ? "nesta turma" : "neste evento"}. Procure a secretaria da igreja.`,
  };

  const blocked = targetBlock(target);
  if (blocked) return blocked;
  if (person && (person.is_registered || person.is_student)) {
    return {
      code: "already_registered",
      message: isSelf || audience === "public" ? "Você já está inscrito(a)." : "Esta pessoa já está inscrita.",
    };
  }
  if (target.seats_left !== null && target.seats_left <= 0) return { code: "sold_out", message: "Vagas esgotadas." };
  if (!person) return null;

  if (isClass && person.is_teacher) {
    return {
      code: "teacher_of_class",
      message: "Esta pessoa é professor(a) desta turma e não pode ser aluno(a) dela.",
    };
  }
  if (isClass && !person.is_active) {
    if (!isSelf) return notEligible;
    return {
      code: "person_inactive",
      message: "Seu cadastro está inativo. Procure a secretaria da igreja para se inscrever nesta turma.",
    };
  }
  if (!target.accepts_guests && !person.is_member) {
    return { code: "members_only", message: `Esta inscrição é só para membros da igreja.${hint}` };
  }
  if (!person.has_required_data) {
    if (!isSelf) return notEligible;
    return { code: "person_incomplete", message: "Seu cadastro está incompleto. Procure a secretaria." };
  }
  if (target.gender !== null && person.gender !== null && target.gender !== person.gender) {
    return {
      code: "gender_not_allowed",
      message: `Esta inscrição é só para ${target.gender === "M" ? "homens" : "mulheres"}.`,
    };
  }
  if (person.birth_date !== null) {
    const age = ageOn(person.birth_date, target.start_date);
    if ((target.min_age !== null && age < target.min_age) || (target.max_age !== null && age > target.max_age)) {
      return { code: "age_not_allowed", message: ageMessage(target.min_age, target.max_age) };
    }
  }
  if (isClass && person.elsewhere) {
    return {
      code: "in_progress_elsewhere",
      message: "Esta pessoa já está cursando esta escola ou inscrita em outra turma dela.",
    };
  }
  if (isClass && person.missing_prerequisites.length > 0) {
    return {
      code: "missing_prerequisites",
      message: `Para esta inscrição, é preciso ter concluído: ${person.missing_prerequisites.join(", ")}.${hint}`,
    };
  }
  return null;
}
