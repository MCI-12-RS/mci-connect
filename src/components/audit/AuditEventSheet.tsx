import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { authEventDetailFields, isAuthEvent } from "@/lib/audit/auth-events";
import { exportEventDetails, isExportEvent } from "@/lib/audit/export-events";
import {
  actionLabel,
  actorText,
  changeItems,
  entityLabel,
  eventDateTime,
  eventNameLists,
  eventRecord,
  type AuditEvent,
} from "@/lib/audit/events";
import type { AuditRecordRef } from "@/lib/audit/url-params";
import { AUDIT_TEXTS } from "@/lib/audit/texts";
import { SHEET_HIDE_DEFAULT_CLOSE, SheetCloseButton } from "@/components/SheetCloseButton";
import { cn } from "@/lib/utils";
import { ChangeList } from "./ChangeList";
import { HistoryLink } from "./HistoryLink";

const TEXTS = AUDIT_TEXTS.sheet;
const EXPORT = AUDIT_TEXTS.exportEvent;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

interface EventDetailsProps {
  event: AuditEvent;
  historyRecord: AuditRecordRef | null;
  onClose: () => void;
}

function EventDetails({ event, historyRecord, onClose }: EventDetailsProps) {
  const auth = isAuthEvent(event);
  // A exportação (E2.13, T10): "Semanas", "Filtros" e "Linhas", sem "Registro" e sem "Ver histórico".
  const exported = isExportEvent(event) ? exportEventDetails(event) : null;
  const changes = changeItems(event);
  const lists = eventNameLists(event);
  const record = eventRecord(event);
  const sameRecord = !!record && !!historyRecord && record.type === historyRecord.type && record.id === historyRecord.id;
  return (
    <div className="mt-6 space-y-4 text-sm">
      <dl>
        <Field label={TEXTS.actor}>{actorText(event) ?? AUDIT_TEXTS.noActor}</Field>
      </dl>
      {/* Ação e Entidade lado a lado: cada `div` agrupa o seu par `dt`/`dd`, direto no `dl`. */}
      <dl className="grid grid-cols-2 gap-3">
        <Field label={TEXTS.action}>{actionLabel(event.action)}</Field>
        <Field label={TEXTS.entity}>{entityLabel(event.entity)}</Field>
      </dl>
      <dl className="space-y-4">
        {!auth && event.entity_label && <Field label={TEXTS.record}>{event.entity_label}</Field>}
        {event.description && <Field label={TEXTS.description}>{event.description}</Field>}
        {auth &&
          authEventDetailFields(event).map((field) => (
            <Field key={field.key} label={field.label}>
              {field.value}
            </Field>
          ))}
        {exported && (
          <>
            {exported.weeks && <Field label={EXPORT.weeks}>{exported.weeks}</Field>}
            <Field label={EXPORT.filters}>
              {exported.filters.length === 0 ? (
                EXPORT.none
              ) : (
                <ul className="list-disc space-y-1 pl-5">
                  {exported.filters.map((filter, index) => (
                    <li key={index} className="break-words">
                      {filter}
                    </li>
                  ))}
                </ul>
              )}
            </Field>
            {exported.rows && <Field label={EXPORT.rows}>{exported.rows}</Field>}
          </>
        )}
        {changes.length > 0 && (
          <Field label={TEXTS.changedFields}>
            <ChangeList items={changes} />
          </Field>
        )}
        {lists.map((list) => (
          <Field key={list.key} label={list.title}>
            <ul className="list-disc space-y-1 pl-5">
              {list.items.map((item, index) => (
                // Nomes podem se repetir; a lista não muda com o painel aberto.
                <li key={index} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          </Field>
        ))}
      </dl>
      {record && !sameRecord && <HistoryLink type={record.type} id={record.id} onNavigate={onClose} />}
    </div>
  );
}

interface AuditEventSheetProps {
  event: AuditEvent | null;
  /** O registro do histórico aberto: o painel não oferece o histórico do mesmo registro (UX-24). */
  historyRecord: AuditRecordRef | null;
  onClose: () => void;
  /** Devolve o foco ao card ou ao botão que abriu o painel (P34). */
  onCloseAutoFocus: (event: Event) => void;
}

/** O painel de detalhes do evento (E2.05, T10; P32): legível, sem JSON nem identificadores (RN-20 d). */
export function AuditEventSheet({ event, historyRecord, onClose, onCloseAutoFocus }: AuditEventSheetProps) {
  return (
    <Sheet open={!!event} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className={cn("w-full overflow-y-auto sm:max-w-lg motion-reduce:animate-none", SHEET_HIDE_DEFAULT_CLOSE)}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {event && (
          <>
            <SheetCloseButton label={TEXTS.close} />
            <SheetHeader className="pr-12 text-left">
              <SheetTitle>{TEXTS.title}</SheetTitle>
              <SheetDescription>{eventDateTime(event.occurred_at).long}</SheetDescription>
            </SheetHeader>
            <EventDetails event={event} historyRecord={historyRecord} onClose={onClose} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
