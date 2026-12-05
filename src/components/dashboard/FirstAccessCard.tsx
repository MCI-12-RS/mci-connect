import { KeyRound } from "lucide-react";
import {
  FIRST_ACCESS_TEXTS,
  firstAccessBarWidth,
  firstAccessPercentText,
  firstAccessSupportText,
  type FirstAccessNumbers,
} from "@/lib/dashboard/first-access";
import { formatCount } from "@/lib/format";

/**
 * O card "Contas sem primeiro acesso" (spec E3, T-LG1): só números, em tom
 * neutro (P111), sem link, sem botão e fora do Tab (RN-14 c, UX-02). A leitura
 * segue a ordem do DOM, com a pontuação em `sr-only` (UX-09); o ícone e a barra
 * são `aria-hidden`, e a barra só reforça o texto da porcentagem.
 */
const FirstAccessCard = ({ numbers }: { numbers: FirstAccessNumbers }) => {
  const width = firstAccessBarWidth(numbers);
  return (
    <div className="w-full max-w-xl space-y-2 rounded-lg border bg-card p-4 text-card-foreground">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium leading-snug text-muted-foreground">
          {FIRST_ACCESS_TEXTS.title}
          <span className="sr-only">{FIRST_ACCESS_TEXTS.numberSeparator}</span>
        </span>
        <KeyRound className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
      <p className="text-3xl font-bold tabular-nums text-foreground">
        {formatCount(numbers.pending)}
        <span className="sr-only">{FIRST_ACCESS_TEXTS.afterNumber}</span>
      </p>
      <p className="text-sm text-muted-foreground">
        {firstAccessSupportText(numbers.total)}
        <span className="sr-only">{FIRST_ACCESS_TEXTS.sentenceEnd}</span>
      </p>
      <div aria-hidden="true" data-testid="first-access-bar" className="h-2 w-full overflow-hidden rounded-full bg-muted">
        {width > 0 && <div className="h-full min-w-1 rounded-full bg-primary" style={{ width: `${width}%` }} />}
      </div>
      <p className="text-sm text-foreground">
        {firstAccessPercentText(numbers)}
        <span className="sr-only">{FIRST_ACCESS_TEXTS.sentenceEnd}</span>
      </p>
    </div>
  );
};

export default FirstAccessCard;
