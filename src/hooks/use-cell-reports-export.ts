import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshAccess } from "@/hooks/use-access";
import { requestSessionCheckOnDenied } from "@/lib/auth/session-check";
import { gateCode, isPermissionDenied, parseAppError } from "@/lib/errors";
import { writeXlsx } from "@/lib/xlsx/write";
import {
  exportFileName,
  exportSheets,
  isExportPeriodRefusal,
  parseExportResponse,
  type CellReportsExportArgs,
  type ExportPeriodRefusal,
} from "@/lib/cell-reports/export";

/** O tempo-limite da exportação no aparelho (DT-12, AQ-2): os 10 s de geração e a transferência no 3G. */
export const CELL_REPORTS_EXPORT_TIMEOUT_MS = 30_000;

/** As respostas da exportação (AQ-2), cada uma um estado da tela, sem texto técnico. */
export type CellReportsExportOutcome =
  | { kind: "file"; blob: Blob; fileName: string; rowCount: number }
  | { kind: "empty" }
  | { kind: "forbidden" }
  | { kind: "refused"; refusal: ExportPeriodRefusal }
  | { kind: "failed" };

/**
 * A exportação dos relatórios (E2.13, RN-11, RN-13): a `cell_reports_export` com os filtros
 * aplicados, o tempo-limite de 30 s (`AbortController`), sem esperar a rede (`networkMode:
 * "always"`), e a planilha montada no aparelho. Sair da tela durante a geração cancela o pedido
 * (AQ-5). Não lança: resolve com a resposta classificada. Uma exportação por vez.
 */
export function useCellReportsExport() {
  const queryClient = useQueryClient();
  const controllerRef = useRef<AbortController | null>(null);

  // AQ-5: ao sair da tela, o pedido é cancelado e o arquivo, descartado.
  useEffect(() => () => controllerRef.current?.abort(), []);

  const mutation = useMutation({
    networkMode: "always",
    mutationFn: async (args: CellReportsExportArgs): Promise<CellReportsExportOutcome> => {
      const controller = new AbortController();
      controllerRef.current = controller;
      let timer: ReturnType<typeof setTimeout> | undefined;
      // O sinal cancela o fetch; a corrida cobre a espera antes dele (a sessão sendo renovada sem rede).
      const expired = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve("timeout");
        }, CELL_REPORTS_EXPORT_TIMEOUT_MS);
      });
      try {
        const answer = await Promise.race([supabase.rpc("cell_reports_export", args).abortSignal(controller.signal), expired]);
        // A resposta chegou: o tempo-limite não vale para a montagem da planilha.
        clearTimeout(timer);
        if (answer === "timeout" || controller.signal.aborted) return { kind: "failed" };
        const { data, error } = answer;
        if (error) {
          // O portão (E2.03) e a releitura do cadastro (E2.01) vêm antes; a recusa de permissão relê o acesso (P13, AQ-7).
          requestSessionCheckOnDenied(error);
          if (gateCode(error)) return { kind: "failed" };
          if (isPermissionDenied(error)) {
            await refreshAccess(queryClient);
            return { kind: "forbidden" };
          }
          const refusal = parseAppError(error);
          if (refusal && isExportPeriodRefusal(refusal.code)) return { kind: "refused", refusal: refusal.code };
          return { kind: "failed" };
        }
        const response = parseExportResponse(data);
        if (!response) return { kind: "failed" };
        if (response.result === "empty") return { kind: "empty" };
        // A planilha é montada no aparelho (DT-02); o `fflate` só é carregado aqui, por `import()`.
        const blob = await writeXlsx(exportSheets(response));
        if (controller.signal.aborted) return { kind: "failed" };
        return { kind: "file", blob, fileName: exportFileName(response.weeks), rowCount: response.rowCount };
      } catch {
        return { kind: "failed" };
      } finally {
        clearTimeout(timer);
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
  });

  return { run: mutation.mutateAsync, isPending: mutation.isPending };
}
