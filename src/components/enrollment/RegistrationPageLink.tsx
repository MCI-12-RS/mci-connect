import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { registrationPath } from "@/lib/registration/paths";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";

/** "Abrir página de inscrição" de uma turma, no cartão dela (T2). */
export function ClassRegistrationLink({ classId, name }: { classId: string; name: string }) {
  return (
    <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
      <Link to={registrationPath("class", classId)} aria-label={ENROLLMENT_TEXTS.openPageLabel(name)}>
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
        {ENROLLMENT_TEXTS.openPage}
      </Link>
    </Button>
  );
}
