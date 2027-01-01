// Valores por data da inscrição (INS-03, INS-04). Espelho de private.registration_last_day,
// registration_price_rule e registration_prices_problem: o banco decide, e a tela mostra antes. As duas
// leem registration-price-cases.json. Datas em "AAAA-MM-DD", de Brasília.

export type RegistrationKind = "class" | "event";

export interface RegistrationPrice {
  amount: number;
  /** O dia está incluído. Nulo só no último: vale até o prazo. */
  until: string | null;
}

export interface CurrentPrice {
  amount: number;
  until: string | null;
  next_amount: number | null;
  next_from: string | null;
}

export interface PriceListProblem {
  code: string;
  message: string;
  index: number;
}

export const MAX_PRICES = 10;
export const MAX_AMOUNT = 99999.99;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function nextDay(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

const earliest = (a: string, b: string) => (a < b ? a : b);

/** O último dia em que se aceita inscrição. */
export function registrationLastDay(kind: RegistrationKind, deadline: string | null, start: string, end: string): string {
  if (deadline === null) return start;
  return earliest(deadline, kind === "event" ? start : end);
}

/** O valor do dia, até quando vale e o próximo; nulo sem valor para o dia (inscrições encerradas). */
export function currentPrice(prices: RegistrationPrice[], today: string, lastDay: string): CurrentPrice | null {
  if (today > lastDay) return null;
  const index = prices.findIndex((price) => price.until === null || price.until >= today);
  if (index === -1) return null;
  const { amount, until } = prices[index];
  const next = until !== null && until < lastDay ? prices[index + 1] : undefined;
  return {
    amount,
    until,
    next_amount: next ? next.amount : null,
    next_from: next && until !== null ? nextDay(until) : null,
  };
}

function isValidAmount(amount: unknown): boolean {
  return (
    typeof amount === "number" &&
    amount >= 0 &&
    amount <= MAX_AMOUNT &&
    Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6
  );
}

/** O primeiro problema da lista, ou nulo. `saved`: as datas já gravadas, que podem ter passado. */
export function pricesProblem(
  prices: readonly { amount: unknown; until: unknown }[] | null,
  lastDay: string,
  today: string,
  saved: readonly string[] = [],
): PriceListProblem | null {
  if (!prices || prices.length === 0) {
    return { code: "price_required", message: "Informe pelo menos um valor.", index: 0 };
  }
  if (prices.length > MAX_PRICES) {
    return { code: "too_many_prices", message: "Informe no máximo 10 valores.", index: MAX_PRICES };
  }
  let previous: string | null = null;
  for (const [index, { amount, until }] of prices.entries()) {
    if (!isValidAmount(amount)) {
      return { code: "price_amount_invalid", message: "Informe um valor de R$ 0,00 a R$ 99.999,99.", index };
    }
    if (until === null || until === undefined) {
      if (index < prices.length - 1) {
        return { code: "price_until_required", message: "Só o último valor pode ficar sem data.", index };
      }
      continue;
    }
    if (typeof until !== "string" || !isRealDate(until)) {
      return { code: "price_until_invalid", message: "Data do valor inválida.", index };
    }
    if (previous !== null && until <= previous) {
      return { code: "price_dates_order", message: "As datas dos valores precisam ser crescentes, sem repetir.", index };
    }
    previous = until;
    if (until > lastDay) {
      return { code: "price_after_deadline", message: "A data do valor não pode passar do prazo de inscrição.", index };
    }
    if (until < today && !saved.includes(until)) {
      return { code: "price_until_past", message: "A data do valor não pode estar no passado.", index };
    }
  }
  return null;
}
