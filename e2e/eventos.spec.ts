import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoHorizontalScroll } from "./escolas-support";
import * as S from "./eventos-support";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import { pngFile } from "./image-fixture";

// Eventos de ponta a ponta na stack local (INS.03): a lista, a página e o que o gestor faz. Em série: um
// teste usa o que o anterior gravou. Rode com --workers=1, com a `entity-image` servida.

test.describe.configure({ mode: "serial" });

const NEW_EVENT = "E2E Retiro";
let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await S.cleanup(env);
});
test.beforeEach(() => void S.resetThrottle(env));
test.afterAll(() => S.cleanup(env));

const actionsOf = async (page: Page, title: string) => {
  await page.getByRole("button", { name: `Ações de ${title}` }).click();
  return page.getByRole("menu");
};
const act = async (page: Page, title: string, action: string) => (await actionsOf(page, title)).getByRole("menuitem", { name: action, exact: true }).click();
const eventCount = () => sql(env, `SELECT count(*) FROM public.church_events WHERE created_by::text LIKE '${S.PREFIX}%' AND deleted_at IS NULL`);

test("sem eventos, o estado vazio, e o formulário nasce sem nada preenchido (UX-EE-02)", async ({ page }) => {
  test.skip(sql(env, "SELECT count(*) FROM public.church_events WHERE deleted_at IS NULL") !== "0", "já há eventos na stack");
  await S.seed(env);
  sql(env, `UPDATE public.church_events SET deleted_at = now() WHERE created_by::text LIKE '${S.PREFIX}%'`);
  await S.signIn(page, S.GIL);
  await page.getByRole("button", { name: "Eventos", exact: true }).click();
  await expect(page.getByText("Nenhum evento no momento.")).toBeVisible();
  await page.getByRole("button", { name: "Criar evento" }).first().click();
  const form = page.getByRole("dialog", { name: "Criar evento" });
  await expect(form.getByLabel("Título *")).toHaveValue("");
  await expect(form.getByLabel("Data de início *")).toHaveValue("");
  await expect(form.getByRole("group", { name: /^Valor/ })).toHaveCount(0);
  await S.cleanup(env);
});

test("o gestor cria o evento com a imagem: fora do padrão, o motivo; certa, a prévia e a página (UX-EE-34)", async ({ page }) => {
  await S.seed(env);
  await S.signIn(page, S.GIL);
  await page.goto("/church-events");
  await page.getByRole("button", { name: "Criar evento" }).first().click();
  const form = page.getByRole("dialog", { name: "Criar evento" });
  await form.getByLabel("Título *").fill(NEW_EVENT);
  await form.getByLabel("Data de início *").fill(S.day(env, 20));
  await form.getByLabel("Horário de início *").fill("1900");
  await form.getByLabel("Descrição *").fill("Um fim de semana no campo.");
  const file = form.locator('input[type="file"]');
  await file.setInputFiles(await pngFile(page, 900, 900));
  await expect(form.getByText("A imagem precisa ter proporção 16:9. A sua tem 900×900.")).toBeVisible();
  await file.setInputFiles(await pngFile(page, 1280, 720));
  await expect(form.getByRole("img", { name: "Prévia da imagem" })).toBeVisible();

  // Cobrar depende dos pagamentos configurados; gratuito salva (UX-EE-13).
  await form.getByRole("radio", { name: "Pago" }).click();
  await form.getByRole("group", { name: "Valor 1" }).getByLabel(/^Valor/).fill("5000");
  await form.getByRole("button", { name: "Criar evento" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "pagamentos" }).first()).toBeVisible();
  await form.getByRole("radio", { name: "Gratuito" }).click();
  await form.getByRole("button", { name: "Criar evento" }).click();

  await expect(page.getByRole("heading", { level: 1, name: NEW_EVENT })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/church-events/${S.eventId(env, NEW_EVENT)}$`));
  const image = page.getByRole("img", { name: NEW_EVENT });
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);

  await page.goto(`/church-events/${S.eventId(env, S.OPEN_EVENT)}`);
  await expect(page.getByTestId("neutral-image")).toBeVisible();
});

test("os botões de cada pessoa: criar, duplicar e excluir só com as duas permissões (UX-EE-03)", async ({ page, browser }) => {
  await S.signIn(page, S.MARA);
  await page.goto("/church-events");
  await expect(page.getByRole("link", { name: S.OPEN_EVENT })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar evento" })).toHaveCount(0);
  await page.getByRole("link", { name: S.OPEN_EVENT }).click();
  expect(await (await actionsOf(page, S.OPEN_EVENT)).getByRole("menuitem").allTextContents()).toEqual(["Copiar link de inscrição", "Editar", "Cancelar evento"]);

  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    await S.signIn(member, S.CAIO);
    await member.goto(`/church-events/${S.eventId(env, S.OPEN_EVENT)}`);
    await expect(member.getByRole("heading", { level: 1, name: S.OPEN_EVENT })).toBeVisible();
    await expect(member.getByRole("button", { name: /^Ações de/ })).toHaveCount(0);
    const more = member.getByRole("button", { name: "Ler mais" });
    await more.click();
    await expect(member.getByRole("button", { name: "Ler menos" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("editar um evento que já começou muda só o texto, e a configuração das inscrições fica (EVT-05)", async ({ page }) => {
  const id = S.eventId(env, S.STARTED_EVENT);
  await S.signIn(page, S.GIL);
  await page.goto(`/church-events/${id}`);
  await act(page, S.STARTED_EVENT, "Editar");
  const form = page.getByRole("dialog", { name: "Editar evento" });
  await expect(form.getByText("O evento já começou.")).toBeVisible();
  await expect(form.getByLabel("Data de início *")).toHaveCount(0);
  await form.getByLabel("Descrição *").fill("Uma noite de oração.");
  await form.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText("Uma noite de oração.")).toBeVisible();
  expect(sql(env, `SELECT count(*) FROM public.registration_settings WHERE event_id = ${lit(id)}`)).toBe("1");
});

test("duplicar não grava ao fechar, e salva a cópia quando se pede (UX-EE-15)", async ({ page }) => {
  await S.signIn(page, S.GIL);
  await page.goto(`/church-events/${S.eventId(env, NEW_EVENT)}`);
  const before = eventCount();
  await act(page, NEW_EVENT, "Duplicar");
  const form = page.getByRole("dialog", { name: "Duplicar evento" });
  await expect(form.getByText(`Cópia de ${NEW_EVENT}. Nada é gravado até você salvar.`)).toBeVisible();
  await expect(form.getByLabel("Data de início *")).toHaveValue(S.day(env, 20));
  await form.getByRole("button", { name: "Fechar" }).click();
  await expect(form).toHaveCount(0);
  expect(eventCount()).toBe(before);

  await act(page, NEW_EVENT, "Duplicar");
  await form.getByLabel("Título *").fill(`${NEW_EVENT} 2`);
  await form.getByRole("button", { name: "Criar evento" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${NEW_EVENT} 2` })).toBeVisible();
  // A cópia usa a mesma imagem.
  expect(sql(env, "SELECT count(DISTINCT image_path) FROM public.church_events WHERE title LIKE 'E2E Retiro%'")).toBe("1");

  await page.goto(`/church-events/${S.eventId(env, S.STARTED_EVENT)}`);
  await act(page, S.STARTED_EVENT, "Duplicar");
  await expect(form.getByLabel("Título *")).toHaveValue(S.STARTED_EVENT);
});

test("a página do evento: o cartão de inscrição para todos, e as abas do gestor (T12)", async ({ page, browser }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.CAIO);
  await page.goto("/church-events");
  await page.getByRole("link", { name: S.OPEN_EVENT }).click();
  const card = page.getByRole("region", { name: "Inscrição" });
  await expect(card.getByText("Sua inscrição")).toBeVisible();
  await expect(card.getByTestId("registration-price")).toHaveText("Gratuito");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await card.getByRole("link", { name: "Ver comprovante" }).click();
  await expect(page.getByTestId("receipt")).toBeVisible();

  const manager = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await S.signIn(manager, S.MARA);
  await manager.goto(`/church-events/${S.eventId(env, S.OPEN_EVENT)}`);
  await expect(manager.getByRole("region", { name: "Inscrição" }).getByRole("link", { name: "Inscrever outra pessoa" })).toBeVisible();
  await manager.getByRole("tab", { name: "Inscritos" }).click();
  await expect(manager.getByText("Ocupadas 1 (sem limite)")).toBeVisible();
  const row = manager.getByRole("row").filter({ hasText: S.CAIO.name });
  await expect(row).toContainText("Confirmada");
  await expect(row).toContainText("Gratuito");
  await expect(manager.getByRole("columnheader", { name: "CPF" })).toHaveCount(0);
  await manager.reload();
  await expect(manager.getByRole("tab", { name: "Inscritos" })).toHaveAttribute("aria-selected", "true");
  await manager.close();
});

test("excluir com inscrição é bloqueado e leva a cancelar; o cancelamento conta as inscrições (UX-EE-26, UX-EE-33)", async ({ page, browser }) => {
  await S.signIn(page, S.GIL);
  await page.goto("/church-events");
  await page.getByRole("link", { name: S.OPEN_EVENT }).click();
  await act(page, S.OPEN_EVENT, "Excluir");
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir evento" }).click();
  const blocked = page.getByRole("alertdialog", { name: `Não é possível excluir ${S.OPEN_EVENT}` });
  await expect(blocked).toBeVisible();
  await blocked.getByRole("button", { name: "Cancelar evento" }).click();
  const cancel = page.getByRole("alertdialog", { name: `Cancelar ${S.OPEN_EVENT}?` });
  await expect(cancel.getByText("1 inscrição será cancelada.")).toBeVisible();
  await cancel.getByRole("button", { name: "Cancelar evento" }).click();
  await expect(page.getByText("Este evento foi cancelado.")).toBeVisible();

  // Quem estava inscrito ainda vê a situação e o comprovante; ninguém mais se inscreve (T2P).
  const member = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await S.signIn(member, S.CAIO);
  await member.goto(`/church-events/${S.eventId(env, S.OPEN_EVENT)}`);
  const card = member.getByRole("region", { name: "Inscrição" });
  await expect(card.getByText("Cancelada", { exact: true })).toBeVisible();
  await expect(member.getByText("Este evento foi cancelado.")).toHaveCount(1);
  await expect(card.getByRole("link")).toHaveText(["Ver comprovante", "Consultar inscrição"]);
  await expectNoHorizontalScroll(member);
  await card.getByRole("link", { name: "Ver comprovante" }).click();
  await expect(member.getByTestId("receipt")).toBeVisible();
  await member.close();

  // Cancelado continua na lista, com o selo; excluído, não.
  await page.getByRole("button", { name: "Eventos", exact: true }).first().click();
  await expect(page.getByRole("listitem").filter({ hasText: S.OPEN_EVENT })).toContainText("Cancelado");
  await page.getByRole("link", { name: S.OPEN_EVENT }).click();
  await act(page, S.OPEN_EVENT, "Excluir");
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir evento" }).click();
  await expect(page).toHaveURL(/\/church-events$/);
  await expect(page.getByRole("link", { name: S.OPEN_EVENT })).toHaveCount(0);
});

for (const width of [360, 768, 1280]) {
  test(`${width} px: sem rolagem horizontal, nem violação séria de acessibilidade`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await S.signIn(page, S.GIL);
    const check = async (where: string) => {
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalScroll(page);
      const { violations } = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
      expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${where}: ${v.id}`)).toEqual([]);
    };
    await page.goto("/church-events");
    await expect(page.getByRole("link", { name: NEW_EVENT, exact: true })).toBeVisible();
    await check("lista");
    await page.goto(`/church-events/${S.eventId(env, NEW_EVENT)}`);
    await expect(page.getByRole("heading", { level: 1, name: NEW_EVENT })).toBeVisible();
    await check("página");
    await act(page, NEW_EVENT, "Editar");
    const form = page.getByRole("dialog", { name: "Editar evento" });
    await form.getByRole("radio", { name: "Pago" }).click();
    await form.getByRole("group", { name: "Valor 1" }).getByLabel(/^Valor/).fill("5000");
    await form.getByRole("checkbox", { name: /Cartão/ }).click();
    await check("formulário");
  });
}
