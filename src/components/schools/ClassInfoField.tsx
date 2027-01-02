import type { ReactNode } from "react";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

/** Um dado da turma; vazio, "Não informado". */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words">{children || SCHOOLS_TEXTS.notInformed}</dd>
    </div>
  );
}
