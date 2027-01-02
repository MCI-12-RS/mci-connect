import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoHorizontalScroll } from "./escolas-support";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import * as I from "./inscricao-support";

// A página pública e a inscrição sem login na stack local (INS.03, T2P, T14 e T16): UX-EE-18, 36 a 42 e 46.
// Em série: os testes usam o que os anteriores gravaram. Rode com --workers=1.

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 360, height: 740 } });

const NADIA = { name: "Nadia Inscrita Caminho", cpf: I.cpf(50), birthDate: "2001-04-12", mobile: "51920530050" };
let env: E2EEnv;
let closeStub: () => Promise<void>;

test.beforeAll(async () => {
  env = e2eEnv();
  await I.cleanup(env);
  await I.seed(env);
  closeStub = await I.openStub();
});
test.beforeEach(async ({ page }) => {
  I.resetThrottle(env);
  await I.mockTurnstile(page);
});
test.afterAll(async () => {
  await closeStub?.();
  await I.cleanup(env);
});

test("UX-EE-36: abre sem login, sem menu, com as regras e os botões", async ({ page }) => {
  await page.goto(I.eventPath(I.EVENT));
  await expect(I.heading(page, I.EVENT.name)).toBeVisible();
  await expect(page.getByText("Homens e mulheres · todas as idades")).toBeVisible();
  await expect(page.getByTestId("registration-price")).toHaveText("Gratuito");
  await expect(page.getByText(/^50 vagas · inscrições até/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ler mais" })).toBeVisible();
  await expect(page.locator("[data-sidebar]")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  const { violations } = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
  expect(violations).toEqual([]);

  await page.goto(I.classPath(I.APPROVAL_CLASS));
  await expect(I.heading(page, I.SCHOOL_NAME)).toBeVisible();
  await expect(page.getByText("Quarta, 20:00 · Sala 3")).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("cancelado, encerrada e não encontrada", async ({ page }) => {
  await page.goto(I.eventPath(I.CANCELLED_EVENT));
  await expect(page.getByText("Este evento foi cancelado.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Inscrever-me" })).toHaveCount(0);

  await page.goto(I.classPath(I.CLOSED_CLASS));
  await expect(page.getByText("As inscrições estão encerradas.")).toBeVisible();
  await expect(page.getByText("Sala 3")).toHaveCount(0);

  await page.goto("/register/event/00000000-0000-4000-8000-000000000000");
  await expect(I.heading(page, "Página não encontrada.")).toBeVisible();
});

test("entrar com a conta leva o endereço de volta, e dá para continuar sem ela", async ({ page }) => {
  await page.goto(I.eventPath(I.EVENT));
  await page.getByRole("link", { name: "Entrar com a minha conta" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByRole("link", { name: "Continuar sem conta" }).click();
  await expect(I.heading(page, I.EVENT.name)).toBeVisible();
});

test("UX-EE-39, 40 e 46: primeira vez, com o aceite, o comprovante e a situação ao recarregar", async ({ page }) => {
  const actions = I.recordActions(page);
  await page.goto(I.eventPath(I.EVENT));
  await page.getByRole("link", { name: "Inscrever-me" }).click();
  await expect(I.heading(page, "Quem é você?")).toBeFocused();
  await I.identify(page, NADIA);
  await I.fillFirstTime(page, NADIA);
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: "Confirmar inscrição" }).click();
  await expect(page.getByText("Para se inscrever, aceite o uso dos dados.")).toBeVisible();
  expect(actions).not.toContain("submit");

  await I.acceptAndConfirm(page);
  await expect(I.heading(page, "Inscrição confirmada")).toBeVisible();
  const receipt = page.getByTestId("receipt");
  await expect(receipt.getByText(/^ZZPUB-\d{4}-\d{6}$/)).toBeVisible();
  await expect(receipt.getByText(NADIA.name)).toBeVisible();
  await expect(page.getByRole("button", { name: /cancelar/i })).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/^comprovante-ZZPUB-\d{4}-\d{6}\.pdf$/);

  const stored = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, location.href]));
  for (const secret of [NADIA.cpf, NADIA.birthDate, NADIA.mobile, "Nadia"]) expect(stored).not.toContain(secret);

  await page.reload();
  await expect(I.heading(page, "Sua inscrição")).toBeVisible();
  await expect(page.getByText("Nadia", { exact: true })).toBeVisible();
  await expect(page.getByText(NADIA.name)).toHaveCount(0);
  expect(actions.filter((action) => action === "identify")).toHaveLength(1);

  expect(
    sql(
      env,
      `SELECT m.in_consolidation, r.status, r.channel, r.consent_version FROM public.registrations r JOIN public.members m ON m.id = r.member_id
        WHERE r.event_id = ${lit(I.EVENT.id)} AND m.name = ${lit(NADIA.name)}`,
    ),
  ).toBe("t|confirmed|public|inscricao-2027-01");
});

test("UX-EE-41: consultar mostra a situação; sem inscrição, diz que não há", async ({ page }) => {
  await page.goto(I.eventPath(I.EVENT));
  await page.getByRole("link", { name: "Consultar inscrição" }).click();
  await I.identify(page, NADIA);
  await expect(I.heading(page, "Sua inscrição")).toBeVisible();
  await expect(page.getByTestId("registration-situation").getByText("Confirmada", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Consultar outra pessoa" }).click();
  await I.identify(page, { cpf: I.cpf(60), birthDate: "1990-01-01" });
  await expect(page.getByText("Não há inscrição para esta pessoa.")).toBeVisible();
});

test("UX-EE-37: cadastro encontrado mostra só o primeiro nome e usa o que já existe", async ({ page }) => {
  await page.goto(`${I.eventPath(I.EVENT)}?step=identify`);
  await I.identify(page, I.RUTE);
  await expect(I.heading(page, "Olá, Rute!")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Inscrita|Prado|5192053/);
  await page.getByRole("button", { name: "Continuar" }).click();
  await I.acceptAndConfirm(page);
  await expect(I.heading(page, "Inscrição confirmada")).toBeVisible();
  expect(sql(env, `SELECT count(*) FROM public.members WHERE public.normalize_digits(cpf) = ${lit(I.RUTE.cpf)}`)).toBe("1");
});

test("UX-EE-18: celular de outro cadastro volta ao campo, sem dizer de quem é", async ({ page }) => {
  await page.goto(`${I.eventPath(I.EVENT)}?step=identify`);
  await I.identify(page, { cpf: I.cpf(51), birthDate: "1999-02-03" });
  await I.fillFirstTime(page, { name: "Olga Inscrita Ramos", mobile: I.RUTE.mobile });
  await I.acceptAndConfirm(page);
  await expect(I.heading(page, "Seus dados")).toBeVisible();
  await expect(page.getByLabel("Celular *")).toBeFocused();
  await expect(page.getByLabel("Celular *")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("main")).toContainText("já está em uso em outro cadastro");
  await expect(page.locator("main")).not.toContainText("Rute");
  await expect(page.getByLabel("Nome completo *")).toHaveValue("Olga Inscrita Ramos");
});

test("INS-25: data diferente, cadastro sem data e excluído dão a mesma tela", async ({ page }) => {
  const people = [
    { cpf: I.RUTE.cpf, birthDate: "1995-06-21" },
    { cpf: I.EDU.cpf, birthDate: "1990-01-01" },
    { cpf: I.ZECA.cpf, birthDate: I.ZECA.birthDate },
  ];
  const screens: string[] = [];
  for (const [index, person] of people.entries()) {
    await page.goto(I.eventPath(I.EVENT));
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`${I.eventPath(I.EVENT)}?step=identify`);
    await I.identify(page, person);
    await I.fillFirstTime(page, { name: "Pessoa Inscrita Teste", mobile: `5192053007${index}` });
    await I.acceptAndConfirm(page);
    await expect(I.heading(page, "Não foi possível continuar")).toBeVisible();
    screens.push(await page.locator("main").innerText());
  }
  expect(new Set(screens).size).toBe(1);
});

test("muitas consultas do mesmo CPF: bloqueia e diz quanto esperar", async ({ page }) => {
  await page.goto(`${I.eventPath(I.EVENT)}?step=check`);
  const person = { cpf: I.cpf(61), birthDate: "1990-01-01" };
  for (let i = 0; i < 4; i++) {
    await I.identify(page, person);
    await page.getByRole("button", { name: "Consultar outra pessoa" }).click();
  }
  await I.identify(page, person);
  await expect(page.getByText(/^Muitas tentativas\. Aguarde \d+ minutos? e tente de novo\.$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
});

test("a verificação recusada no servidor mostra a falha e não identifica", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await I.mockTurnstile(page, { accepted: false });
  await page.goto(`${I.eventPath(I.EVENT)}?step=identify`);
  await I.identify(page, { cpf: I.cpf(62), birthDate: "1990-01-01" });
  await expect(page.getByText("Não foi possível confirmar que você não é um robô. Tente de novo.")).toBeVisible();
  await expect(I.heading(page, "Quem é você?")).toBeVisible();
  await page.close();
});
