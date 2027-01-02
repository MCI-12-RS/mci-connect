import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoHorizontalScroll } from "./escolas-support";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import * as I from "./inscricao-support";

// A inscrição com login e Minhas inscrições na stack local (INS.03, T14 e T16): UX-EE-06, 16, 17, 22 e 48. Em série: os testes usam o que os anteriores gravaram. Rode com --workers=1.

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 360, height: 740 } });

const OTTO = { name: "Otto Inscrito Farias", cpf: I.cpf(70), birthDate: "1988-09-10" };
let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await I.cleanup(env);
  await I.seed(env);
});
test.beforeEach(() => void I.resetThrottle(env));
test.afterAll(() => I.cleanup(env));

async function choose(page: Page, label: string, search: string, option: string | RegExp) {
  await page.getByLabel(label).fill(search);
  await page.getByRole("option", { name: option }).click();
}

const registration = (target: string, name: string, columns: string) =>
  sql(
    env,
    `SELECT ${columns} FROM public.registrations r JOIN public.members m ON m.id = r.member_id
      WHERE ${lit(target)} IN (r.event_id::text, r.class_id::text) AND m.name = ${lit(name)}`,
  );

test("entra pela página, volta a ela e se inscreve, com Meus dados salvos no cadastro", async ({ page }) => {
  await page.goto(I.eventPath(I.EVENT));
  await page.getByRole("link", { name: "Entrar com a minha conta" }).click();
  await I.fillLogin(page);
  await expect(page).toHaveURL(new RegExp(`${I.eventPath(I.EVENT)}$`));
  await expect(page.getByRole("link", { name: "Entrar com a minha conta" })).toHaveCount(0);

  await page.getByRole("link", { name: "Inscrever-me" }).click();
  await expect(I.heading(page, "Para quem é a inscrição?")).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(I.heading(page, "Meus dados")).toBeVisible();
  await expect(page.getByText("também é salvo no seu cadastro")).toBeVisible();
  await page.getByLabel("Telefone").fill("5133330000");
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(I.heading(page, "Revisão")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();
  await expect(I.heading(page, "Inscrição confirmada")).toBeVisible();
  await expect(page.getByTestId("receipt").getByText(I.RUTE.name)).toBeVisible();
  expect(registration(I.EVENT.id, I.RUTE.name, "r.status, r.channel, public.normalize_digits(m.phone)")).toBe("confirmed|self|5133330000");

  // A página do evento passa a mostrar a situação (INS-27).
  await page.goto(I.eventPath(I.EVENT));
  await expect(page.getByText("Sua inscrição")).toBeVisible();
  await expect(page.getByRole("link", { name: "Inscrever-me" })).toHaveCount(0);
  await page.getByRole("link", { name: "Ver comprovante" }).click();
  await expect(page.getByTestId("receipt")).toBeVisible();
});

test("UX-EE-17 e 48: outra pessoa, com o ministério e a célula dele, numa turma com aprovação", async ({ page }) => {
  await I.signIn(page);
  await page.goto(`${I.classPath(I.APPROVAL_CLASS)}?step=data&who=other`);
  await expect(I.heading(page, "Dados da pessoa")).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Escolha o ministério.")).toBeVisible();

  await page.getByLabel("Nome *").fill(OTTO.name);
  await page.getByText("Masculino").click();
  await page.getByLabel("Data de nascimento *").fill(OTTO.birthDate);
  await page.getByLabel("CPF *").fill(OTTO.cpf);
  await page.getByLabel("É vinculado a uma célula?").click();
  await expect(page.getByText("Escolha primeiro o ministério.")).toBeVisible();
  await choose(page, "Ministério *", "Rute", /Rute/);
  await choose(page, "Célula *", "Rute", "Rute Inscrita Prado · quarta · Centro");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Confirme que você tem a autorização da pessoa.")).toBeVisible();
  await page.getByLabel(/Tenho autorização desta pessoa/).check();
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(I.heading(page, "Revisão")).toBeVisible();
  await expect(page.getByText("A matrícula depende da aprovação da coordenação da escola.")).toBeVisible();
  // "Editar dados" não perde o que foi preenchido.
  await page.getByRole("button", { name: "Editar dados" }).click();
  await expect(page.getByLabel("Nome *")).toHaveValue(OTTO.name);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();

  await expect(I.heading(page, "Inscrição confirmada")).toBeVisible();
  await expect(page.getByText("Aguardando aprovação").first()).toBeVisible();
  expect(registration(I.APPROVAL_CLASS.id, OTTO.name, "r.channel, r.enrollment_step, r.ministry_g12_id, r.cell_id IS NOT NULL, m.in_consolidation")).toBe(
    `other|awaiting_approval|${I.RUTE.id}|t|t`,
  );
});

test("outra pessoa já cadastrada: a inscrição vai para o cadastro que existe, sem pedir ministério", async ({ page }) => {
  await I.signIn(page);
  await page.goto(`${I.eventPath(I.EVENT)}?step=data&who=other`);
  await page.getByLabel("Nome *").fill("Ivo Informado Errado");
  await page.getByText("Masculino").click();
  await page.getByLabel("Data de nascimento *").fill("1990-01-01");
  await page.getByLabel("CPF *").fill(I.IVO.cpf);
  await page.getByLabel("CPF *").blur();
  await expect(page.getByText(/já tem cadastro na igreja/)).toBeVisible();
  await expect(page.getByLabel("Ministério *")).toHaveCount(0);
  await page.getByLabel(/Tenho autorização desta pessoa/).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();
  await expect(I.heading(page, "Inscrição confirmada")).toBeVisible();
  expect(registration(I.EVENT.id, I.IVO.name, "r.status, r.channel, m.birth_date, m.in_consolidation")).toBe(`confirmed|other|${I.IVO.birthDate}|f`);
});

test("UX-EE-16: fora da regra, diz o motivo antes do formulário", async ({ page }) => {
  await I.signIn(page);
  await page.goto(I.eventPath(I.MEN_EVENT));
  await expect(page.getByText("Só homens · todas as idades")).toBeVisible();
  await expect(page.getByRole("link", { name: "Inscrever-me" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Inscrever outra pessoa" })).toBeVisible();
  await page.goto(`${I.eventPath(I.MEN_EVENT)}?step=who`);
  await expect(page.getByLabel("Para mim")).toBeDisabled();
});

test("WCAG 2.4.11: o foco nunca fica sob o rodapé em Meus dados e em Dados da pessoa", async ({ page }) => {
  await I.signIn(page);
  for (const viewport of I.SMALL_SCREENS) {
    await page.setViewportSize(viewport);
    await page.goto(`${I.classPath(I.APPROVAL_CLASS)}?step=data&who=me`);
    await expect(I.heading(page, "Meus dados")).toBeVisible();
    await expectNoHorizontalScroll(page);
    expect(await I.expectFocusAboveFooter(page)).toBeGreaterThanOrEqual(10);

    await page.goto(`${I.eventPath(I.EVENT)}?step=data&who=other`);
    await expect(I.heading(page, "Dados da pessoa")).toBeVisible();
    await page.getByRole("button", { name: "Mais dados (opcional)" }).click();
    expect(await I.expectFocusAboveFooter(page)).toBeGreaterThanOrEqual(12);
    // Com os erros, o rodapé cresce.
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText(/^Confira os campos destacados/)).toBeVisible();
    await I.expectFocusedFieldClear(page);
    expect(await I.expectFocusAboveFooter(page)).toBeGreaterThanOrEqual(12);
    await expectNoHorizontalScroll(page);
  }
});

test("UX-EE-22: Minhas inscrições em cartões e em tabela, com o comprovante e sem cancelar", async ({ page }) => {
  await I.signIn(page);
  await page.goto("/my-registrations");
  await expect(page.getByRole("status").filter({ hasText: "3 inscrições" })).toBeVisible();
  await expect(page.getByText(OTTO.name)).toBeVisible();
  await expect(page.getByRole("button", { name: /cancelar/i })).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  const open = page.getByRole("button", { name: `Ver comprovante: ${I.EVENT.name}, Você` });
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Comprovante" });
  await expect(sheet.getByText(/^ZZPUB-/)).toBeVisible();
  await expect(sheet.getByText(I.RUTE.name)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("table")).toBeVisible();
  await expectNoHorizontalScroll(page);
  const { violations } = await new AxeBuilder({ page }).include("main").disableRules(["color-contrast"]).analyze();
  expect(violations).toEqual([]);
});
