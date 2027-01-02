import type { ReactNode } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { UNAVAILABLE_WHILE_SAVING } from "@/components/ConfirmDeleteDialog";
import LongAlertDialogContent, { DIALOG_FOOTER_BUTTON } from "@/components/LongAlertDialogContent";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

interface ConfirmActionDialogProps {
  title: string;
  /** As consequências, uma por parágrafo. */
  lines: readonly string[];
  confirmLabel: string;
  /** Padrão: "Cancelar". */
  cancelLabel?: string;
  busyLabel: string;
  busy: boolean;
  /** A confirmação espera (as contagens ainda carregam). */
  disabled?: boolean;
  error: string | null;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  /** Mais conteúdo entre as consequências e os botões (os nomes e o motivo do lote). */
  children?: ReactNode;
}

/** A confirmação de uma ação de Escolas ou Turmas (desativar, encerrar, excluir, aprovar…). Não fecha durante o envio. */
export function ConfirmActionDialog({
  title,
  lines,
  confirmLabel,
  cancelLabel = SCHOOLS_TEXTS.cancel,
  busyLabel,
  busy,
  disabled = false,
  error,
  destructive = false,
  onConfirm,
  onClose,
  onCloseAutoFocus,
  children,
}: ConfirmActionDialogProps) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <LongAlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription className="whitespace-pre-line text-foreground">{error}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel className={cn(DIALOG_FOOTER_BUTTON, "mt-0")} disabled={busy}>
            {cancelLabel}
          </AlertDialogCancel>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            className={cn(DIALOG_FOOTER_BUTTON, UNAVAILABLE_WHILE_SAVING)}
            aria-disabled={busy || disabled || undefined}
            onClick={busy || disabled ? undefined : onConfirm}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {busy ? busyLabel : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </LongAlertDialogContent>
    </AlertDialog>
  );
}
