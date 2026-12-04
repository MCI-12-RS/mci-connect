import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * As colunas da grade (UX-03 do E2.14): no máximo 1 abaixo de 360 px, 2 até
 * 767 px, 3 até 1023 px, 4 até 1279 px, 6 até 1439 px e 7 a partir dela. O
 * card nunca fica abaixo de 8,75rem, a largura que cabe "evangelísticas" numa
 * linha: com a fonte do sistema maior ou com zoom, a grade cai para menos
 * colunas (UX-16), sem rolar na horizontal.
 */
const GRID = cn(
  "grid gap-[var(--stat-gap)] [--stat-gap:0.75rem] md:[--stat-gap:1rem]",
  "[--stat-cols:1] min-[360px]:[--stat-cols:2] min-[768px]:[--stat-cols:3] min-[1024px]:[--stat-cols:4] min-[1280px]:[--stat-cols:6] min-[1440px]:[--stat-cols:7]",
  "grid-cols-[repeat(auto-fill,minmax(max(8.75rem,calc((100%_-_(var(--stat-cols)_-_1)_*_var(--stat-gap))_/_var(--stat-cols))),1fr))]",
);

/**
 * A grade de cards de número (P114): uma lista. O `role="list"` volta a
 * semântica que o Safari tira com `list-style: none`.
 */
const StatGrid = ({ children, className }: { children: ReactNode; className?: string }) => (
  <ul role="list" className={cn(GRID, className)}>
    {children}
  </ul>
);

export default StatGrid;
