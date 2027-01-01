import { useRef } from "react";
import { RecordSheet } from "@/components/RecordSheet";
import { MemberSchoolsPanel } from "@/components/schools/MemberSchoolsPanel";
import type { NamedRef } from "@/lib/schools/certifications";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";

interface MemberSchoolsSheetProps {
  member: NamedRef;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** "Escolas de {Nome}" (T13), aberto pela linha de Membros: a leitura só acontece aqui. */
export function MemberSchoolsSheet({ member, onClose, onCloseAutoFocus }: MemberSchoolsSheetProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <RecordSheet
      ref={titleRef}
      open
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      title={SCHOOLS_TEXTS.memberSchools.sheetTitle(member.name)}
      closeLabel={SCHOOLS_TEXTS.memberSchools.close}
    >
      <MemberSchoolsPanel member={member} onOpenClass={onClose} />
    </RecordSheet>
  );
}
