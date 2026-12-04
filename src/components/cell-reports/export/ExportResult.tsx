import { AlertCircle, CheckCircle2, Download, Info } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EXPORT_TEXTS } from "@/lib/cell-reports/export-texts";
import { cn } from "@/lib/utils";

/** O resultado embaixo do botão (T5, P120, P123). */
export type ExportResultState =
  | { kind: "success"; url: string; fileName: string; rowCount: number }
  | { kind: "empty" }
  /** Recusa que a tela já sabe (RN-03) ou falha antes de abrir o aviso (a data do servidor). */
  | { kind: "refusal"; message: string };

const T = EXPORT_TEXTS.result;

const BOX = "flex items-start gap-2 rounded-md border p-3 text-sm text-foreground sm:ml-auto sm:max-w-md";
const ICON = "mt-0.5 h-4 w-4 shrink-0";

interface ExportResultProps {
  result: ExportResultState | null;
  /** O id da mensagem de recusa, que o botão cita no `aria-describedby` (UX-04). */
  refusalId: string;
}

/**
 * A região do resultado (T5, UXD-6): `role="status"`, sempre no DOM, vazia e sem altura até o
 * primeiro resultado. Caixa no tom do P6, nunca o `Alert` nem o toast.
 */
export function ExportResult({ result, refusalId }: ExportResultProps) {
  return (
    <div role="status" className={result ? "mt-2" : undefined}>
      {result?.kind === "success" && (
        <div className={cn(BOX, "border-success bg-success/15")}>
          <CheckCircle2 className={ICON} aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{T.success}</p>
            <p className="[overflow-wrap:anywhere]">{T.file(result.fileName, result.rowCount)}</p>
            <p className="text-muted-foreground">{T.hint}</p>
            {/* O mesmo arquivo, já no aparelho: sem pedido ao servidor e sem evento (P123, PO-UX-6). */}
            <a
              href={result.url}
              download={result.fileName}
              aria-label={T.downloadAgainLabel(result.fileName)}
              className={cn(
                buttonVariants({ variant: "link" }),
                "h-auto min-h-11 gap-1.5 px-0 text-foreground underline md:min-h-9",
              )}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {T.downloadAgain}
            </a>
          </div>
        </div>
      )}
      {result?.kind === "empty" && (
        <div className={cn(BOX, "border-border bg-muted/50")}>
          <Info className={ICON} aria-hidden="true" />
          <p>{T.empty}</p>
        </div>
      )}
      {result?.kind === "refusal" && (
        <div className={cn(BOX, "border-destructive bg-destructive/10")}>
          <AlertCircle className={ICON} aria-hidden="true" />
          <p id={refusalId} className="font-medium">
            {result.message}
          </p>
        </div>
      )}
    </div>
  );
}
