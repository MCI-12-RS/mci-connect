import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerWeeks } from "@/hooks/use-server-weeks";
import { useCellReportsExport } from "@/hooks/use-cell-reports-export";
import {
  exportWeeks,
  toCellReportsExportArgs,
  type CellReportsExportArgs,
  type ExportWeeks,
} from "@/lib/cell-reports/export";
import { EXPORT_TEXTS } from "@/lib/cell-reports/export-texts";
import type { CellReportFilters } from "@/lib/cell-reports/filters";
import { ExportDialog, type ExportDialogPhase } from "./ExportDialog";
import { ExportResult, type ExportResultState } from "./ExportResult";

interface CellReportsExportProps {
  /** Quem pode exportar (`canExportReports`, RN-01): sem isso, nem o botão nem a região aparecem. */
  canExport: boolean;
  /** Os filtros aplicados e a busca aplicada (RN-02): nunca o rascunho do painel. */
  filters: CellReportFilters;
  search: string;
  /** "Outros filtros" do aviso (`exportFilterTexts`): os chips aplicados, sem "De" e "Até", e a busca. */
  filterTexts: readonly string[];
  /** O `h1` da página: o foco vai para ele quando o botão some depois da recusa de permissão (T6). */
  headingRef: RefObject<HTMLHeadingElement>;
  /** O total da lista ("{N} relatórios"), na mesma linha do botão (T1, P120). */
  children: ReactNode;
}

interface DialogState {
  weeks: ExportWeeks;
  filters: readonly string[];
  args: CellReportsExportArgs;
  phase: ExportDialogPhase;
}

/** Entrega o arquivo ao navegador, sem abrir janela nem sair do app (P123, DT-13). */
function deliverFile(url: string, fileName: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * "Exportar para Excel" na linha do total da lista de Relatórios (E2.13, T1 a T7; P120, P122, P123):
 * o botão, a região do resultado e o aviso antes de gerar. As semanas e as recusas são conferidas
 * pela data do servidor antes do aviso (AQ-1); o servidor confere de novo e vale.
 */
export function CellReportsExport({ canExport, filters, search, filterTexts, headingRef, children }: CellReportsExportProps) {
  const ids = useId();
  const descriptionId = `${ids}-description`;
  const refusalId = `${ids}-refusal`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const weeksQuery = useServerWeeks();
  const exporter = useCellReportsExport();
  const [result, setResult] = useState<ExportResultState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [waitingForDate, setWaitingForDate] = useState(false);

  // O arquivo guardado para "Baixar de novo" é liberado quando o resultado sai (DT-13).
  const resultUrl = result?.kind === "success" ? result.url : null;
  useEffect(() => {
    if (!resultUrl) return;
    return () => URL.revokeObjectURL(resultUrl);
  }, [resultUrl]);

  // UXD-9: o resultado sai quando os filtros aplicados ou a busca mudam. A página e o tamanho não contam.
  const appliedKey = JSON.stringify(toCellReportsExportArgs(filters, search));
  const lastKey = useRef(appliedKey);
  useEffect(() => {
    if (lastKey.current === appliedKey) return;
    lastKey.current = appliedKey;
    setResult(null);
  }, [appliedKey]);

  const focusButton = () => requestAnimationFrame(() => buttonRef.current?.focus());

  const start = async () => {
    if (waitingForDate || exporter.isPending) return;
    setResult(null);
    // "Hoje" é o do servidor (RN-03, AQ-1): sem ele, o toque espera a leitura.
    let today = weeksQuery.data?.today ?? null;
    if (!today) {
      setWaitingForDate(true);
      const read = await weeksQuery.refetch();
      setWaitingForDate(false);
      today = read.data?.today ?? null;
    }
    if (!today) {
      setResult({ kind: "refusal", message: EXPORT_TEXTS.failed });
      return;
    }
    const checked = exportWeeks(filters, today);
    if (checked.kind === "refused") {
      setResult({ kind: "refusal", message: EXPORT_TEXTS.refusals[checked.refusal] });
      return;
    }
    setDialog({
      weeks: checked.weeks,
      filters: filterTexts,
      args: toCellReportsExportArgs(filters, search),
      phase: { kind: "confirm" },
    });
    setDialogOpen(true);
  };

  const confirm = async () => {
    if (!dialog || exporter.isPending) return;
    setDialog({ ...dialog, phase: { kind: "generating" } });
    const outcome = await exporter.run(dialog.args);
    switch (outcome.kind) {
      case "file": {
        const url = URL.createObjectURL(outcome.blob);
        setResult({ kind: "success", url, fileName: outcome.fileName, rowCount: outcome.rowCount });
        setDialogOpen(false);
        deliverFile(url, outcome.fileName);
        return;
      }
      case "empty":
        setResult({ kind: "empty" });
        setDialogOpen(false);
        return;
      case "forbidden":
        // O acesso já foi relido (AQ-7): o botão some antes de o aviso fechar.
        setDialog((current) => current && { ...current, phase: { kind: "refused", message: EXPORT_TEXTS.forbidden } });
        return;
      case "refused":
        setDialog((current) => current && { ...current, phase: { kind: "refused", message: EXPORT_TEXTS.refusals[outcome.refusal] } });
        return;
      case "failed":
        setDialog((current) => current && { ...current, phase: { kind: "failed" } });
        return;
    }
  };

  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    // Sem o botão (a permissão foi tirada), o foco vai para o `h1` (T6).
    if (buttonRef.current && canExport) focusButton();
    else requestAnimationFrame(() => headingRef.current?.focus());
  };

  const refusalShown = result?.kind === "refusal";
  const busy = waitingForDate;

  return (
    <>
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        {children}
        {canExport && (
          <Button
            ref={buttonRef}
            type="button"
            variant="outline"
            className="h-auto min-h-11 whitespace-normal text-left md:min-h-10"
            aria-describedby={refusalShown ? `${descriptionId} ${refusalId}` : descriptionId}
            aria-disabled={busy || undefined}
            onClick={() => void start()}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {EXPORT_TEXTS.action}
          </Button>
        )}
        {/* Fora do botão: o nome acessível é só o texto visível (UXD-10). */}
        {canExport && (
          <span id={descriptionId} className="sr-only">
            {EXPORT_TEXTS.actionDescription}
          </span>
        )}
      </div>
      {canExport && <ExportResult result={result} refusalId={refusalId} />}
      {/* O aviso continua montado se o botão some durante a recusa de permissão (AQ-7). */}
      <ExportDialog
        open={dialogOpen}
        weeks={dialog?.weeks ?? null}
        filters={dialog?.filters ?? []}
        phase={dialog?.phase ?? { kind: "confirm" }}
        onConfirm={() => void confirm()}
        onClose={() => setDialogOpen(false)}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </>
  );
}
