// O valor de uma inscrição como as telas o escrevem (INS-04), o mesmo na página pública, na prévia da
// configuração e nas listas. Sem React.

import { formatIsoDateBr } from "@/lib/dates/sao-paulo";
import { formatCurrency } from "@/lib/format";
import type { CurrentPrice } from "@/lib/registrations/price-rule";
import { ENROLLMENT_TEXTS as TEXTS } from "./texts";

/** "Gratuito" ou "R$ 50,00". */
export const amountText = (amount: number): string => (amount === 0 ? TEXTS.free : formatCurrency(amount));

/** "dd/mm" no ano de hoje; senão "dd/mm/aaaa". */
export function shortDate(date: string, today: string): string {
  const full = formatIsoDateBr(date);
  return date.slice(0, 4) === today.slice(0, 4) ? full.slice(0, 5) : full;
}

/** "R$ 120,00 até 10/04 · depois, R$ 150,00"; sem próximo valor, só o de hoje. */
export function priceLine(price: CurrentPrice, today: string): string {
  const now = amountText(price.amount);
  if (price.next_amount === null || !price.until) return now;
  return `${TEXTS.priceUntil(now, shortDate(price.until, today))} · ${TEXTS.priceNext(amountText(price.next_amount))}`;
}
