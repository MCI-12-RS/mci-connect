import { forwardRef, type ReactNode, type Ref } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, Search } from "lucide-react";
import { invalidBorder } from "@/components/cells/cell-form-ui";
import { FieldMessages } from "@/components/members/FieldMessages";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { FROM_DETAIL_STATE } from "@/hooks/use-list-return-focus";
import { fieldA11yProps } from "@/lib/a11y";
import { cameFromList } from "@/lib/cells/detail";
import { schoolColorStyle } from "@/lib/schools/school-form";
import { SCHOOLS_TEXTS } from "@/lib/schools/texts";
import { cn } from "@/lib/utils";

// As partes comuns das telas de Escolas e Turmas (ESC.02): estados, volta e a cor da escola.

/** "Não foi possível carregar {…}." e "Tentar de novo". */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="space-y-3 text-foreground">
        <p>{SCHOOLS_TEXTS.loadFailed(what)}</p>
        <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onRetry}>
          {SCHOOLS_TEXTS.tryAgain}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** A primeira carga, no formato dos cartões ou das linhas. */
export function LoadingBlocks({ count = 5, className = "h-20 w-full" }: { count?: number; className?: string }) {
  return (
    <div className="space-y-3" aria-busy="true" data-testid="schools-loading">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={className} />
      ))}
    </div>
  );
}

/**
 * "← Escolas" e "← Turmas": vindo da lista, o voltar do histórico (a lista com os mesmos filtros);
 * por link, a lista.
 */
export function BackToList({ path, label }: { path: string; label: string }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const content = (
    <>
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {label}
    </>
  );
  const className = "-ml-3 h-11 px-3 md:h-9";
  if (cameFromList(state)) {
    return (
      <Button type="button" variant="ghost" className={className} onClick={() => navigate(-1)}>
        {content}
      </Button>
    );
  }
  return (
    <Button asChild variant="ghost" className={className}>
      <Link to={path} state={FROM_DETAIL_STATE}>{content}</Link>
    </Button>
  );
}

interface RecordNotFoundProps {
  /** O `h1`, o mesmo da tela: nada revela se o registro existe. */
  title: string;
  message: string;
  back: ReactNode;
}

/** O registro inexistente, invisível ou excluído: o mesmo texto para os três. */
export const RecordNotFound = forwardRef<HTMLHeadingElement, RecordNotFoundProps>(({ title, message, back }, ref) => (
  <div className="space-y-4">
    {back}
    <h1 ref={ref} tabIndex={-1} className="text-2xl font-bold outline-none md:text-3xl">
      {title}
    </h1>
    <p className="text-muted-foreground">{message}</p>
  </div>
));
RecordNotFound.displayName = "RecordNotFound";

/** A faixa no topo da página da escola: só decoração. */
export function SchoolColorBand({ primary, secondary }: { primary: string | null; secondary: string | null }) {
  const second = schoolColorStyle(secondary);
  return (
    <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true" data-testid="school-band">
      <div className="flex-1 bg-primary" style={schoolColorStyle(primary)} />
      {second && <div className="w-1/4" style={second} />}
    </div>
  );
}

interface SearchFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** O erro da escolha que a busca serve (P21). */
  error?: string | null;
  className?: string;
}

/** O campo de busca das listas de Escolas, Turmas e Alunos. */
export function SearchField({ id, label, placeholder, value, onChange, inputRef, error, className }: SearchFieldProps) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          id={id}
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          placeholder={placeholder}
          value={value}
          maxLength={100}
          onChange={(event) => onChange(event.target.value)}
          // Dentro de um formulário, o Enter buscaria e enviaria junto.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          className={cn("h-11 pl-10 lg:h-10", invalidBorder(!!error))}
          {...fieldA11yProps(id, { error })}
        />
      </div>
      <FieldMessages id={id} error={error} />
    </div>
  );
}

interface RecordHeaderProps {
  back: ReactNode;
  /** A linha em cima do título (o link da escola, na turma). */
  overline?: ReactNode;
  title: string;
  badge?: ReactNode;
  /** As ações, à direita do título. */
  actions?: ReactNode;
}

/** O topo da página da escola, da turma e da "Minha turma": o `h1` recebe o foco ao abrir. */
export const RecordHeader = forwardRef<HTMLHeadingElement, RecordHeaderProps>(({ back, overline, title, badge, actions }, ref) => (
  <div className="space-y-2">
    {back}
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        {overline}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 ref={ref} tabIndex={-1} className="min-w-0 break-words text-2xl font-bold outline-none md:text-3xl">
            {title}
          </h1>
          {badge}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  </div>
));
RecordHeader.displayName = "RecordHeader";
