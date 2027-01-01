import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import RowActionsMenu, { type RowAction } from "@/components/RowActionsMenu";

interface BulkAction {
  label: string;
  icon?: LucideIcon;
  variant?: "default" | "outline";
  disabled?: boolean;
  onClick: (opener: HTMLElement) => void;
}

interface BulkActionBarProps {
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
export function BulkActionBar({ label, countText, actions, disabled, more, moreLabel }: BulkActionBarProps) {
  return (
    <>
      <div className="h-28 sm:h-20" aria-hidden="true" />
      <div
        role="region"
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_hsl(var(--foreground)/0.08)] md:left-64 md:px-6"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="text-sm font-medium">
            {countText}
          </p>
          <div className="flex items-center gap-2">
            {actions.map(({ label: text, icon: Icon, variant = "default", disabled: unavailable, onClick }) => (
              <Button
                key={text}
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
