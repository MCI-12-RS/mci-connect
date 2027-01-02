import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import * as S from "./escolas-support";
import { e2eEnv, type E2EEnv } from "./exclusao-support";
import { cpf } from "./inscricao-support";
import * as R from "./inscritos-support";

// A aba Inscritos na stack local (INS.03, T17): UX-EE-04, 06, 07, 22, 27, 28, 47 e 50. Em série: os testes
// usam o que os anteriores gravaram. Rode com --workers=1.

test.describe.configure({ mode: "serial" });

const NEW_PERSON = { name: "Hugo Inscrito Farias", cpf: cpf(260), birthDate: "1988-09-10" };
let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await R.cleanup(env);
  await R.seed(env);
});
test.beforeEach(() => void S.resetThrottle(env));
test.afterAll(() => R.cleanup(env));

const classUrl = (query = "") => `/classes/${S.classId(env, R.CLASS)}${query}`;
const tabUrl = (query = "") => classUrl(`?tab=registrations${query}`);
const card = (page: Page, person: { name: string }) => page.getByRole("listitem").filter({ hasText: person.name });
const row = (page: Page, person: { name: string }) => page.getByRole("row").filter({ hasText: person.name });
const act = async (page: Page, name: string, action: string) => {
  await page.getByRole("button", { name: `Ações de ${name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};
const expectAccessible = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${where}: ${v.id}`)).toEqual([]);
};

for (const width of [320, 360, 1280]) {
  test(`UX-EE-04, 06 e 07: ${width} px, sem rolagem horizontal, com alvos de 44 px e sem violação séria`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await S.signIn(page, S.DORA);
    await page.goto(tabUrl());
    await expect(page.getByText("Ocupadas 6 de 25")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "5 inscritos" })).toBeVisible();
    await expect(page.getByText(R.RECEIPT)).toBeVisible();
    await S.expectNoHorizontalScroll(page);
    await expectAccessible(page, "lista");
    if (width < 1280) {
      const pending = card(page, R.ELIS);
      await expect(pending).toContainText("Matrícula pendente");
      await expect(pending).toContainText("Motivo: Este membro já está cursando");
      await expect(card(page, R.CELIA)).toContainText("Célula informada: Leo Escola Nunes · quarta · Centro");
      for (const name of [`Aprovar matrícula de ${R.BRUNO.name}`, `Recusar matrícula de ${R.BRUNO.name}`, `Ações de ${R.BRUNO.name}`]) {
        const box = await page.getByRole("button", { name }).boundingBox();
        expect(box?.height, name).toBeGreaterThanOrEqual(44);
      }
      await page.getByRole("button", { name: /^Filtros/ }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await S.expectNoHorizontalScroll(page);
      await expectAccessible(page, "filtros");
    } else {
      await expect(page.getByRole("columnheader", { name: "Valor e comprovante" })).toBeVisible();
    }
  });
}

test("os filtros ficam na URL e sobrevivem a recarregar; sem resultado, limpar traz todos", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl("&registration=pending_payment"));
  await expect(row(page, R.FABIO)).toContainText("Vaga reservada até");
  await expect(row(page, R.BRUNO)).toHaveCount(0);
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByLabel("Ministério da célula").fill("Leo");
  await page.getByRole("option", { name: /Leo Escola/ }).click();
  await page.getByLabel("Célula informada").fill("Leo");
  await page.getByRole("option", { name: /Leo Escola/ }).click();
  await expect(page.getByText("Nenhuma inscrição para estes filtros.")).toBeVisible();
  await page.getByRole("button", { name: /Inscrição: Aguardando pagamento/ }).click();
  await expect(row(page, R.CELIA)).toBeVisible();
  await expect(row(page, R.BRUNO)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Célula: Leo Escola Nunes · quarta · Centro", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).first().click();
  await page.getByLabel("Buscar inscrito").fill("bruno");
  await expect(row(page, R.BRUNO)).toBeVisible();
  await expect(row(page, R.CELIA)).toHaveCount(0);
  await expect(page).toHaveURL(/q=bruno/);
});

test("UX-EE-22 e 50: o professor vê só o nome, o estado e a matrícula, e só inscreve", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (response) => {
    if (/rpc\/(class_registrations_teacher_list|registrations_list|registration_target_summary)/.test(response.url())) {
      bodies.push(await response.text().catch(() => ""));
    }
  });
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.PAULO);
  await page.goto(tabUrl());
  await expect(card(page, R.ELIS)).toContainText("Matrícula pendente");
  await expect(page.getByRole("status").filter({ hasText: "5 inscritos" })).toBeVisible();
  const html = (await page.locator("main").innerHTML()) + bodies.join("");
  // Os nomes dos campos, e não "120": o número sozinho aparece por acaso dentro de um id.
  for (const secret of ["R$", '"amount"', '"price"', '"member_cpf"', R.RECEIPT, R.ELIS.cpf, "Este membro já está cursando", "Inscrito por"]) {
    expect(html.includes(secret), secret).toBe(false);
  }
  await expect(page.getByRole("button", { name: /Aprovar|Recusar|^Ações de/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Inscrever pessoa" }).click();
  const dialog = page.getByRole("dialog", { name: "Inscrever pessoa" });
  await dialog.getByLabel("Buscar pessoa pelo nome").fill("Inscrit");
  await expect(dialog.getByRole("radio", { name: new RegExp(R.BRUNO.name) })).toBeDisabled();
  await expect(dialog.getByText("Esta pessoa já está inscrita.").first()).toBeVisible();
  await dialog.getByRole("radio", { name: R.GABI.name }).click();
  await S.expectNoHorizontalScroll(page);
  await expectAccessible(page, "inscrever");
  await dialog.getByRole("button", { name: "Inscrever", exact: true }).click();
  await expect(page.getByText("Inscrição feita. A matrícula aguarda aprovação.").first()).toBeVisible();
  await expect(card(page, R.GABI)).toContainText("Aguardando aprovação");
  expect(R.registrationOf(env, R.GABI.name, "r.status, r.channel, r.enrollment_step")).toBe("confirmed|staff|awaiting_approval");
});

for (const [width, height] of [[320, 640], [360, 740], [768, 700]] as const) {
  test(`${width}×${height}: escolhendo pelo teclado, o foco nunca fica atrás da barra do lote`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await S.signIn(page, S.DORA);
    await page.goto(tabUrl());
    await page.getByRole("button", { name: "Selecionar", exact: true }).press("Enter");
    await page.getByRole("button", { name: /^Selecionar \d+ para aprovar$/ }).press("Enter");
    expect(await S.tabUntilBar(page, "Ações dos inscritos selecionados")).toBeGreaterThan(3);
  });
}

test("1280 px, com o CPF embaixo do nome: a tabela cabe, sem cortar ministério e célula", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await S.signIn(page, R.ADA);
  await page.goto(tabUrl());
  await expect(row(page, R.CELIA)).toContainText(/CPF \d{3}\.\d{3}\.\d{3}-\d{2}/);
  await expect(row(page, R.CELIA)).toContainText("Leo Escola Nunes · quarta · Centro");
  await S.expectTablesToFit(page);
});

test("UX-EE-27: aprovar em lote é tudo ou nada, diz quem impediu e mantém a seleção", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl());
  await page.getByRole("button", { name: "Selecionar", exact: true }).click();
  for (const person of [R.BRUNO, R.DAVI]) await page.getByRole("checkbox", { name: `Selecionar ${person.name}` }).click();
  await S.expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Aprovar (2)" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Aprovar 2 matrículas?" });
  await dialog.getByRole("button", { name: "Aprovar 2" }).click();
  await expect(dialog.getByText("Nenhuma matrícula foi aprovada.")).toBeVisible();
  await expect(dialog.getByText(`${R.DAVI.name}: Este membro está inativo.`)).toBeVisible();
  expect(R.registrationOf(env, R.BRUNO.name, "r.enrollment_step")).toBe("awaiting_approval");
  await dialog.getByRole("button", { name: "Retirar 1 da seleção" }).click();
  await expect(page.getByRole("checkbox", { name: `Selecionar ${R.BRUNO.name}` })).toBeChecked();
  await expect(page.getByRole("button", { name: "Aprovar (1)" })).toBeFocused();
  await page.getByRole("button", { name: "Aprovar (1)" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Aprovar matrícula" }).click();
  await expect(page.getByText("Matrícula aprovada.").first()).toBeVisible();
  await expect(card(page, R.BRUNO)).toContainText("Matriculado");
  expect(R.registrationOf(env, R.BRUNO.name, "r.enrollment_step, r.enrollment_id IS NOT NULL")).toBe("enrolled|t");
});

test("a inscrição do aluno aprovado não se cancela, e o bloqueio leva aos aprovados, com o foco", async ({ page }) => {
  R.setStudentStatus(env, R.BRUNO, "approved");
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl());
  await act(page, R.BRUNO.name, "Cancelar inscrição");
  await page.getByRole("alertdialog").getByRole("button", { name: "Ver aprovados" }).click();
  await expect(page).toHaveURL(/tab=students&status=approved/);
  await expect(page.getByRole("tab", { name: "Alunos" })).toBeFocused();
  R.setStudentStatus(env, R.BRUNO, "in_progress");
});

test("UX-EE-28: recusar exige o motivo e cancela a inscrição", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl());
  await page.getByRole("button", { name: `Recusar matrícula de ${R.CELIA.name}` }).click();
  const dialog = page.getByRole("alertdialog", { name: `Recusar a matrícula de ${R.CELIA.name}?` });
  await expect(dialog.getByText("A inscrição será cancelada.")).toBeVisible();
  await dialog.getByRole("button", { name: "Recusar matrícula" }).click();
  await expect(dialog.getByText("Informe o motivo da recusa.")).toBeVisible();
  await expect(dialog.getByLabel("Motivo *")).toBeFocused();
  await dialog.getByLabel("Motivo *").fill("Vai fazer na próxima turma.");
  await dialog.getByRole("button", { name: "Recusar matrícula" }).click();
  await expect(card(page, R.CELIA)).toContainText("Motivo: Vai fazer na próxima turma.");
  // Os botões dela sumiram, e ela continua na lista.
  await expect(card(page, R.CELIA).getByText(R.CELIA.name, { exact: true })).toBeFocused();
  await expect(card(page, R.CELIA).getByText(R.CELIA.name, { exact: true })).toBeInViewport();
  expect(R.registrationOf(env, R.CELIA.name, "r.status, r.cancel_reason")).toBe("cancelled|Vai fazer na próxima turma.");
});

test("cancelar a inscrição do aluno o tira da turma; a paga não oferece recusar nem cancelar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl());
  await page.getByRole("button", { name: `Ações de ${R.ELIS.name}` }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Aprovar matrícula"]);
  await page.keyboard.press("Escape");
  await act(page, R.BRUNO.name, "Cancelar inscrição");
  const dialog = page.getByRole("alertdialog", { name: `Cancelar a inscrição de ${R.BRUNO.name}?` });
  await expect(dialog.getByText("Ela também sai da turma.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar inscrição" }).click();
  await expect(row(page, R.BRUNO)).toContainText("Cancelada");
  await expect(row(page, R.BRUNO).getByText(R.BRUNO.name, { exact: true })).toBeFocused();
  await page.getByRole("tab", { name: "Alunos" }).click();
  await expect(page.getByRole("button", { name: S.LEO.name, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: R.BRUNO.name })).toHaveCount(0);
});

test("UX-EE-47: a pessoa nova é cadastrada Em Consolidação, e um envio repetido não cria outra", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.DORA);
  await page.goto(tabUrl());
  await page.getByRole("button", { name: "Inscrever pessoa" }).click();
  const dialog = page.getByRole("dialog", { name: "Inscrever pessoa" });
  await dialog.getByText("Cadastrar pessoa nova").click();
  await dialog.getByRole("button", { name: "Inscrever", exact: true }).click();
  await expect(dialog.getByText("Escolha o ministério.")).toBeVisible();
  await dialog.getByLabel("Nome *").fill(NEW_PERSON.name);
  await dialog.getByText("Masculino").click();
  await dialog.getByLabel("Data de nascimento *").fill(NEW_PERSON.birthDate);
  await dialog.getByLabel("CPF *").fill(NEW_PERSON.cpf);
  await dialog.getByText("Convidado (sem ministério)").click();
  await dialog.getByLabel(/Tenho autorização desta pessoa/).check();
  await S.expectNoHorizontalScroll(page);

  // A resposta do primeiro envio se perde depois de gravada: a nova tentativa repete o mesmo id.
  let lost = false;
  await page.route("**/rest/v1/rpc/registration_submit", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  await dialog.getByRole("button", { name: "Inscrever", exact: true }).click();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  await dialog.getByRole("button", { name: "Inscrever", exact: true }).click();
  await expect(card(page, NEW_PERSON)).toHaveCount(1);
  await expect(card(page, NEW_PERSON)).toContainText("Em Consolidação");
  await expect(card(page, NEW_PERSON)).toContainText("Convidado(a)");
  expect(R.registrationOf(env, NEW_PERSON.name, "r.channel, m.in_consolidation, m.is_active, r.declared_guest")).toMatch(/^staff\|t\|.\|t$/);
});

test("encerrar com inscrições pendentes leva a elas; excluir com inscrição ativa, também", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await S.signIn(page, S.DORA);
  await page.goto(classUrl("?tab=students"));
  await page.getByRole("button", { name: S.LEO.name, exact: true }).waitFor();
  await act(page, R.CLASS, "Excluir");
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir turma" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Ver inscrições" }).click();
  await expect(page).toHaveURL(/tab=registrations&registration=pending_payment%2Cconfirmed/);
  await expect(page.getByRole("tab", { name: "Inscritos" })).toBeFocused();
  await expect(row(page, R.FABIO)).toBeVisible();
  await expect(row(page, R.BRUNO)).toHaveCount(0);
});
