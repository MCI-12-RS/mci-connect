import { useState } from "react";
import { CalendarDays, MapPin, UserRound } from "lucide-react";
import { SchoolColorBand } from "@/components/schools/SchoolScreenParts";
import { Button } from "@/components/ui/button";
import { useHeadingFocus } from "@/hooks/use-heading-focus";
import { pageTitle, targetPeriod, teachersLine, whereAndWhen } from "@/lib/registration/labels";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { RegistrationPage } from "@/lib/registration/types";
import { cn } from "@/lib/utils";
import { RegistrationActions, RegistrationCard } from "./RegistrationCard";
import { EntityImage } from "@/components/images/EntityImage";

const TEXTS = REGISTRATION_TEXTS.page;

/** Acima disto (ou de 5 linhas), a descrição começa recolhida. */
const LONG_DESCRIPTION = 280;

function Description({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > LONG_DESCRIPTION || text.split("\n").length > 5;
  return (
    <div>
      <p className={cn("whitespace-pre-line break-words text-sm", long && !expanded && "line-clamp-5")}>{text}</p>
      {long && (
        <Button type="button" variant="link" className="h-11 px-0" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? TEXTS.readLess : TEXTS.readMore}
        </Button>
      )}
    </div>
  );
}

/** A página pública da turma ou do evento (T2P, INS-24): só divulgação, sem inscritos nem alunos. */
export function TargetPage({ page, signedIn }: { page: RegistrationPage; signedIn: boolean }) {
  const headingRef = useHeadingFocus(page.id);
  const { details, kind } = page;
  const isClass = kind === "class";
  const title = pageTitle(page);
  const period = details ? targetPeriod(details, kind) : "";
  const meeting = details && isClass ? whereAndWhen(details) : "";
  const teachers = details && teachersLine(details);

  return (
    <div className="space-y-5 pb-8">
      {/* A imagem da escola é opcional; a do evento, sem ela, é a arte neutra (PAD-EE-B). */}
      {details && (details.image_path || !isClass) && <EntityImage path={details.image_path} title={title} className="rounded-lg" />}
      {details && isClass && <SchoolColorBand primary={details.primary_color} secondary={details.secondary_color} />}
      <div className="space-y-2">
        <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold outline-none">
          {title}
        </h1>
        {isClass && page.school_name && <p className="break-words font-medium">{TEXTS.class(page.name)}</p>}
        <ul className="space-y-1 text-sm text-muted-foreground [&_svg]:mt-0.5 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&>li]:flex [&>li]:gap-2">
          {period && (
            <li>
              <CalendarDays aria-hidden="true" />
              <span>{period}</span>
            </li>
          )}
          {(meeting || (!isClass && details?.location)) && (
            <li>
              <MapPin aria-hidden="true" />
              <span className="break-words">{meeting || details?.location}</span>
            </li>
          )}
          {teachers && (
            <li>
              <UserRound aria-hidden="true" />
              <span className="break-words">{teachers}</span>
            </li>
          )}
        </ul>
      </div>
      {details?.description && <Description text={details.description} />}
      {details ? <RegistrationCard page={page} signedIn={signedIn} /> : <RegistrationActions page={page} signedIn={signedIn} />}
    </div>
  );
}
