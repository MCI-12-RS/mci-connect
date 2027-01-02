import { useState } from "react";
import { Copy, Download, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { receiptLines } from "@/lib/registration/labels";
import { buildReceiptPdf, canShareFiles, downloadFile } from "@/lib/registration/receipt-pdf";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { Receipt } from "@/lib/registration/types";
import { EnrollmentStepBadge, FreeOfChargeBadge, RegistrationStatusBadge } from "./RegistrationBadges";
import { ActionAlert } from "./FlowStep";

const TEXTS = REGISTRATION_TEXTS.receipt;

interface ReceiptViewProps {
  receipt: Receipt;
  /** O nome a mostrar, na tela e no PDF. Padrão: o do comprovante (sem login, o servidor já manda só o primeiro). */
  personName?: string;
}

type Busy = "download" | "share" | null;

/** O comprovante (PAD-EE-E): o número, os dados e "Baixar PDF", "Compartilhar" e "Copiar número". */
export function ReceiptView({ receipt, personName }: ReceiptViewProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<Busy>(null);
  const [failed, setFailed] = useState(false);
  const shareable = canShareFiles();

  const withPdf = async (action: Exclude<Busy, null>, deliver: (file: File) => Promise<void> | void) => {
    setBusy(action);
    setFailed(false);
    try {
      await deliver(await buildReceiptPdf(receipt, personName));
    } catch (error) {
      // Fechar a janela de compartilhar não é uma falha.
      if (!(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(receipt.number);
      toast({ title: TEXTS.copied });
    } catch {
      toast({ title: TEXTS.copyFailed, variant: "destructive" });
    }
  };

  const icon = (action: Exclude<Busy, null>, Icon: typeof Download) =>
    busy === action ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Icon aria-hidden="true" />;

  return (
    <section aria-label={TEXTS.title} className="space-y-4 rounded-lg border bg-card p-4" data-testid="receipt">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{TEXTS.number}</p>
        <p className="break-all font-mono text-lg font-semibold">{receipt.number}</p>
        <div className="flex flex-wrap gap-2">
          {receipt.status && <RegistrationStatusBadge status={receipt.status} />}
          {receipt.enrollment_step && <EnrollmentStepBadge step={receipt.enrollment_step} />}
          <FreeOfChargeBadge method={receipt.method} />
        </div>
      </div>
      <dl className="space-y-3 text-sm">
        {receiptLines(receipt, personName).map(({ label, value }) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words text-base">{value}</dd>
          </div>
        ))}
      </dl>
      {failed && <ActionAlert>{TEXTS.pdfFailed}</ActionAlert>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button type="button" variant="outline" className="h-11 sm:grow" disabled={busy !== null} onClick={() => void withPdf("download", downloadFile)}>
          {icon("download", Download)}
          {busy === "download" ? TEXTS.generating : TEXTS.download}
        </Button>
        {shareable && (
          <Button
            type="button"
            variant="outline"
            className="h-11 sm:grow"
            disabled={busy !== null}
            onClick={() => void withPdf("share", (file) => navigator.share({ files: [file], title: `${TEXTS.pdfTitle} ${receipt.number}` }))}
          >
            {icon("share", Share2)}
            {TEXTS.share}
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11 sm:grow" onClick={() => void copyNumber()}>
          <Copy aria-hidden="true" />
          {TEXTS.copy}
        </Button>
      </div>
    </section>
  );
}
