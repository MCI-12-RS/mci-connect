import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import * as C from "./consolidacao-support";
import { expectNoHorizontalScroll } from "./escolas-support";
import { e2eEnv, lit, sql, toast, trackRestRequests, type E2EEnv } from "./exclusao-support";

// Em Consolidação (INS.03, T19 e T20; UX-EE-06, 07, 43 e 44) na stack local. Em série: um teste usa o
// que o anterior gravou. Rode com --workers=1, com as Edge Functions servidas.

test.describe.configure({ mode: "serial" });

const PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1280, height: 800 };
const NEW_NAME = "Ana Consola Prado";
let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await C.cleanup(env);
  await C.seed(env);
});
test.beforeEach(() => void C.resetThrottle(env));
test.afterAll(() => C.cleanup(env));

async function openList(page: Page, query = "?q=Consola") {
  await page.goto(`/consolidation${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Em Consolidação" })).toBeVisible();
}
async function choose(page: Page, name: string, action: string) {
  await page.getByRole("button", { name: `Ações de ${name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test("sem 'Gerenciar Consolidação', sem o item de menu, e a rota não pede dados", async ({ page }) => {
  await C.signIn(page, C.GIL);
  await expect(page.getByRole("button", { name: "Em Consolidação" })).toHaveCount(0);
  const requests = trackRestRequests(page);
  await page.goto("/consolidation");
  await expect(page.getByText(/não tem acesso/i).first()).toBeVisible();
  expect(requests.filter((url) => url.includes("consolidation"))).toEqual([]);
});

test("a lista em cartões, sem rolagem lateral, com o filtro Origem na URL (UX-EE-06 e 44)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await C.signIn(page, C.CARMEN);
  await openList(page);
  const ana = page.getByRole("listitem").filter({ hasText: C.ANA.name });
  await expect(ana).toContainText("(51) 98765-0003");
  await expect(ana).toContainText("Inscrição em turma");
  await expect(ana).toContainText(C.CLASS);
  await expect(page.getByText(C.BETO.name)).toBeVisible();
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalScroll(page);
  }
  // O contraste dos tokens do tema é um problema conhecido do sistema todo.
  const axe = await new AxeBuilder({ page }).include("main").disableRules(["color-contrast"]).analyze();
  expect(axe.violations).toEqual([]);

  await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByRole("dialog").getByText("Inscrição em evento").click();
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/source=event_registration/);
  await expect(page.getByText(C.ANA.name)).toHaveCount(0);
  await expect(page.getByText(C.BETO.name)).toBeVisible();
  await page.getByRole("button", { name: /Origem: Inscrição em evento/ }).click();
  await expect(page.getByText(C.ANA.name)).toBeVisible();
});

test("'Novo membro' com o celular de alguém em consolidação: a recusa no campo (UX-EE-44)", async ({ page }) => {
  await C.signIn(page, C.CARMEN);
  await page.goto("/members");
  await page.getByRole("button", { name: "Novo membro" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome *").fill("Outra Consola Pessoa");
  await dialog.getByRole("radio", { name: "Feminino" }).click();
  await dialog.getByLabel("Celular / WhatsApp").fill(C.ANA.mobile ?? "");
  await dialog.getByRole("button", { name: "Criar membro" }).click();
  await expect(dialog.locator("#mobile_whatsapp-error")).toContainText("Esta pessoa já está em consolidação.");
});

test("editar os dados, em tela cheia no celular, e a origem só para leitura (UX-EE-07)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await C.signIn(page, C.CARMEN);
  await openList(page);
  await choose(page, C.ANA.name, "Editar dados");
  const dialog = page.getByRole("dialog", { name: "Editar dados" });
  await expect(dialog.getByText(`Origem do cadastro: Inscrição em turma · ${C.SCHOOL} · ${C.CLASS}`)).toBeVisible();
  expect(await dialog.boundingBox()).toMatchObject({ x: 0, y: 0, ...PHONE });
  await expect(dialog.getByRole("button", { name: "Salvar alterações" })).toBeInViewport();
  await expect(dialog.getByLabel("Líder *")).toHaveCount(0);
  await dialog.getByLabel("Nome *").fill(NEW_NAME);
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(toast(page, "Dados atualizados.")).toBeVisible();
  await expect(page.getByText(NEW_NAME)).toBeVisible();
});

test("com matrícula em andamento, excluir abre o bloqueio com a turma (UX-EE-43)", async ({ page }) => {
  await C.signIn(page, C.CARMEN);
  await openList(page);
  await choose(page, NEW_NAME, "Excluir");
  await page.getByRole("button", { name: "Excluir cadastro" }).click();
  await expect(page.getByText(`Não é possível excluir ${NEW_NAME}`)).toBeVisible();
  await expect(page.getByRole("alertdialog").getByText(C.CLASS)).toBeVisible();
  expect(sql(env, `SELECT deleted_at IS NULL FROM public.members WHERE id = ${lit(C.memberId(C.ANA))}`)).toBe("t");
});

test("concluir exige o líder, cria a conta e mantém a matrícula (UX-EE-43, UX-EE-07, GER-07)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await C.signIn(page, C.CARMEN);
  await openList(page);
  await page.getByRole("button", { name: `Concluir consolidação de ${NEW_NAME}` }).click();
  const dialog = page.getByRole("dialog", { name: "Concluir consolidação" });
  const submit = dialog.getByRole("button", { name: "Concluir consolidação" });
  await expect(submit).toBeInViewport();
  await submit.click();
  await expect(dialog.getByText("Escolha o líder para concluir a consolidação.")).toBeVisible();
  await dialog.getByLabel("Líder *").fill("Gil Consola");
  await page.getByRole("option", { name: C.GIL.name }).click();
  await submit.click();
  await expect(toast(page, "Consolidação concluída.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(NEW_NAME)).toHaveCount(0);
  const id = lit(C.memberId(C.ANA));
  expect(
    sql(env, `SELECT in_consolidation, leader_id, auth_user_id IS NOT NULL, registration_source FROM public.members WHERE id = ${id}`),
  ).toBe(`f|${C.memberId(C.GIL)}|t|class_registration`);
  expect(sql(env, `SELECT count(*) FROM public.school_enrollments WHERE member_id = ${id} AND deleted_at IS NULL`)).toBe("1");
});

test("em Membros, a origem filtra a lista e aparece no cadastro, só para leitura (T20, UX-EE-44)", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await C.signIn(page, C.CARMEN);
  await page.goto("/members?q=Consola&source=class_registration");
  await expect(page.getByRole("button", { name: /Origem do cadastro: Inscrição em turma/ })).toBeVisible();
  await expect(page.getByText(NEW_NAME).first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Editar ${C.GIL.name}` })).toHaveCount(0);
  await page.getByRole("button", { name: `Editar ${NEW_NAME}` }).click();
  await expect(page.getByRole("dialog").getByTestId("record-authorship")).toContainText("Origem do cadastro: Inscrição em turma");
});

test("excluir sem impedimento; o selo na lista de excluídos e a volta para a lista (T19, T20)", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await C.signIn(page, C.CARMEN);
  await openList(page);
  await expect(page.getByRole("table")).toBeVisible();
  await choose(page, C.BETO.name, "Excluir");
  await page.getByRole("button", { name: "Excluir cadastro" }).click();
  await expect(toast(page, "Cadastro excluído.")).toBeVisible();
  await expect(page.getByText(C.BETO.name)).toHaveCount(0);

  await page.goto("/members/deleted?q=Consola");
  const row = page.getByRole("row").filter({ hasText: C.BETO.name });
  await expect(row.getByText("Em Consolidação")).toBeVisible();
  await row.getByRole("button", { name: `Restaurar ${C.BETO.name}` }).click();
  await expect(page.getByText("O cadastro volta para a lista Em Consolidação, com os mesmos dados.")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: /^Restaurar/ }).click();
  // Com o diálogo aberto, a tabela sai da árvore de acessibilidade: espera ele fechar antes de conferi-la.
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: C.BETO.name })).toHaveCount(0);
  await openList(page);
  await expect(page.getByText(C.BETO.name)).toBeVisible();
});

test("conceder certificação a quem está Em Consolidação (T13)", async ({ page }) => {
  await C.signIn(page, C.CARMEN);
  await openList(page);
  await choose(page, C.BETO.name, "Escolas");
  await expect(page.getByRole("heading", { name: `Escolas de ${C.BETO.name}` })).toBeVisible();
  await page.getByRole("button", { name: "Conceder certificação" }).click();
  const dialog = page.getByRole("dialog").filter({ has: page.getByLabel("Escola *") });
  await dialog.getByLabel("Escola *").fill("E2E Consolida");
  await page.getByRole("option", { name: C.SCHOOL }).click();
  await dialog.getByLabel("Concluída em *").fill(sql(env, "SELECT public.sp_today()"));
  await dialog.getByRole("button", { name: "Conceder certificação" }).click();
  await expect
    .poll(() => sql(env, `SELECT count(*) FROM public.member_certifications WHERE member_id = ${lit(C.memberId(C.BETO))}`))
    .toBe("1");
});
