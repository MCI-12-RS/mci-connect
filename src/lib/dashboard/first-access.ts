import { formatCount } from "@/lib/format";

// O card "Primeiro acesso" do Dashboard (spec E3, RN-14, T-LG1, UX-01 a
// UX-04). A regra de exibição e o arredondamento, sem React e sem Supabase.
// Os números vêm prontos da `dashboard_first_access` (DT-09): `pending`, as
// contas com a senha do sistema antigo que ainda não entraram, e `total`, as
// que a receberam na carga; os dois só de cadastros não excluídos.

/** A resposta da `dashboard_first_access` (uma linha, só contagens; RN-14 c). */
export interface FirstAccessNumbers {
  pending: number;
  total: number;
}

/** Sem resposta (nenhuma linha): o mesmo que "sem pendentes". */
export const NO_FIRST_ACCESS: FirstAccessNumbers = { pending: 0, total: 0 };

export const FIRST_ACCESS_TEXTS = {
  section: "Primeiro acesso",
  title: "Contas sem primeiro acesso",
  error: "Não foi possível carregar o primeiro acesso. Verifique a conexão e tente de novo.",
  /** O separador entre o título e o número, o do número e o fim de cada frase, só para o leitor de tela (UX-09). */
  numberSeparator: ": ",
  afterNumber: ", ",
  sentenceEnd: ".",
} as const;

/** O card aparece só enquanto há pelo menos uma conta sem primeiro acesso (RN-14 f). */
export function showFirstAccess(numbers: FirstAccessNumbers): boolean {
  return numbers.pending > 0;
}

/** Quantas já fizeram o primeiro acesso: `total − pending`, nunca negativo. */
export function firstAccessDone({ pending, total }: FirstAccessNumbers): number {
  return Math.max(0, total - pending);
}

/**
 * A porcentagem já concluída, arredondada para baixo (UX-04): nunca "100%"
 * enquanto falta alguém. `null` quando há quem já entrou e a conta dá 0
 * ("Menos de 1%").
 */
export function firstAccessPercent(numbers: FirstAccessNumbers): number | null {
  const done = firstAccessDone(numbers);
  if (numbers.total <= 0 || done === 0) return 0;
  const percent = Math.floor((done * 100) / numbers.total);
  return percent === 0 ? null : Math.min(percent, 100);
}

/** A largura do preenchimento da barra, em % (0 a 100). O mínimo de 4 px fica no componente. */
export function firstAccessBarWidth(numbers: FirstAccessNumbers): number {
  if (numbers.total <= 0) return 0;
  return Math.min(100, (firstAccessDone(numbers) * 100) / numbers.total);
}

/** "de 1.240 contas com a senha do sistema antigo" (ou "de 1 conta …"). */
export function firstAccessSupportText(total: number): string {
  return total === 1
    ? "de 1 conta com a senha do sistema antigo"
    : `de ${formatCount(total)} contas com a senha do sistema antigo`;
}

/** "83% já fizeram o primeiro acesso" ou "Menos de 1% já fizeram o primeiro acesso". */
export function firstAccessPercentText(numbers: FirstAccessNumbers): string {
  const percent = firstAccessPercent(numbers);
  return percent === null ? "Menos de 1% já fizeram o primeiro acesso" : `${percent}% já fizeram o primeiro acesso`;
}

/** A leitura do card inteiro, na ordem do DOM (UX-09). */
export function firstAccessSpokenText(numbers: FirstAccessNumbers): string {
  const { numberSeparator, afterNumber, sentenceEnd, title } = FIRST_ACCESS_TEXTS;
  return (
    `${title}${numberSeparator}${formatCount(numbers.pending)}${afterNumber}${firstAccessSupportText(numbers.total)}${sentenceEnd} ` +
    `${firstAccessPercentText(numbers)}${sentenceEnd}`
  );
}

/** A linha da RPC (números inteiros não negativos); fora disso, nada (o card não aparece). */
export function readFirstAccess(row: unknown): FirstAccessNumbers {
  if (typeof row !== "object" || row === null) return NO_FIRST_ACCESS;
  const pending = "pending" in row ? row.pending : undefined;
  const total = "total" in row ? row.total : undefined;
  const valid = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
  return valid(pending) && valid(total) ? { pending, total } : NO_FIRST_ACCESS;
}
