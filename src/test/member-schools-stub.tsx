// A seção "Escolas" do cadastro (ESC.02, T13) trocada por um marcador nos testes do formulário de
// membro, que não montam o roteador nem as leituras dela (como o `record-authorship-stub.tsx`).
import type { NamedRef } from "@/lib/schools/certifications";

export function MemberSchoolsSectionStub({ member }: { member: NamedRef }) {
  return <div data-testid="member-schools" data-member-id={member.id} />;
}
