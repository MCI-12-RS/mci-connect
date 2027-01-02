import type { ReactNode } from "react";
import { FlowStep } from "./FlowStep";

interface MessageStepProps {
  title: string;
  message: string;
  onBack?: () => void;
  /** As saídas, em coluna. */
  children?: ReactNode;
}

/** Uma resposta que encerra o passo: o motivo em texto e o que fazer em seguida. */
export function MessageStep({ title, message, onBack, children }: MessageStepProps) {
  return (
    <FlowStep title={title} onBack={onBack}>
      <p className="break-words">{message}</p>
      {children && <div className="space-y-3">{children}</div>}
    </FlowStep>
  );
}
