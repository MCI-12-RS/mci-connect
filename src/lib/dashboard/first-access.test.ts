import { describe, expect, it } from "vitest";
import {
  NO_FIRST_ACCESS,
  firstAccessBarWidth,
  firstAccessDone,
  firstAccessPercent,
  firstAccessPercentText,
  firstAccessSpokenText,
  firstAccessSupportText,
  readFirstAccess,
  showFirstAccess,
} from "./first-access";

describe("card 'Primeiro acesso' (spec E3, RN-14, UX-01 a UX-04)", () => {
  it("RN-14 f: aparece só com pelo menos uma conta pendente", () => {
    expect(showFirstAccess({ pending: 208, total: 1240 })).toBe(true);
    expect(showFirstAccess({ pending: 1, total: 1 })).toBe(true);
    expect(showFirstAccess({ pending: 0, total: 1240 })).toBe(false);
    expect(showFirstAccess(NO_FIRST_ACCESS)).toBe(false);
  });

  it("UX-04: a porcentagem é arredondada para baixo, nunca 100% com alguém pendente, e 'Menos de 1%' quando cabe", () => {
    expect(firstAccessPercentText({ pending: 208, total: 1240 })).toBe("83% já fizeram o primeiro acesso");
    expect(firstAccessPercentText({ pending: 1, total: 1240 })).toBe("99% já fizeram o primeiro acesso");
    expect(firstAccessPercentText({ pending: 1235, total: 1240 })).toBe("Menos de 1% já fizeram o primeiro acesso");
    expect(firstAccessPercentText({ pending: 1240, total: 1240 })).toBe("0% já fizeram o primeiro acesso");
    expect(firstAccessPercent({ pending: 1, total: 1 })).toBe(0);
    expect(firstAccessPercent({ pending: 1, total: 100_000 })).toBe(99);
  });

  it("já fizeram = total − pendentes, e a barra segue a fração exata", () => {
    expect(firstAccessDone({ pending: 208, total: 1240 })).toBe(1032);
    expect(firstAccessDone({ pending: 5, total: 3 })).toBe(0);
    expect(firstAccessBarWidth({ pending: 620, total: 1240 })).toBe(50);
    expect(firstAccessBarWidth({ pending: 1240, total: 1240 })).toBe(0);
    expect(firstAccessBarWidth(NO_FIRST_ACCESS)).toBe(0);
  });

  it("UX-01: o apoio no plural e no singular, com o separador de milhar", () => {
    expect(firstAccessSupportText(1240)).toBe("de 1.240 contas com a senha do sistema antigo");
    expect(firstAccessSupportText(20000)).toBe("de 20.000 contas com a senha do sistema antigo");
    expect(firstAccessSupportText(1)).toBe("de 1 conta com a senha do sistema antigo");
  });

  it("UX-09: a leitura do card", () => {
    expect(firstAccessSpokenText({ pending: 208, total: 1240 })).toBe(
      "Contas sem primeiro acesso: 208, de 1.240 contas com a senha do sistema antigo. 83% já fizeram o primeiro acesso.",
    );
  });

  it("a linha da RPC: só inteiros não negativos; o resto vira 'sem pendentes'", () => {
    expect(readFirstAccess({ pending: 2, total: 3 })).toEqual({ pending: 2, total: 3 });
    expect(readFirstAccess(undefined)).toEqual(NO_FIRST_ACCESS);
    expect(readFirstAccess({ pending: "2", total: 3 })).toEqual(NO_FIRST_ACCESS);
    expect(readFirstAccess({ pending: -1, total: 3 })).toEqual(NO_FIRST_ACCESS);
  });
});
