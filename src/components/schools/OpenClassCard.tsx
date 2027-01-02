import type { CSSProperties } from "react";
import { TargetStateBadge } from "@/components/enrollment/EnrollmentBadges";
import { ClassRegistrationLink } from "@/components/enrollment/RegistrationPageLink";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { targetState } from "@/lib/enrollment/target";
import { amountText } from "@/lib/enrollment/price";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import type { OpenClassRow } from "@/lib/schools/fields";
import { classMeeting, classPeriod } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

/** Uma turma com inscrições, para quem só vê a escola (T2, ESC-39): sem alunos nem chamada. */
export function OpenClassCard({ openClass, style, className }: { openClass: OpenClassRow; style?: CSSProperties; className?: string }) {
  const meeting = classMeeting(openClass);
  return (
    <li className={className} style={style}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words font-sans text-base font-semibold">{openClass.name}</h3>
        <TargetStateBadge state={targetState(openClass.blocked_code)} />
      </div>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>{classPeriod(openClass.start_date, openClass.end_date)}</p>
        {meeting && <p>{meeting}</p>}
        {openClass.location && <p className="break-words">{openClass.location}</p>}
        {openClass.teacher_names.length > 0 && <p className="break-words">{SCHOOLS_TEXTS.classes.teachers(openClass.teacher_names)}</p>}
        {openClass.amount !== null && <p className="text-foreground">{amountText(openClass.amount)}</p>}
        {openClass.blocked_code === null && openClass.last_day && (
          <p>{ENROLLMENT_TEXTS.untilDay(formatIsoDateBr(openClass.last_day))}</p>
        )}
      </div>
      <ClassRegistrationLink classId={openClass.id} name={openClass.name} />
    </li>
  );
}
