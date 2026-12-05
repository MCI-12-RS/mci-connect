import { readFileSync } from "node:fs";
import { test, expect, devices, type Page, type Download } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import * as F from "./celulas-filtros-support";

// A exportação dos relatórios para Excel (E2.13, T1 a T10; UX-01, 02, 04, 05, 08 a 14, 16, 17 e 19),
// paga no E2.16 (dívida de testes). Massa do E2.10/E2.12 (celulas-filtros-support): Rita
// (Administrador), Pedro, André e Diego (Líder), Ester (Membro) e Lia (Secretaria: só "Visualizar
// Relatórios de Toda a Igreja"). O relógio do servidor não é controlável: as semanas e os totais vêm do
// banco e da própria lista (DT-10 do E2.09).

let env: E2EEnv;
const PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1280, height: 800 };
const SECRETARY = `(SELECT id FROM public.roles WHERE name = 'Secretaria E2E210 ${F.PREFIX}')`;
const LEADER_ROLE = "(SELECT id FROM public.roles WHERE NOT is_system AND name = 'Líder')";
const ACTION = "Exportar para Excel";
const REFUSAL_PERIOD = "Para exportar, informe o período (De e Até) ou use um atalho de semana.";
const FAILED = "Não foi possível exportar a planilha. Verifique a conexão e tente de novo.";

function exportEventsSql() {
  return `DELETE FROM public.events WHERE action = 'export'
            AND actor_user_id IN (SELECT auth_user_id FROM public.members WHERE id::text LIKE '${F.PREFIX}%');`;
}

test.beforeAll(async () => {
  env = e2eEnv();
  await F.removeAccounts(env);
  F.cleanup(env);
  await F.seed(env);
});

test.afterAll(async () => {
  if (!env) return;
  sql(env, exportEventsSql());
  await F.removeAccounts(env);
  F.cleanup(env);
});

test.beforeEach(() => F.resetThrottle(env));

/** As datas das semanas, pelo banco (Brasília). */
function weeks() {
  const [thisStart, thisEnd, lastStart, lastEnd] = sql(
    env,
    `SELECT w, w + 6, w - 7, w - 1 FROM (SELECT public.week_start(public.sp_today()) AS w) s`,
  ).split("|");
  return { thisStart: thisStart!, thisEnd: thisEnd!, lastStart: lastStart!, lastEnd: lastEnd! };
}
const br = (iso: string) => iso.split("-").reverse().join("/");
const total = (page: Page) => page.getByRole("status").filter({ hasText: /^\d[\d.]* relatórios?$/ });
const exportButton = (page: Page) => page.getByRole("button", { name: ACTION, exact: true });
const exportCount = () => Number(sql(env, `SELECT count(*) FROM public.events WHERE action = 'export'
  AND actor_user_id IN (SELECT auth_user_id FROM public.members WHERE id::text LIKE '${F.PREFIX}%')`));

async function openReports(page: Page, query = "") {
  await page.goto(`/cell-reports${query}`);
  await expect(total(page)).toBeVisible();
}

/** As linhas da aba "Relatórios" (a primeira) e as situações, lidas do arquivo baixado. */
async function readSheet(download: Download) {
  const path = await download.path();
  const files = unzipSync(new Uint8Array(readFileSync(path!)));
  const xml = strFromU8(files["xl/worksheets/sheet1.xml"]!);
  const rows = (xml.match(/<row /g) ?? []).length - 1;
  const count = (text: string) => xml.split(`>${text}<`).length - 1;
  return { rows, held: count("Célula realizada"), notHeld: count("Não houve célula"), bytes: readFileSync(path!) };
}

async function exportFile(page: Page): Promise<Download> {
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await expect(dialog).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Exportar planilha" }).click(),
  ]);
  await expect(dialog).toBeHidden();
  return download;
}

test.describe("UX-01: quem vê a ação", () => {
  for (const viewport of [PHONE, DESKTOP]) {
    test(`em ${viewport.width} px: Rita, Pedro, André e Diego veem; Lia e Ester não`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const person of [F.RITA, F.PEDRO, F.ANDRE, F.DIEGO]) {
        await F.signIn(page, person);
        await openReports(page);
        await expect(exportButton(page)).toBeVisible();
        await page.context().clearCookies();
        await page.evaluate(() => localStorage.clear());
      }
      // Lia vê Relatórios sem a exportação: nem o botão nem a região do resultado no DOM.
      await F.signIn(page, F.LIA);
      await openReports(page);
      await expect(exportButton(page)).toHaveCount(0);
      await expect(page.getByText("Gera a planilha dos relatórios com os filtros aplicados.")).toHaveCount(0);
    });
  }

  test("Lia com a exportação vê o botão; só com a exportação, sem a lista, não vê a tela", async ({ page }) => {
    try {
      sql(env, `INSERT INTO public.role_permissions (role_id, permission) VALUES (${SECRETARY}, 'export_cell_reports');`);
      await F.signIn(page, F.LIA);
      await openReports(page);
      await expect(exportButton(page)).toBeVisible();
      sql(env, `DELETE FROM public.role_permissions WHERE role_id = ${SECRETARY} AND permission = 'view_all_reports';`);
      await page.goto("/cell-reports");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(exportButton(page)).toHaveCount(0);
    } finally {
      sql(env, `DELETE FROM public.role_permissions WHERE role_id = ${SECRETARY};
                INSERT INTO public.role_permissions (role_id, permission) VALUES (${SECRETARY}, 'view_all_reports');`);
    }
  });
});

test("UX-02, UX-19: no celular, o botão numa linha própria depois do total; no computador, na linha do total; em 320 px nada rola na horizontal", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await F.signIn(page, F.RITA);
  await openReports(page);
  const t = (await total(page).boundingBox())!;
  const b = (await exportButton(page).boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
  expect(Math.abs(b.x - t.x)).toBeLessThanOrEqual(1);
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.width).toBeLessThan(PHONE.width - 32);

  await page.setViewportSize(DESKTOP);
  const t2 = (await total(page).boundingBox())!;
  const b2 = (await exportButton(page).boundingBox())!;
  expect(b2.y).toBeLessThan(t2.y + t2.height);
  expect(b2.y + b2.height).toBeGreaterThan(t2.y);
  expect(b2.x).toBeGreaterThan(t2.x + t2.width);

  await page.setViewportSize({ width: 320, height: 640 });
  const w = weeks();
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}`);
  const noHorizontalScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await noHorizontalScroll()).toBe(true);
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await expect(dialog).toBeVisible();
  expect(await noHorizontalScroll()).toBe(true);
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Cancelar" }).click();
});

test("UX-04: sem período, a recusa embaixo do botão, sem diálogo e sem pedido; o atalho a tira", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await F.signIn(page, F.PEDRO);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("rpc/cell_reports_export")) calls.push(request.url());
  });
  await openReports(page);
  await exportButton(page).click();
  await expect(page.getByText(REFUSAL_PERIOD)).toBeVisible();
  await expect(exportButton(page)).toBeFocused();
  await expect(exportButton(page)).toHaveAccessibleDescription(new RegExp(REFUSAL_PERIOD.replace(/[.()]/g, "\\$&")));
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.getByRole("radio", { name: /^Semana passada, de / }).click();
  await expect(page.getByText(REFUSAL_PERIOD)).toHaveCount(0);
  expect(calls).toHaveLength(0);
});

test("UX-05, UX-17: o aviso de Pedro com Semana passada, Líder: André e a busca fé; Cancelar e Esc sem pedido", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const w = weeks();
  await F.signIn(page, F.PEDRO);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("rpc/cell_reports_export")) calls.push(request.url());
  });
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}&leaders=${F.memberId(F.ANDRE)}&q=f%C3%A9`);
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await expect(dialog.getByText(`A planilha terá 1 semana, de ${br(w.lastStart)} a ${br(w.lastEnd)}, com os filtros aplicados.`)).toBeVisible();
  await expect(dialog.getByText("As semanas entram inteiras, de domingo a sábado.")).toHaveCount(0);
  await expect(dialog.getByRole("listitem")).toHaveText(["Líder: André Souza", "Busca: “fé”"]);
  await expect(dialog.getByText("Os dados vão sair do sistema. Guarde a planilha com cuidado.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
  for (const word of ["Download", "CSV", "Baixar relatórios", "Close", "Sucesso!"]) await expect(dialog).not.toContainText(word);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(exportButton(page)).toBeFocused();
  await exportButton(page).click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  expect(calls).toHaveLength(0);
});

test("UX-08, UX-09, RN-12: Rita exporta a Semana passada; o arquivo tem os relatórios da lista; Baixar de novo sem pedido nem evento", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const w = weeks();
  await F.signIn(page, F.RITA);
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}`);
  const listed = Number((await total(page).innerText()).match(/^\d+/)![0]);
  const url = page.url();
  const historyLength = await page.evaluate(() => history.length);
  const before = exportCount();
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("rpc/cell_reports_export")) calls.push(request.url());
  });

  const download = await exportFile(page);
  const fileName = `Relatorios_${w.lastStart}_a_${w.lastEnd}.xlsx`;
  expect(download.suggestedFilename()).toBe(fileName);
  const sheet = await readSheet(download);
  // RN-12: as linhas com dados de relatório são os relatórios da lista, com os mesmos filtros.
  expect(sheet.held + sheet.notHeld).toBe(listed);
  expect(sheet.rows).toBeGreaterThanOrEqual(listed);
  const result = page.getByRole("status").filter({ hasText: "Planilha exportada." });
  await expect(result).toContainText(`${fileName} · ${sheet.rows === 1 ? "1 linha" : `${sheet.rows} linhas`}`);
  await expect(result).toContainText("Se o arquivo não abriu, procure nos arquivos baixados pelo navegador.");
  await expect(exportButton(page)).toBeFocused();
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  expect(exportCount()).toBe(before + 1);
  expect(calls).toHaveLength(1);
  // O evento registra o mesmo número de linhas e as semanas.
  expect(sql(env, `SELECT metadata ->> 'rows' FROM public.events WHERE action = 'export' ORDER BY occurred_at DESC LIMIT 1`)).toBe(String(sheet.rows));

  // UX-09: "Baixar de novo" entrega o mesmo arquivo, sem pedido e sem evento.
  const again = result.getByRole("link", { name: `Baixar de novo a planilha ${fileName}` });
  const [second] = await Promise.all([page.waitForEvent("download"), again.click()]);
  expect(second.suggestedFilename()).toBe(fileName);
  expect(Buffer.compare((await readSheet(second)).bytes, sheet.bytes)).toBe(0);
  expect(calls).toHaveLength(1);
  expect(exportCount()).toBe(before + 1);
  // Mudar um filtro aplicado tira o resultado.
  await page.getByRole("radio", { name: /^Esta semana, de / }).click();
  await expect(page.getByText("Planilha exportada.")).toHaveCount(0);
});

test("UX-10: sem linhas, a mensagem na região, sem download e sem evento", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const w = weeks();
  await F.signIn(page, F.PEDRO);
  const before = exportCount();
  // G12: Tânia é pessoa indisponível para Pedro: a lista e a planilha não trazem nada.
  await openReports(page, `?from=${w.thisStart}&to=${w.thisEnd}&g12=${F.memberId(F.TANIA)}`);
  let downloads = 0;
  page.on("download", () => downloads++);
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await dialog.getByRole("button", { name: "Exportar planilha" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Nenhuma célula para exportar com estes filtros.")).toBeVisible();
  await expect(exportButton(page)).toBeFocused();
  expect(downloads).toBe(0);
  expect(exportCount()).toBe(before);
});

test("UX-11: sem conexão, o aviso fica com a falha e Tentar de novo; com a conexão de volta, exporta", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const w = weeks();
  await F.signIn(page, F.ANDRE);
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}`);
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await expect(dialog).toBeVisible();
  await page.context().setOffline(true);
  await dialog.getByRole("button", { name: "Exportar planilha" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(FAILED);
  const retry = dialog.getByRole("button", { name: "Tentar de novo" });
  await expect(retry).toBeFocused();
  await page.context().setOffline(false);
  const [download] = await Promise.all([page.waitForEvent("download"), retry.click()]);
  expect(download.suggestedFilename()).toBe(`Relatorios_${w.lastStart}_a_${w.lastEnd}.xlsx`);
  await expect(page.getByText("Planilha exportada.")).toBeVisible();
});

test("UX-12: Pedro confirma depois de a Líder perder a permissão: a recusa, só Fechar, e o botão some", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const w = weeks();
  await F.signIn(page, F.PEDRO);
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}`);
  await exportButton(page).click();
  const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
  await expect(dialog).toBeVisible();
  try {
    sql(env, `DELETE FROM public.role_permissions WHERE role_id = ${LEADER_ROLE} AND permission = 'export_cell_reports';`);
    await dialog.getByRole("button", { name: "Exportar planilha" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Você não tem permissão para esta ação.");
    await expect(dialog.getByRole("button")).toHaveText(["Fechar"]);
    await dialog.getByRole("button", { name: "Fechar" }).click();
    await expect(exportButton(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Relatórios" })).toBeFocused();
  } finally {
    sql(env, `INSERT INTO public.role_permissions (role_id, permission) VALUES (${LEADER_ROLE}, 'export_cell_reports') ON CONFLICT DO NOTHING;`);
  }
});

test.describe("UX-13: a data é a do servidor, com o navegador em Lisboa", () => {
  test.use({ timezoneId: "Europe/Lisbon" });
  test("Esta semana: as semanas do servidor no aviso e no nome do arquivo", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    const w = weeks();
    await F.signIn(page, F.RITA);
    await openReports(page);
    await page.getByRole("radio", { name: /^Esta semana, de / }).click();
    await expect(page).toHaveURL(new RegExp(`from=${w.thisStart}&to=${w.thisEnd}`));
    await exportButton(page).click();
    const dialog = page.getByRole("alertdialog", { name: "Exportar a planilha?" });
    await expect(dialog.getByText(`A planilha terá 1 semana, de ${br(w.thisStart)} a ${br(w.thisEnd)}, com os filtros aplicados.`)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Exportar planilha" }).click()]);
    expect(download.suggestedFilename()).toBe(`Relatorios_${w.thisStart}_a_${w.thisEnd}.xlsx`);
  });
});

test.describe("UX-14: download no celular (emulação de Android)", () => {
  const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 5"];
  test.use(pixel);
  test("Exportar planilha gera o download com o nome e a extensão certos", async ({ page }) => {
    const w = weeks();
    await F.signIn(page, F.RITA);
    await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}`);
    const download = await exportFile(page);
    expect(download.suggestedFilename()).toMatch(/^Relatorios_\d{4}-\d{2}-\d{2}_a_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const files = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
    expect(Object.keys(files)).toContain("xl/workbook.xml");
  });
});

test("UX-16: Rita vê na Auditoria a exportação de Pedro, com semanas, filtros e linhas, sem Ver histórico", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const w = weeks();
  sql(env, exportEventsSql());
  await F.signIn(page, F.PEDRO);
  await openReports(page, `?from=${w.lastStart}&to=${w.lastEnd}&leaders=${F.memberId(F.ANDRE)}`);
  await exportFile(page);
  const rows = Number(sql(env, `SELECT metadata ->> 'rows' FROM public.events WHERE action = 'export' ORDER BY occurred_at DESC LIMIT 1`));
  const rowsText = rows === 1 ? "1 linha" : `${rows} linhas`;
  expect(sql(env, `SELECT metadata -> 'filters' FROM public.events WHERE action = 'export' ORDER BY occurred_at DESC LIMIT 1`)).toBe('["Líder: André Souza"]');

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await F.signIn(page, F.RITA);
  await page.goto("/events?action=export");
  const description = `Exportou a planilha de relatórios de ${br(w.lastStart)} a ${br(w.lastEnd)} (${rowsText})`;
  const card = page.getByRole("button", { name: new RegExp(description.replace(/[()]/g, "\\$&")) }).first();
  await expect(page.getByText(description).first()).toBeVisible();
  await expect(page.getByText("Líder: André Souza").first()).toBeVisible();
  if (await card.count()) await card.click();
  else await page.getByText(description).first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(`${br(w.lastStart)} a ${br(w.lastEnd)} (1 semana)`)).toBeVisible();
  await expect(panel.getByText("Ver histórico")).toHaveCount(0);
  await expect(panel).not.toContainText("{");
});
