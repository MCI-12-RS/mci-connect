// INS.01 (DT-EE-14): as regras puras da inscrição no banco e na tela leem as mesmas tabelas de casos
// (supabase/tests/fixtures/registration-{block,price}-cases.json). O pgTAP é gerado delas: este teste falha
// se o SQL gravado estiver desatualizado. Para corrigir:
// node supabase/tests/fixtures/generate-registration-cases.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  registrationBlock,
  type RegistrationAudience,
  type RegistrationPersonFacts,
  type RegistrationTargetFacts,
} from "@/lib/registrations/block-rule";
import {
  currentPrice,
  pricesProblem,
  registrationLastDay,
  type CurrentPrice,
  type RegistrationKind,
  type RegistrationPrice,
} from "@/lib/registrations/price-rule";

const fixtures = resolve(__dirname, "../../supabase/tests/fixtures");
const read = <T>(file: string): T => JSON.parse(readFileSync(resolve(fixtures, file), "utf8"));

interface BlockCases {
  target_base: Record<RegistrationKind, RegistrationTargetFacts>;
  person_base: RegistrationPersonFacts;
  cases: {
    id: string;
    note: string;
    kind: RegistrationKind;
    target: Partial<RegistrationTargetFacts>;
    person: Partial<RegistrationPersonFacts> | null;
    audience: RegistrationAudience;
    code: string | null;
    message: string | null;
  }[];
}
interface PriceCases {
  last_day: { id: string; kind: RegistrationKind; deadline: string | null; start: string; end: string; expected: string }[];
  price: { id: string; note: string; prices: RegistrationPrice[]; today: string; last_day: string; expected: CurrentPrice | null }[];
  list_context: { today: string; last_day: string };
  list: {
    id: string;
    note: string;
    prices: { amount: unknown; until: unknown }[] | null;
    saved: string[];
    code: string | null;
    message: string | null;
    index: number | null;
  }[];
}
const block = read<BlockCases>("registration-block-cases.json");
const price = read<PriceCases>("registration-price-cases.json");

describe("INS.01 DT-EE-14: tabelas de casos da inscrição", () => {
  it("o SQL gerado do pgTAP está em dia com os JSON de casos", () => {
    const expected = execFileSync("node", [resolve(fixtures, "generate-registration-cases.mjs"), "--stdout"], {
      encoding: "utf8",
    });
    expect(readFileSync(resolve(fixtures, "../database/ins01_02_cases.test.sql"), "utf8")).toBe(expected);
  });

  it.each(price.last_day)("último dia: $id", (c) => {
    expect(registrationLastDay(c.kind, c.deadline, c.start, c.end)).toBe(c.expected);
  });

  it.each(price.price)("valor do dia: $id ($note)", (c) => {
    expect(currentPrice(c.prices, c.today, c.last_day)).toEqual(c.expected);
  });

  it.each(price.list)("lista de valores: $id ($note)", (c) => {
    const expected = c.code ? { code: c.code, message: c.message, index: c.index } : null;
    expect(pricesProblem(c.prices, price.list_context.last_day, price.list_context.today, c.saved)).toEqual(expected);
  });

  it.each(block.cases)("recusa: $id ($note)", (c) => {
    const target = { ...block.target_base[c.kind], ...c.target };
    const person = c.person === null ? null : { ...block.person_base, ...c.person };
    const expected = c.code ? { code: c.code, message: c.message } : null;
    expect(registrationBlock(target, person, c.audience)).toEqual(expected);
  });
});
