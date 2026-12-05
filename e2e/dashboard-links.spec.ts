import { test, expect, type Page } from "@playwright/test";
import { e2eEnv, type E2EEnv } from "./exclusao-support";
import * as F from "./celulas-filtros-support";

// Os links do Dashboard (E2.14, PR 3; RN-13, RN-17, RN-18; UX-04 a UX-06, UX-10, UX-14), pagos no
// E2.16: para cada persona, cada número com link abre uma lista cujo total (ou a soma dos visitantes
// das linhas) é o número; o mesmo para as partes do gráfico e as linhas do ranking. Massa do E2.10/
// E2.12 (celulas-filtros-support): Rita (Administrador), Pedro, André e Diego (Líder) e Ester (Membro,
// sem liderança). O relógio do servidor não é controlável: os números vêm da resposta da
// `dashboard_summary` que está na tela (DT-10 do E2.09).

let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await F.removeAccounts(env);
  F.cleanup(env);
  await F.seed(env);
});

test.afterAll(async () => {
  if (!env) return;
  await F.removeAccounts(env);
  F.cleanup(env);
});

test.beforeEach(() => F.resetThrottle(env));

const CARDS: Record<string, string> = {
  "Relatórios enviados": "reports_sent",
  "Células com relatório pendente": "cells_pending",
  "Células não realizadas": "cells_not_held",
  "Novos membros": "members_new",
  "Novas células": "cells_new",
  "Total de membros": "members_total",
  "Membros ativos": "members_active",
  "Membros inativos": "members_inactive",
  Batizados: "members_baptized",
  "Não batizados": "members_not_baptized",
  "Sem liderança": "members_without_leader",
  "Sem vínculo celular": "members_without_cell_link",
  "Células evangelísticas": "cells_evangelistic",
  "Células de discipulado": "cells_discipleship",
  Macrocélulas: "cells_macrocell",
};
const VISITORS = "Visitantes em células";
const LISTS = /^\/(members|cells|cell-reports)(\?|$)/;
const TOTAL = /^(\d[\d.]*) (membros?|células?|relatórios?)$/;

type Summary = Record<string, number | string>;
interface RankingRow {
  name: string;
  total_cells: number;
}

/** Entra e abre o Dashboard, devolvendo a resposta do resumo e do ranking que estão na tela. */
async function openDashboard(page: Page, person: F.Person): Promise<{ summary: Summary; ranking: RankingRow[] }> {
  const summary = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/rpc/dashboard_summary") && r.ok());
  const ranking = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/rpc/dashboard_g12_ranking") && r.ok());
  await F.signIn(page, person);
  const [s, g] = await Promise.all([summary, ranking]);
  // O hook pede uma linha só (`.single()`): o corpo é o objeto, não a lista.
  const body = (await s.json()) as Summary | Summary[];
  return { summary: Array.isArray(body) ? body[0]! : body, ranking: (await g.json()) as RankingRow[] };
}

const asNumber = (text: string) => Number(text.replace(/\./g, ""));

/** O total da lista aberta, pela região do total. */
async function listTotal(page: Page): Promise<number> {
  const status = page.getByRole("status").filter({ hasText: TOTAL });
  await expect(status).toBeVisible();
  return asNumber((await status.innerText()).match(TOTAL)![1]!);
}

/** Os links do Dashboard para as listas, com o nome acessível. */
async function dashboardLinks(page: Page): Promise<Array<{ name: string; href: string }>> {
  await expect(page.getByRole("heading", { name: "Esta semana" })).toBeVisible();
  const links = page.getByRole("main").getByRole("link");
  const out: Array<{ name: string; href: string }> = [];
  for (const link of await links.all()) {
    const href = (await link.getAttribute("href")) ?? "";
    if (LISTS.test(href)) out.push({ name: (await link.innerText()).replace(/\s+/g, " ").trim(), href });
  }
  return out;
}

/** A soma dos visitantes das linhas de célula realizada que a lista de Relatórios mostra. */
async function listedVisitors(page: Page, href: string): Promise<number> {
  const body = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/rpc/cell_reports_list") && r.ok());
  await page.goto(href);
  const rows = (await (await body).json()) as Array<{ was_held: boolean; visitors_count: number }>;
  await listTotal(page);
  return rows.filter((r) => r.was_held).reduce((sum, r) => sum + r.visitors_count, 0);
}

for (const person of [F.RITA, F.PEDRO, F.ANDRE, F.DIEGO, F.ESTER]) {
  test(`RN-13: ${person.name}: cada número, parte do gráfico e linha do ranking abre a lista com o mesmo total`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { summary, ranking } = await openDashboard(page, person);
    const links = await dashboardLinks(page);
    const checked: string[] = [];

    for (const [title, column] of Object.entries(CARDS)) {
      const value = Number(summary[column]);
      const link = links.find((l) => l.name.startsWith(title));
      if (value === 0) {
        // P-DSH-05: o número zero não é link.
        expect(link, `${title} com zero não tem link`).toBeUndefined();
        continue;
      }
      expect(link, `${title} (${value}) tem link`).toBeDefined();
      await page.goto(link!.href);
      expect(await listTotal(page), `${person.name}: ${title} → ${link!.href}`).toBe(value);
      checked.push(title);
    }

    const visitors = Number(summary.visitors);
    const visitorsLink = links.find((l) => l.name.startsWith(VISITORS));
    if (visitors > 0) {
      expect(visitorsLink).toBeDefined();
      expect(await listedVisitors(page, visitorsLink!.href)).toBe(visitors);
      checked.push(VISITORS);
    } else {
      expect(visitorsLink).toBeUndefined();
    }

    // As partes do gráfico: "Célula realizada" e "Não houve célula" (Relatórios) e "Pendente" (Células).
    const chart: Array<[RegExp, number]> = [
      [/^Célula realizada/, Number(summary.reports_held)],
      [/^Não houve célula/, Number(summary.cells_not_held)],
      [/^Pendente/, Number(summary.cells_pending)],
    ];
    for (const [name, value] of chart) {
      const link = links.find((l) => name.test(l.name));
      if (value === 0 || !link) continue;
      await page.goto(link.href);
      expect(await listTotal(page), `${person.name}: gráfico ${name} → ${link.href}`).toBe(value);
    }

    // RN-18: cada linha do ranking abre as células ativas do casal.
    for (const row of ranking.filter((r) => r.total_cells > 0)) {
      const link = links.find((l) => l.name.startsWith(row.name) && /[?&]g12=/.test(l.href));
      expect(link, `${row.name} tem link no ranking`).toBeDefined();
      await page.goto(link!.href);
      expect(await listTotal(page), `${person.name}: ranking ${row.name}`).toBe(row.total_cells);
    }
    expect(checked.length).toBeGreaterThan(0);
  });
}

test.describe("UX-06: a volta pelo navegador devolve a posição e o foco", () => {
  test.use({ timezoneId: "Europe/Lisbon" });
  test("Rita abre uma linha do ranking rolada até ela e volta", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const { ranking } = await openDashboard(page, F.RITA);
    const row = ranking.find((r) => r.total_cells > 0);
    test.skip(!row, "sem linhas no ranking");
    const link = page.getByRole("main").getByRole("link", { name: new RegExp(`^${row!.name}`) });
    await link.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 40));
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(0);
    await link.click();
    await expect(page).toHaveURL(/\/cells\?/);
    await expect(page.getByRole("status").filter({ hasText: TOTAL })).toBeVisible();
    // A navegação nova abre a lista no topo (DA-5).
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(link).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollY - 60);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(scrollY + 60);
  });
});
