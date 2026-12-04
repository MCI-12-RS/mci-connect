import { useEffect, useRef, type MouseEvent } from "react";
import { AlertCircle, Info, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import LongAlertDialogContent, { DIALOG_FOOTER_BUTTON } from "@/components/LongAlertDialogContent";
import { useSlowPending } from "@/hooks/use-slow-pending";
import type { ExportWeeks } from "@/lib/cell-reports/export";
import { EXPORT_TEXTS } from "@/lib/cell-reports/export-texts";
import { cn } from "@/lib/utils";

/** A fase do aviso (T3, T4, T6). */
export type ExportDialogPhase =
  | { kind: "confirm" }
  | { kind: "generating" }
  /** Falha, evento não gravado ou tempo-limite: "Tentar de novo". */
  | { kind: "failed" }
  /** Recusa do servidor depois de confirmar: só "Fechar". */
  | { kind: "refused"; message: string };

const T = EXPORT_TEXTS.dialog;

interface ExportDialogProps {
  open: boolean;
  weeks: ExportWeeks | null;
  filters: readonly string[];
  phase: ExportDialogPhase;
  onConfirm: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * "Exportar a planilha?" (T3, P9): as semanas, as notas, os outros filtros e o aviso dos dados. O
 * andamento (P122) e a falha (T6) ficam no próprio aviso, que não fecha durante a geração.
 */
export function ExportDialog({ open, weeks, filters, phase, onConfirm, onClose, onCloseAutoFocus }: ExportDialogProps) {
  const generating = phase.kind === "generating";
  const slow = useSlowPending(generating);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // A falha leva o foco a "Tentar de novo"; a recusa, a "Fechar" (T6).
  useEffect(() => {
    if (phase.kind === "failed") primaryRef.current?.focus();
    if (phase.kind === "refused") closeRef.current?.focus();
  }, [phase.kind]);

  // P122: `aria-disabled` em vez de `disabled`, para o foco não se perder; o toque é ignorado.
  const ignoreWhileGenerating = (event: MouseEvent) => {
    if (generating) event.preventDefault();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !generating) onClose();
      }}
    >
      <LongAlertDialogContent
        className="sm:max-w-lg"
        onEscapeKeyDown={(event) => generating && event.preventDefault()}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle>{T.title}</AlertDialogTitle>
          <AlertDialogDescription asChild className="text-foreground">
            <div className="space-y-3 text-sm">
              {weeks && (
                <div className="space-y-1">
                  <p>{T.weeks(weeks.count, weeks.start, weeks.end)}</p>
                  {weeks.partialWeeks && <p>{T.partialWeeks}</p>}
                  {weeks.futureWeeks && <p>{T.futureWeeks}</p>}
                </div>
              )}
              <dl>
                <dt className="font-medium">{T.otherFilters}</dt>
                <dd>
                  {filters.length === 0 ? (
                    T.none
                  ) : (
                    <ul className="list-disc space-y-0.5 pl-5">
                      {filters.map((filter, index) => (
                        <li key={index} className="break-words">
                          {filter}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </dl>
              <p className="flex items-start gap-2 rounded-md bg-muted/50 p-3">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{T.dataWarning}</span>
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* O andamento, anunciado uma vez (P122); aos 3 s, visível. */}
        <div role="status" className="text-sm text-muted-foreground">
          {generating && (slow ? <p>{T.stillGenerating}</p> : <span className="sr-only">{T.generating}</span>)}
        </div>

        {(phase.kind === "failed" || phase.kind === "refused") && (
          <p role="alert" className="flex items-start gap-2 text-sm font-medium text-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{phase.kind === "failed" ? EXPORT_TEXTS.failed : phase.message}</span>
          </p>
        )}

        <AlertDialogFooter className="gap-2 sm:gap-0">
          {phase.kind === "refused" ? (
            <AlertDialogCancel ref={closeRef} className={cn(DIALOG_FOOTER_BUTTON, "mt-0")}>
              {T.close}
            </AlertDialogCancel>
          ) : (
            <>
              <AlertDialogCancel
                className={cn(DIALOG_FOOTER_BUTTON, "mt-0")}
                aria-disabled={generating || undefined}
                onClick={ignoreWhileGenerating}
              >
                {T.cancel}
              </AlertDialogCancel>
              <Button
                ref={primaryRef}
                type="button"
                className={DIALOG_FOOTER_BUTTON}
                aria-disabled={generating || undefined}
                onClick={() => {
                  if (!generating) onConfirm();
                }}
              >
                {generating && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {generating ? T.generating : phase.kind === "failed" ? T.tryAgain : T.confirm}
              </Button>
            </>
          )}
        </AlertDialogFooter>
      </LongAlertDialogContent>
    </AlertDialog>
  );
}
