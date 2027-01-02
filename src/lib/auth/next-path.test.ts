import { describe, expect, it } from "vitest";
import { loginPathWithNext, nextPathFrom, nextSearch, opensWithoutSession, safeNextPath } from "./next-path";

describe("safeNextPath: só um caminho deste site", () => {
  it.each([
    ["/register/class/1?step=who&who=me", "/register/class/1?step=who&who=me"],
    ["/members?q=ana#lista", "/members?q=ana#lista"],
    ["/cells/../members", "/members"],
    ["/a?volta=https://exemplo.invalid", "/a?volta=https://exemplo.invalid"],
  ])("aceita %s", (raw, expected) => expect(safeNextPath(raw)).toBe(expected));

  it.each([
    [null],
    [""],
    ["members"],
    ["https://exemplo.invalid/"],
    ["//exemplo.invalid"],
    ["///exemplo.invalid"],
    ["/\\exemplo.invalid"],
    ["\\\\exemplo.invalid"],
    ["/%2F/exemplo.invalid"],
    ["/%5Cexemplo.invalid"],
    ["/..//exemplo.invalid"],
    ["/.//exemplo.invalid"],
    ["/\t/exemplo.invalid"],
    ["/\n/exemplo.invalid"],
    ["/%09/exemplo.invalid"],
    ["/%0a/exemplo.invalid"],
    ["/a\u0000b"],
    ["/a b"],
    ["/a\u0085b"],
    ["javascript:alert(1)"],
    ["data:text/html,x"],
    ["/login"],
    ["/login?next=/login"],
    ["/change-password"],
    [`/${"a".repeat(600)}`],
  ])("recusa %j", (raw) => expect(safeNextPath(raw)).toBeNull());
});

describe("o next no endereço do login", () => {
  it("vai e volta codificado; inválido ou ausente é o início", () => {
    const path = loginPathWithNext("/register/event/1?step=who&who=me");
    expect(path).toBe("/login?next=%2Fregister%2Fevent%2F1%3Fstep%3Dwho%26who%3Dme");
    expect(nextPathFrom(path.slice("/login".length))).toBe("/register/event/1?step=who&who=me");
    expect(nextPathFrom("?next=%2F%2Fexemplo.invalid")).toBe("/");
    expect(nextPathFrom("")).toBe("/");
    expect(nextSearch("/")).toBe("");
  });

  it("só a página pública dispensa a conta", () => {
    expect(opensWithoutSession("/register/class/1")).toBe(true);
    expect(opensWithoutSession("/members")).toBe(false);
    expect(opensWithoutSession("/")).toBe(false);
  });
});
