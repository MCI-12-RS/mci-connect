import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authIdOf, createAuthUser, deleteAuthUser, e2eEnv, lit, login, rpcAs, sql, type E2EEnv } from "./exclusao-support";

// E3 PR 2 (tarefa 10): o card "Primeiro acesso" do Dashboard (RN-14, T-LG1, UX-01 a UX-10) e os textos da
// Auditoria do login com a senha do legado (RN-08, RN-13; tarefa 8), contra a stack real (sign-in servida).
// Spec: docs/specs/e3-login-legado.md, seções "Experiência (UX)" e "Solução técnica" (DT-09).
// Rita é o administrador do E2E (view_all_church); Pedro é um Líder (só view_own_ministry).
// As credenciais são carregadas pela private.add_legacy_credential com o md5() da senha, como no
// login-legado.spec.ts. Cria a própria massa (ids e2e30400-…) e apaga tudo no fim. Rodar com `--workers=1`.

test.describe.configure({ mode: "serial" });

const PREFIX = "e2e30400";
const DOMAIN = ".e2e304@teste.invalid";
const id = (n: number) => `${PREFIX}-0001-0000-0000-${String(n).padStart(12, "0")}`;
const PASTOR = { n: 1, name: "QA PrimAcesso Pastor Lima", email: `pastor${DOMAIN}` };
const PEDRO = { n: 2, name: "QA PrimAcesso Pedro Lider", email: `pedro${DOMAIN}`, password: "Pedro#Lider2026" };
/** Com a senha do sistema antigo (credencial pendente na carga). */
const LEGACY = [
  { n: 3, name: "QA PrimAcesso Ana Souza", email: `ana${DOMAIN}`, password: "Ana#Antiga2024" },
  { n: 4, name: "QA PrimAcesso Bruno Brito", email: `bruno${DOMAIN}`, password: "123456" },
  { n: 5, name: "QA PrimAcesso Dora Dias", email: `dora${DOMAIN}`, password: "Dora#Antiga2024" },
  { n: 6, name: "QA PrimAcesso Eva Elias", email: `eva${DOMAIN}`, password: "Eva#Antiga2024" },
  { n: 7, name: "QA PrimAcesso Iara Ilha", email: `iara${DOMAIN}`, password: "Iara#Antiga2024" },
] as const;
const [ANA, BRUNO, DORA, EVA] = LEGACY;
/** Conta da carga sem senha utilizável no legado (RN-08): nem credencial, nem senha no cofre. */
const FABIO = { n: 8, name: "QA PrimAcesso Fabio Faria", email: `fabio${DOMAIN}` };

let env: E2EEnv;
let adminAuth = "";

function cleanup() {
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     DELETE FROM public.events WHERE entity_id::text LIKE '${PREFIX}%' OR actor_label LIKE 'QA PrimAcesso%';
     DELETE FROM private.legacy_credentials WHERE member_id::text LIKE '${PREFIX}%';
     UPDATE public.members SET leader_id = NULL, has_leadership = false WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM public.members WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
     DELETE FROM private.sign_in_throttle;
     COMMIT;`,
  );
}

async function removeAccounts() {
  const ids = sql(env, `SELECT id FROM auth.users WHERE email LIKE '%${DOMAIN}'`);
  for (const userId of ids.split("\n").filter(Boolean)) await deleteAuthUser(env, userId);
}

/** A conta da carga (E4.08): existe no Auth, sem senha no cofre. */
async function createLoadedAccount(email: string): Promise<string> {
  const response = await fetch(`${env.apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.serviceRoleKey, Authorization: `Bearer ${env.serviceRoleKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const body: unknown = await response.json();
  const userId = typeof body === "object" && body !== null && "id" in body ? body.id : null;
  if (typeof userId !== "string") throw new Error(`Não foi possível criar ${email}`);
  return userId;
}

function insertMember(n: number, name: string, email: string, authId: string, extra = "") {
  sql(
    env,
    `INSERT INTO public.members (id, name, gender, leader_id, has_leadership, auth_user_id, email${extra ? ", role_id" : ""})
     VALUES (${lit(id(n))}, ${lit(name)}, 'M', ${lit(id(PASTOR.n))}, true, ${lit(authId)}, ${lit(email)}${extra ? `, ${extra}` : ""});`,
  );
}

/** A `sign-in` pela API, com o limite de tentativas zerado (a tela é a mesma função). */
async function signInApi(identifier: string, password: string): Promise<{ status: number; body: unknown }> {
  sql(env, "DELETE FROM private.sign_in_throttle;");
  const response = await fetch(`${env.apiUrl}/functions/v1/sign-in`, {
    method: "POST",
    headers: { apikey: env.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  return { status: response.status, body: await response.json() };
}

/** Pendentes e total pelo banco: só os da massa contam, porque a massa começa sem outras credenciais. */
const counts = () =>
  sql(
    env,
    `SELECT count(*) FILTER (WHERE c.legacy_hash IS NOT NULL AND c.used_at IS NULL) || '|' || count(*)
       FROM private.legacy_credentials c JOIN public.members m ON m.id = c.member_id
      WHERE m.deleted_at IS NULL`,
  );

const firstAccessSection = (page: Page) => page.getByRole("region", { name: "Primeiro acesso" });
/** O número de pendentes (a vírgula da leitura fica em `sr-only` no mesmo parágrafo). */
const pendingNumber = (page: Page) => firstAccessSection(page).locator("p.text-3xl");

async function openDashboard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  // "Geral" com números: a seção do card entra junto (UX-06).
  await expect(page.getByRole("region", { name: "Geral" }).locator("span.text-3xl").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Geral" })).toHaveAttribute("aria-busy", "false");
}

test.beforeAll(async () => {
  env = e2eEnv();
  cleanup();
  await removeAccounts();
  expect(
    sql(env, `SELECT count(*) FROM private.legacy_credentials WHERE member_id::text NOT LIKE '${PREFIX}%'`),
    "massa: o banco não tem outras credenciais (rode depois do login-legado.spec.ts, que limpa as dele)",
  ).toBe("0");
  adminAuth = authIdOf(env, env.admin.email);
  expect(adminAuth, "administrador do E2E (seed-admin.sh)").not.toBe("");

  const pastorAuth = await createLoadedAccount(PASTOR.email);
  sql(
    env,
    `INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, auth_user_id, email)
     VALUES (${lit(id(PASTOR.n))}, ${lit(PASTOR.name)}, 'M', true, false, ${lit(pastorAuth)}, ${lit(PASTOR.email)});`,
  );
  const pedroAuth = await createAuthUser(env, PEDRO.email, PEDRO.password);
  insertMember(PEDRO.n, PEDRO.name, PEDRO.email, pedroAuth, "(SELECT id FROM public.roles WHERE name = 'Líder')");
  for (const who of [...LEGACY, FABIO]) insertMember(who.n, who.name, who.email, await createLoadedAccount(who.email));
});

test.afterAll(async () => {
  if (!env) return;
  cleanup();
  await removeAccounts();
  const leftovers = sql(
    env,
    `SELECT (SELECT count(*) FROM public.members WHERE id::text LIKE '${PREFIX}%')
          + (SELECT count(*) FROM auth.users WHERE email LIKE '%${DOMAIN}')`,
  );
  expect(leftovers, "limpeza: nada da massa ficou no banco").toBe("0");
});

test.describe("E3: card 'Primeiro acesso' e Auditoria do login com a senha do legado", () => {
  test.setTimeout(90_000);

  test("UX-03, RN-14 f: sem credencial pendente (antes da carga), Rita não vê a seção nem texto de vazio", async ({ page }) => {
    await login(page, env.admin);
    await openDashboard(page);
    await expect(page.getByText("Primeiro acesso")).toHaveCount(0);
    await expect(page.getByText("Contas sem primeiro acesso")).toHaveCount(0);

    // A carga (E4.08): cada conta com a senha do legado recebe a credencial.
    for (const who of LEGACY) {
      expect(sql(env, `SELECT private.add_legacy_credential(${lit(id(who.n))}, md5(${lit(who.password)}))`)).toBe("created");
    }
    expect(counts()).toBe("5|5");
  });

  test("UX-01, UX-02, UX-05: Rita vê a seção entre 'Esta semana' e 'Geral', só com números, sem link e fora do Tab", async ({ page }) => {
    // Dora faz o primeiro acesso: 4 pendentes de 5, 20%.
    expect((await signInApi(DORA.email, DORA.password)).status).toBe(200);
    expect(counts()).toBe("4|5");

    await login(page, env.admin);
    await openDashboard(page);
    const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
    const at = headings.indexOf("Primeiro acesso");
    expect(headings[at - 1], "UX-01: logo depois de 'Esta semana'").toMatch(/^Esta semana/);
    expect(headings[at + 1], "UX-01: logo antes de 'Geral'").toBe("Geral");

    const region = firstAccessSection(page);
    await expect(region).toContainText("Contas sem primeiro acesso");
    await expect(pendingNumber(page)).toHaveText(/^4\D*$/);
    await expect(region.getByText("de 5 contas com a senha do sistema antigo")).toBeVisible();
    await expect(region.getByText("20% já fizeram o primeiro acesso")).toBeVisible();

    // UX-02: nada interativo nem nome de pessoa; tocar no card não navega.
    await expect(region.locator("a, button, [tabindex]:not([tabindex='-1'])")).toHaveCount(0);
    await expect(region.getByText(/QA PrimAcesso/)).toHaveCount(0);
    await region.getByText("Contas sem primeiro acesso").click();
    await expect(page).toHaveURL(/\/$/);

    // UX-05 e UX-09: tom neutro; o ícone e a barra fora da leitura.
    const card = region.locator("div.rounded-lg").first();
    await expect(card).toHaveClass(/bg-card/);
    await expect(card).not.toHaveClass(/border-l-4|bg-warning|bg-success|destructive/);
    await expect(region.getByTestId("first-access-bar")).toHaveAttribute("aria-hidden", "true");
    await expect(region.locator("svg")).toHaveAttribute("aria-hidden", "true");
    const fill = region.getByTestId("first-access-bar").locator("div");
    expect((await fill.boundingBox())?.width ?? 0, "UX-04: a barra tem pelo menos 4 px").toBeGreaterThanOrEqual(4);

    // UX-09: axe sem violações na seção, inclusive o contraste dos textos, nos dois temas.
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
      const results = await new AxeBuilder({ page }).include("section[aria-labelledby='dashboard-first-access']").analyze();
      expect(results.violations.map((v) => v.id), `axe (${theme})`).toEqual([]);
    }
  });

  test("UX-08, UX-10: largura da coluna em 360 px, max-w-xl em 1280 px, nada rola de lado em 320 px; sem animação com movimento reduzido", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page, env.admin);
    await openDashboard(page);
    const region = firstAccessSection(page);
    const card = region.locator("div.rounded-lg").first();
    const regionBox = await region.boundingBox();
    const cardBox = await card.boundingBox();
    expect(Math.abs((cardBox?.width ?? 0) - (regionBox?.width ?? 0)), "360 px: o card ocupa a coluna").toBeLessThan(1);
    // UX-03 do E2.14: o card de pendentes de "Esta semana" continua à vista sem rolar.
    await expect(page.getByRole("region", { name: /Esta semana/ }).getByText("Células com relatório pendente")).toBeInViewport();

    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await card.boundingBox())?.width ?? 0, "1280 px: max-w-xl (576 px)").toBeLessThanOrEqual(576);
    expect((await card.boundingBox())?.x, "alinhado à esquerda").toBeCloseTo((await region.boundingBox())?.x ?? 0, 0);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "130%";
    });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "320 px e fonte a 130%: nada rola de lado").toBeLessThanOrEqual(0);

    await page.emulateMedia({ reducedMotion: "reduce" });
    const transition = await card.evaluate((node) => {
      const wrapper = node.parentElement;
      const style = wrapper ? getComputedStyle(wrapper) : null;
      return { property: style?.transitionProperty, duration: style?.transitionDuration, animation: getComputedStyle(node).animationName };
    });
    expect(transition.property === "none" || transition.duration === "0s", `UX-10: sem transição (${JSON.stringify(transition)})`).toBe(true);
    expect(transition.animation).toBe("none");
  });

  test("RN-14 d: a exclusão tira a conta dos dois números, e a restauração a devolve", async ({ page }) => {
    await login(page, env.admin);
    rpcAs(env, adminAuth, `public.delete_member(${lit(id(ANA.n))})`);
    expect(counts()).toBe("3|4");
    await openDashboard(page);
    await expect(firstAccessSection(page).getByText("de 4 contas com a senha do sistema antigo")).toBeVisible();
    await expect(pendingNumber(page)).toHaveText(/^3\D*$/);
    await expect(firstAccessSection(page).getByText("25% já fizeram o primeiro acesso")).toBeVisible();

    rpcAs(env, adminAuth, `public.restore_member(${lit(id(ANA.n))})`);
    await openDashboard(page);
    await expect(firstAccessSection(page).getByText("de 5 contas com a senha do sistema antigo")).toBeVisible();
    await expect(pendingNumber(page)).toHaveText(/^4\D*$/);
  });

  test("UX-03: Pedro (só o ministério) não vê a seção, e a tela não consulta o número", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/rest/v1/rpc/dashboard_first_access")) calls.push(request.url());
    });
    await login(page, { email: PEDRO.email, password: PEDRO.password });
    await openDashboard(page);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Primeiro acesso")).toHaveCount(0);
    await expect(page.getByText("Contas sem primeiro acesso")).toHaveCount(0);
    expect(calls, "nenhuma consulta ao número").toEqual([]);
  });

  test("RN-13, tarefa 8: a Auditoria mostra 'Senha do sistema antigo', 'Sem senha definida' e 'Senha fora das regras'", async ({ page }) => {
    expect((await signInApi(EVA.email, "Eva#Errada2024")).status).toBe(401); // RN-13 c
    expect((await signInApi(FABIO.email, "Qualquer#2024")).status).toBe(401); // RN-08, RN-13 d
    const bruno = await signInApi(BRUNO.email, BRUNO.password); // RN-05, RN-13 b
    expect(bruno.status).toBe(200);

    await login(page, env.admin);
    await page.goto(`/events?q=${encodeURIComponent("QA PrimAcesso")}`);
    await expect(page.getByRole("heading", { name: "Auditoria" })).toBeVisible();

    const doraLogin = page.getByRole("row", { name: new RegExp(`${DORA.name}.*Login realizado`) }).first();
    await expect(doraLogin).toContainText("Senha do sistema antigo");
    const evaFailure = page.getByRole("row", { name: /Login \(falha\)/ }).filter({ hasText: EVA.name });
    await expect(evaFailure).toContainText(`Senha incorreta · Senha do sistema antigo · ${EVA.name}`);
    const fabioFailure = page.getByRole("row", { name: /Login \(falha\)/ }).filter({ hasText: FABIO.name });
    await expect(fabioFailure).toContainText(`Sem senha definida · ${FABIO.name}`);
    await expect(fabioFailure).not.toContainText("Senha do sistema antigo");
    const brunoRequired = page.getByRole("row", { name: /Troca de senha exigida/ }).filter({ hasText: BRUNO.name });
    await expect(brunoRequired).toContainText(`Senha fora das regras · ${BRUNO.name}`);

    await doraLogin.click();
    const panel = page.getByRole("dialog");
    await expect(panel.getByText("Senha usada", { exact: true })).toBeVisible();
    await expect(panel.getByText("Senha do sistema antigo", { exact: true })).toBeVisible();
    await expect(panel.getByText("Metadados")).toHaveCount(0);
    await expect(panel.getByText("legacy")).toHaveCount(0);
  });
});
