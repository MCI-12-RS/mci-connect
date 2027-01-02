import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";

interface CopyLinkDialogProps {
  url: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** O link selecionado, para copiar à mão quando o navegador não deixa copiar. */
export function CopyLinkDialog({ url, onClose, onCloseAutoFocus }: CopyLinkDialogProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{ENROLLMENT_TEXTS.copyFailedTitle}</DialogTitle>
          <DialogDescription>{ENROLLMENT_TEXTS.copyFailed}</DialogDescription>
        </DialogHeader>
        <Input readOnly value={url} aria-label={ENROLLMENT_TEXTS.link} className="h-11" onFocus={(event) => event.target.select()} />
      </DialogContent>
    </Dialog>
  );
}
