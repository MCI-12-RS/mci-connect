import type { ReactNode } from "react";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { FormErrorSummary } from "@/components/form/FormErrorSummary";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useFooterClearance } from "@/hooks/use-footer-clearance";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { REGISTRATION_TEXTS as TEXTS } from "@/lib/registration/texts";

interface FlowStepProps {
  title: string;
  /** O passo atual e o total; sem ele, a tela não é um passo (situação, bloqueio, comprovante). */
  progress?: { step: number; total: number };
  onBack?: () => void;
  /** Os botões, no rodapé fixo. */
  footer?: ReactNode;
  children?: ReactNode;
}

/** Um passo da inscrição (PAD-EE-D): `h1` com foco, "Passo N de M", o corpo e o rodapé fixo com a ação principal. */
export function FlowStep({ title, progress, onBack, footer, children }: FlowStepProps) {
  const headingRef = useHeadingFocus(title);
  const { bodyRef, footerRef, onFocus, onPointerDown } = useFooterClearance();
  const label = progress && TEXTS.steps.label(progress.step, progress.total);
  return (
    <div className="flex flex-1 flex-col">
      <div ref={bodyRef} onFocus={onFocus} onPointerDown={onPointerDown} className="flex-1 space-y-5 pb-6">
        {onBack && (
          <Button type="button" variant="ghost" className="-ml-3 h-11 px-3" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {TEXTS.back}
          </Button>
        )}
        {progress && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{label}</p>
            <Progress value={(progress.step / progress.total) * 100} aria-label={TEXTS.steps.progress} aria-valuetext={label} className="h-2" />
          </div>
        )}
        <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold outline-none">
          {title}
        </h1>
        {children}
      </div>
      {footer && (
        <div
          ref={footerRef}
          data-testid="flow-footer"
          className="sticky bottom-0 -mx-4 space-y-3 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          {footer}
        </div>
      )}
    </div>
  );
}

/** A falha ou o motivo junto da ação, lida ao aparecer. */
export const ActionAlert = ({ children }: { children: string }) => (
  <p role="alert" className="flex items-start gap-2 text-sm">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

interface SubmitFooterProps {
  /** O `id` do formulário do passo. */
  formId: string;
  label: string;
  busyLabel: string;
  busy: boolean;
  disabled?: boolean;
  errorCount?: number;
  failure?: string | null;
  /** O aviso de envio demorado (P44). */
  slowText?: string | null;
}

/** O rodapé de um passo com formulário: o resumo dos erros, a falha e a ação principal. */
export function SubmitFooter({ formId, label, busyLabel, busy, disabled = false, errorCount = 0, failure, slowText }: SubmitFooterProps) {
  return (
    <>
      <FormErrorSummary count={errorCount} text={TEXTS.errorSummary} />
      {failure && <ActionAlert>{failure}</ActionAlert>}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{busy && slowText}</p>
      <Button type="submit" form={formId} className="h-11 w-full" disabled={busy || disabled}>
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {busyLabel}
          </>
        ) : (
          label
        )}
      </Button>
    </>
  );
}
