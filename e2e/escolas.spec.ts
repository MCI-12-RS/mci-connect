import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import * as S from "./escolas-support";

// Escolas e Turmas de ponta a ponta na stack local (ESC.02, tarefa 4): o que o diretor, o professor e o
// aluno veem (ESC-29 e ESC-30), criar, matricular, aprovar e encerrar. Em série: um teste usa o que o
// anterior gravou. Rode com --workers=1.

test.describe.configure({ mode: "serial" });

const NEW_SCHOOL = "E2E Encontro";
const NEW_CLASS = "E2E Nova";
let env: E2EEnv;

test.beforeAll(async () => {
  env = e2eEnv();
  await S.cleanup(env);
  await S.seed(env);
});
test.beforeEach(() => void S.resetThrottle(env));
test.afterAll(() => S.cleanup(env));

const certifications = () =>
  sql(
    env,
    `SELECT count(*) FROM public.member_certifications
      WHERE school_id = ${lit(S.schoolId(env, S.PRE))} AND deleted_at IS NULL`,
  );

test("o diretor cria a escola e, pela página dela, a turma", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.getByRole("button", { name: "Escolas", exact: true }).click();
  await page.getByRole("button", { name: "Nova escola" }).click();
  await page.getByLabel("Nome da escola *").fill(NEW_SCHOOL);
  await page.getByLabel("Título da aula 1").fill("Cruz");
  await page.getByRole("button", { name: "Adicionar aula" }).click();
  await page.getByRole("button", { name: "Salvar escola" }).click();
  await expect(page.getByRole("heading", { level: 1, name: NEW_SCHOOL })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aulas (2)" })).toBeVisible();

  await page.getByRole("button", { name: "Nova turma" }).click();
  await page.getByLabel("Nome da turma *").fill(NEW_CLASS);
  await page.getByLabel("Início das aulas *").fill(S.day(env, 0));
  await page.getByLabel("Fim das aulas *").fill(S.day(env, 30));
  await page.getByLabel("Professores *").fill("Paulo Escola");
  await page.getByRole("option", { name: S.PAULO.name }).click();
  await page.getByRole("button", { name: "Criar turma" }).click();
  await expect(page.getByRole("heading", { level: 1, name: NEW_CLASS })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Turma", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(new RegExp(`/classes/${S.classId(env, NEW_CLASS)}\\?tab=class$`));
});

test("o diretor duplica a turma com o nome vazio e a data que já passou em branco (GER-04)", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}`);
  await page.getByRole("button", { name: `Ações de ${S.OPEN_CLASS}` }).click();
  await page.getByRole("menuitem", { name: "Duplicar" }).click();
  await expect(page.getByLabel("Nome da turma *")).toHaveValue("");
  await expect(page.getByLabel("Início das aulas *")).toHaveValue("");
  await expect(page.getByLabel("Fim das aulas *")).toHaveValue(S.day(env, 60));
  await expect(page.getByRole("dialog").getByText(S.PAULO.name)).toBeVisible();
});

test("o diretor matricula, aprova e encerra; a aprovação gera a certificação (ESC-20, ESC-25)", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/classes/${S.classId(env, S.SMALL_CLASS)}`);
  await page.getByRole("button", { name: "Matricular alunos" }).click();
  await page.getByLabel("Buscar pessoa pelo nome").fill("Escola");
  await expect(page.getByRole("checkbox", { name: S.ALINE.name })).toBeDisabled();
  await page.getByRole("checkbox", { name: S.NOVO.name }).click();
  await page.getByRole("button", { name: "Matricular 1 aluno" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: S.NOVO.name, exact: true })).toBeVisible();

  const before = Number(certifications());
  await page.getByRole("button", { name: "Selecionar os 2 em andamento" }).click();
  await page.getByRole("button", { name: "Aprovar (2)" }).click();
  await page.getByRole("button", { name: "Aprovar 2 alunos" }).click();
  await expect(page.getByText("Todos os alunos têm situação definida.")).toBeVisible();
  expect(Number(certifications())).toBe(before + 2);

  await page.getByRole("button", { name: "Encerrar turma" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Encerrar turma" }).click();
  await expect(page.getByText(/^Turma encerrada em /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Matricular alunos" })).toHaveCount(0);
});

test("o professor vê só as turmas dele e só consulta os alunos (ESC-30)", async ({ page }) => {
  await S.signIn(page, S.PAULO);
  await page.getByRole("button", { name: "Turmas", exact: true }).click();
  await expect(page.getByRole("link", { name: S.OPEN_CLASS, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: S.EMPTY_CLASS, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nova turma" })).toHaveCount(0);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=students`);
  await expect(page.getByRole("button", { name: S.ALINE.name, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Matricular alunos" })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.goto(`/classes/${S.classId(env, S.EMPTY_CLASS)}`);
  await expect(page.getByText("Turma não encontrada ou você não tem acesso.")).toBeVisible();
});

test("o aluno abre a própria turma pelo endereço e não vê os colegas nem a turma dos outros (T10)", async ({ page }) => {
  await S.signIn(page, S.ALINE);
  await expect(page.getByRole("button", { name: "Turmas", exact: true })).toHaveCount(0);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}`);
  await expect(page.getByRole("heading", { name: "Minhas presenças" })).toBeVisible();
  await expect(page.getByText("Ausente (justificada)")).toBeVisible();
  await expect(page.getByText(/^Turma Escola/)).toHaveCount(0);
  await page.goto(`/classes/${S.classId(env, S.SMALL_CLASS)}`);
  await expect(page.getByText("Turma não encontrada ou você não tem acesso.")).toBeVisible();
  await page.goto("/classes");
  await expect(page.getByRole("button", { name: "Nova turma" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: S.OPEN_CLASS, exact: true })).toHaveCount(0);
});

for (const width of [360, 768, 1280]) {
  test(`${width} px: sem rolagem horizontal da página, e a barra do lote fica à vista`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await S.signIn(page, S.DORA);
    const paths = ["/schools", `/schools/${S.schoolId(env, S.UV)}`, "/classes", `/classes/${S.classId(env, S.OPEN_CLASS)}`];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await S.expectNoHorizontalScroll(page);
    }
    if (width < 1024) await page.getByRole("button", { name: "Selecionar", exact: true }).click();
    await page.getByRole("button", { name: /^Selecionar os \d+ em andamento$/ }).click();
    await expect(page.getByRole("button", { name: /^Aprovar \(/ })).toBeInViewport();
  });
}

test("as telas não têm violação séria de acessibilidade, fora o contraste dos tokens do tema", async ({ page }) => {
  await S.signIn(page, S.DORA);
  for (const path of ["/schools", `/schools/${S.schoolId(env, S.PRE)}`, "/classes", `/classes/${S.classId(env, S.OPEN_CLASS)}`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { violations } = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path}: ${v.id}`)).toEqual([]);
  }
});
