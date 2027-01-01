import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Award, Undo2 } from "lucide-react";
import { RECORD_LINK } from "@/components/record-link";
import { ConfirmActionDialog } from "@/components/schools/ConfirmActionDialog";
import { GrantCertificationForm } from "@/components/schools/GrantCertificationForm";
import { EnrollmentStatusBadge, ManualCertificationBadge } from "@/components/schools/SchoolBadges";
import { LoadFailed, LoadingBlocks } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberCertifications, useMemberClasses } from "@/hooks/use-member-schools";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useSchoolAction } from "@/hooks/use-school-action";
import { useRevokeCertification } from "@/hooks/use-school-writes";
import { useToast } from "@/hooks/use-toast";
import { canManageSchools } from "@/lib/access/access";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import {
  canChangeCertifications,
  canRevoke,
  memberClassesSection,
  revokeConsequence,
  type MemberSchoolsViewer,
  type NamedRef,
} from "@/lib/schools/certifications";
import type { CertificationRow, MemberClassRow } from "@/lib/schools/fields";
import { classPath } from "@/lib/schools/filters";
import { classPeriod } from "@/lib/schools/labels";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

const TEXTS = SCHOOLS_TEXTS.memberSchools;
const LIST = "divide-y rounded-lg border";
const ITEM = "space-y-1 px-3 py-3 text-sm";

interface MemberSchoolsPanelProps {
  member: NamedRef;
  /** O toque em "Ver turma": quem mostra o painel o fecha ou pergunta antes (o cadastro com alterações). */
  onOpenClass: (event: MouseEvent<HTMLAnchorElement>, path: string) => void;
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-base font-semibold">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

interface CertificationItemProps {
  certification: CertificationRow;
  viewer: MemberSchoolsViewer;
  onOpenClass: MemberSchoolsPanelProps["onOpenClass"];
  onRevoke: (certification: CertificationRow, opener: HTMLElement) => void;
}

function CertificationItem({ certification, viewer, onOpenClass, onRevoke }: CertificationItemProps) {
  const school = certification.school_name ?? "";
  const className = certification.class_name;
  const showClass = className && (viewer.isManager || viewer.isSelf);
  return (
    <li className={ITEM}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 break-words font-medium">{school}</span>
        {certification.source === "manual" && <ManualCertificationBadge />}
      </div>
      <p className="text-muted-foreground">{TEXTS.completedOn(formatIsoDateBr(certification.completed_on ?? ""))}</p>
      {showClass &&
        (viewer.isManager && certification.class_id ? (
          <ClassLink path={classPath(certification.class_id)} onOpenClass={onOpenClass}>
            {TEXTS.className(className)}
          </ClassLink>
        ) : (
          <p className="break-words text-muted-foreground">{TEXTS.className(className)}</p>
        ))}
      {viewer.isManager && certification.notes && (
        <p className="whitespace-pre-line break-words text-muted-foreground">{TEXTS.notes(certification.notes)}</p>
      )}
      {canChangeCertifications(viewer) && certification.source === "enrollment" && (
        <p className="text-muted-foreground">{TEXTS.fromClassHelp}</p>
      )}
      {canRevoke(viewer, certification) && (
        <Button
          type="button"
          variant="outline"
          className="mt-1 h-11 md:h-9"
          aria-label={TEXTS.revokeLabel(school)}
          onClick={(event) => onRevoke(certification, event.currentTarget)}
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
          {TEXTS.revoke}
        </Button>
      )}
    </li>
  );
}

interface ClassLinkProps {
  path: string;
  label?: string;
  onOpenClass: MemberSchoolsPanelProps["onOpenClass"];
  children: ReactNode;
}

function ClassLink({ path, label, onOpenClass, children }: ClassLinkProps) {
  return (
    <Link
      to={path}
      aria-label={label}
      className={cn(RECORD_LINK, "inline-flex min-h-11 items-center break-words underline md:min-h-0")}
      onClick={(event) => onOpenClass(event, path)}
    >
      {children}
    </Link>
  );
}

function MemberClassItem({ row, showPeriod, onOpenClass }: { row: MemberClassRow; showPeriod: boolean } & Pick<ClassLinkProps, "onOpenClass">) {
  const school = row.school_name ?? "";
  const name = row.class_name ?? "";
  return (
    <li className={ITEM}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 break-words font-medium">{school}</span>
        <EnrollmentStatusBadge status={row.status} gender={row.member_gender} />
      </div>
      <p className="break-words text-muted-foreground">
        {TEXTS.className(name)}
        {showPeriod && ` · ${classPeriod(row.class_start_date, row.class_end_date)}`}
      </p>
      <ClassLink path={classPath(row.class_id ?? "")} label={TEXTS.viewClassLabel(school, name)} onOpenClass={onOpenClass}>
        {TEXTS.viewClass}
      </ClassLink>
    </li>
  );
}

interface RevokeDialogProps {
  certification: CertificationRow;
  memberName: string;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

function RevokeDialog({ certification, memberName, onClose, onCloseAutoFocus }: RevokeDialogProps) {
  const texts = SCHOOLS_TEXTS.revokeCertification;
  const { toast } = useToast();
  const revoke = useRevokeCertification();
  const action = useSchoolAction(onClose);
  const confirm = async () => {
    action.setError(null);
    action.handle(await revoke.send(certification.id ?? ""), {
      onDone: () => {
        toast({ title: texts.done });
        onClose();
      },
    });
  };
  return (
    <ConfirmActionDialog
      title={texts.title(certification.school_name ?? "", memberName)}
      lines={[revokeConsequence(certification)]}
      confirmLabel={texts.confirm}
      busyLabel={texts.busy}
      busy={revoke.isPending}
      error={action.error}
      destructive
      onConfirm={() => void confirm()}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}

/**
 * As escolas de um membro (T13): as concluídas e as turmas. Conceder e revogar são do gestor, nunca no
 * próprio cadastro, e gravam na hora, sem depender do "Salvar" do cadastro.
 */
export function MemberSchoolsPanel({ member, onOpenClass }: MemberSchoolsPanelProps) {
  const { access } = useAuth();
  const viewer: MemberSchoolsViewer = { isManager: canManageSchools(access), isSelf: access?.member_id === member.id };
  const certifications = useMemberCertifications(member.id);
  const classes = useMemberClasses(member.id);
  const fallbackRef = useRef<HTMLDivElement>(null);
  const focus = useReturnFocus(fallbackRef, certifications.data);
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<CertificationRow | null>(null);

  const section = memberClassesSection(viewer, classes.data ?? []);
  const emptyClasses = section?.kind === "own" ? TEXTS.noOwnClasses : TEXTS.noneInProgress;
  // Sem turma visível, quem não é o gestor nem a própria pessoa não fica sabendo nem da falha.
  const showClasses = section !== null;

  return (
    <div ref={fallbackRef} tabIndex={-1} className="space-y-6 outline-none">
      <Section
        title={TEXTS.completed}
        action={
          canChangeCertifications(viewer) && (
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={(event) => {
                focus.setOpener(event.currentTarget);
                setGranting(true);
              }}
            >
              <Award className="h-4 w-4" aria-hidden="true" />
              {TEXTS.grant}
            </Button>
          )
        }
      >
        {certifications.data ? (
          certifications.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">{TEXTS.noneCompleted}</p>
          ) : (
            <ul className={LIST}>
              {certifications.data.map((certification) => (
                <CertificationItem
                  key={certification.id}
                  certification={certification}
                  viewer={viewer}
                  onOpenClass={onOpenClass}
                  onRevoke={(chosen, opener) => {
                    focus.setOpener(opener);
                    setRevoking(chosen);
                  }}
                />
              ))}
            </ul>
          )
        ) : certifications.isError ? (
          <LoadFailed what={TEXTS.completedWhat} onRetry={() => void certifications.refetch()} />
        ) : (
          <LoadingBlocks count={2} className="h-14 w-full" />
        )}
      </Section>

      {showClasses && (
        <Section title={section.kind === "own" ? TEXTS.ownClasses : TEXTS.inProgress}>
          {classes.data ? (
            section.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{emptyClasses}</p>
            ) : (
              <ul className={LIST}>
                {section.rows.map((row) => (
                  <MemberClassItem key={row.id} row={row} showPeriod={section.kind === "own"} onOpenClass={onOpenClass} />
                ))}
              </ul>
            )
          ) : classes.isError ? (
            <LoadFailed what={TEXTS.classesWhat} onRetry={() => void classes.refetch()} />
          ) : (
            <LoadingBlocks count={2} className="h-14 w-full" />
          )}
        </Section>
      )}

      {granting && (
        <GrantCertificationForm person={member} onClose={() => setGranting(false)} onCloseAutoFocus={focus.onCloseAutoFocus} />
      )}
      {revoking && (
        <RevokeDialog
          key={revoking.id}
          certification={revoking}
          memberName={member.name}
          onClose={() => setRevoking(null)}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
    </div>
  );
}
