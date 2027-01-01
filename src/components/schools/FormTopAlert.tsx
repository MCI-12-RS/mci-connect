import { useEffect, useRef, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** A recusa sem campo, no topo do formulário: recebe o foco ao aparecer. */
export function FormTopAlert({ message, children }: { message: string | null; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!message) return;
    ref.current?.scrollIntoView?.({ block: "nearest" });
    ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <Alert ref={ref} role="alert" tabIndex={-1} variant="destructive" className="focus:outline-none">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="space-y-3 whitespace-pre-line text-foreground">
        <p>{message}</p>
        {children}
      </AlertDescription>
    </Alert>
  );
}
