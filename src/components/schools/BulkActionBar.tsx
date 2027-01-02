import { useEffect, type ReactNode, type Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";
import { useFooterClearance } from "@/hooks/use-footer-clearance";

interface BulkAction {
  label: string;
  icon?: LucideIcon;
  variant?: "default" | "outline";
  disabled?: boolean;
  onClick: (opener: HTMLElement) => void;
}

export interface BulkActionBarProps {
  /** O nome da região: "Ações dos alunos selecionados". */
  label: string;
  /** "3 selecionados", anunciado a cada mudança. */
  countText: string;
  /** Até duas ações (P4). */
  actions: readonly BulkAction[];
  disabled: boolean;
  /** As demais, no "⋯". */
  more: readonly RowAction[];
  moreLabel: string;
}

/**
 * A barra de ações em lote (P4): fixa no rodapé da janela enquanto se escolhe. É `fixed`, e não `sticky`,
 * porque o `main` do AppLayout tem `overflow-auto` e cresce com a página; a partir de 768 px, começa depois
 * do menu (`w-64`). O espaçador deixa a altura dela livre no fim da lista.
 */
function BulkActionBar({ label, countText, actions, disabled, more, moreLabel, barRef }: BulkActionBarProps & { barRef: Ref<HTMLDivElement> }) {
  return (
    <>
      <div className="h-28 sm:h-20" aria-hidden="true" />
      <div
        ref={barRef}
        role="region"
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_hsl(var(--foreground)/0.08)] md:left-64 md:px-6"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="text-sm font-medium">
            {countText}
          </p>
          <div className="flex items-center gap-2">
            {actions.map(({ label: text, icon: Icon, variant = "default", disabled: unavailable, onClick }, index) => (
              <Button
                // A posição, e não o texto: a contagem muda o rótulo, e remontar o botão perderia o foco.
                key={index}
                type="button"
                variant={variant}
                className="h-auto min-h-11 flex-1 whitespace-normal px-3 sm:flex-none"
                disabled={disabled || unavailable}
                onClick={(event) => onClick(event.currentTarget)}
              >
                {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
                {text}
              </Button>
            ))}
            {!disabled && <RowActionsMenu label={moreLabel} actions={more} />}
          </div>
        </div>
      </div>
    </>
  );
}

interface BulkActionAreaProps {
  /** Nula enquanto não há o que fazer em lote. */
  bar: BulkActionBarProps | null;
  children: ReactNode;
}

/** A lista e a barra do lote: o controle em foco na lista nunca fica atrás da barra (WCAG 2.4.11). */
export function BulkActionArea({ bar, children }: BulkActionAreaProps) {
  const { bodyRef, footerRef, onFocus, onPointerDown } = useFooterClearance();
  const shown = bar !== null;
  // A barra pode aparecer por cima de quem já está em foco: a caixa marcada pelo teclado.
  useEffect(() => {
    if (shown) onFocus();
  }, [shown, onFocus]);
  return (
    <>
      <div ref={bodyRef} onFocus={onFocus} onPointerDown={onPointerDown} className="space-y-4">
        {children}
      </div>
      {bar && <BulkActionBar {...bar} barRef={footerRef} />}
    </>
  );
}
