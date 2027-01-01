import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DiscardChangesDialog } from "@/components/form/DiscardChangesDialog";
import { MemberSchoolsPanel } from "@/components/schools/MemberSchoolsPanel";
import type { NamedRef } from "@/lib/schools/certifications";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface MemberSchoolsSectionProps {
  member: NamedRef;
  /** O cadastro tem alterações: "Ver turma" pede antes "Descartar as alterações?". */
  isDirty: () => boolean;
  /** O cadastro está sendo gravado: nada o fecha (P44). */
  busy: boolean;
  /** Fecha o cadastro ao abrir a turma. */
  onClose: () => void;
}

/** "Escolas" no cadastro de um membro (T13), fora do que o "Salvar" do cadastro grava. */
export function MemberSchoolsSection({ member, isDirty, busy, onClose }: MemberSchoolsSectionProps) {
  const navigate = useNavigate();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{SCHOOLS_TEXTS.memberSchools.title}</h2>
      <MemberSchoolsPanel
        member={member}
        onOpenClass={(event, path) => {
          if (busy) {
            event.preventDefault();
            return;
          }
          if (!isDirty()) {
            onClose();
            return;
          }
          event.preventDefault();
          setLeavingTo(path);
        }}
      />
      <DiscardChangesDialog
        open={leavingTo !== null}
        onOpenChange={(open) => !open && setLeavingTo(null)}
        onDiscard={() => {
          if (leavingTo) navigate(leavingTo);
          onClose();
        }}
      />
    </section>
  );
}
