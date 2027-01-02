import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { e2eEnv, lit, sql, type E2EEnv } from "./exclusao-support";
import * as S from "./escolas-support";

// Escolas e Turmas de ponta a ponta na stack local (ESC.02): o que o diretor, o professor e o
// aluno veem (ESC-29 e ESC-30), criar, matricular, a chamada, aprovar, as certificações e encerrar. Em série: um teste usa o que o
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

test("as inscrições da turma: nascem desligadas, a prévia dos valores, o bloqueio de cobrar e a turma no catálogo (UX-EE-10 a 13, ESC-39)", async ({ page, browser }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/classes/${S.classId(env, NEW_CLASS)}`);
  const menu = page.getByRole("button", { name: `Ações de ${NEW_CLASS}` });
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Copiar link de inscrição" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Editar", exact: true }).click();
  const form = page.getByRole("dialog");
  const receive = form.getByRole("switch", { name: "Receber inscrições" });
  await expect(receive).not.toBeChecked();
  await expect(form.getByRole("radio")).toHaveCount(0);
  await receive.click();
  await expect(form.getByRole("radio", { name: /^(Automática|Com aprovação)/, checked: true })).toHaveCount(0);

  await form.getByRole("radio", { name: "Pago" }).click();
  await form.getByRole("group", { name: "Valor 1" }).getByLabel(/^Valor/).fill("12000");
  await form.getByRole("button", { name: "Salvar turma" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "pagamentos" }).first()).toBeVisible();
  await expect(form.getByText("Escolha como a matrícula acontece.")).toBeVisible();

  await form.getByRole("radio", { name: "Gratuito" }).click();
  await form.getByRole("radio", { name: /^Automática/ }).click();
  await form.getByRole("button", { name: "Salvar turma" }).click();
  await expect(form).toHaveCount(0);
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Copiar link de inscrição" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Quem só tem "Ver Escolas" (o professor, na escola da turma) vê a turma, com o link da página de inscrição.
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await S.signIn(other, S.PAULO);
    await other.goto(`/schools/${S.schoolId(env, NEW_SCHOOL)}`);
    await expect(other.getByRole("link", { name: `Abrir página de inscrição da turma ${NEW_CLASS}` })).toHaveAttribute(
      "href",
      `/register/class/${S.classId(env, NEW_CLASS)}`,
    );
  } finally {
    await context.close();
  }
});

test("a imagem da escola fora do padrão é recusada com o motivo, e sem imagem fica a faixa do tema (UX-EE-49)", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/schools/${S.schoolId(env, S.PRE)}`);
  await expect(page.getByRole("heading", { level: 1, name: S.PRE })).toBeVisible();
  await expect(page.getByRole("img", { name: S.PRE })).toHaveCount(0);
  await page.getByRole("button", { name: `Ações de ${S.PRE}` }).click();
  await page.getByRole("menuitem", { name: "Editar", exact: true }).click();
  await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByRole("dialog").getByText("Não foi possível ler a imagem. Envie um arquivo JPEG, PNG ou WebP, sem animação.")).toBeVisible();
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

const attendance = (lesson: number) =>
  sql(
    env,
    `SELECT string_agg(m.name || ':' || a.status, ',' ORDER BY m.name)
       FROM public.school_attendance a
       JOIN public.school_enrollments e ON e.id = a.enrollment_id
       JOIN public.members m ON m.id = e.member_id
       JOIN public.school_class_lessons l ON l.id = a.class_lesson_id
      WHERE l.class_id = ${lit(S.classId(env, S.OPEN_CLASS))} AND l.position = ${lesson}`,
  );
const presence = (page: Page, person: S.Person, option: string) =>
  page.getByRole("group", { name: `Presença de ${person.name}` }).getByRole("button", { name: option });

test("o professor lança e corrige a chamada, e a aula futura fica bloqueada (ESC-14, ESC-17)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.PAULO);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}`);
  await expect(page.getByText("Aula 1 de 3")).toBeVisible();
  await expect(presence(page, S.ALINE, "Ausente")).toHaveAttribute("aria-pressed", "true");
  // Corrige a da Aline (nunca volta a "Não lançada") e marca os demais de uma vez.
  await presence(page, S.ALINE, "Ausente").click();
  await expect(presence(page, S.ALINE, "Ausente")).toHaveAttribute("aria-pressed", "true");
  await presence(page, S.ALINE, "Reposição").click();
  await page.getByRole("button", { name: "Marcar todos como presentes" }).click();
  const save = page.getByRole("button", { name: "Salvar chamada da aula 1" });
  await expect(save).toBeInViewport();
  const [request] = await Promise.all([page.waitForRequest(/rpc\/save_attendance/), save.click()]);
  await expect(page.getByText("Chamada da aula 1 salva.", { exact: true })).toBeVisible();
  // A que já estava presente não vai de novo.
  expect(request.postDataJSON()._entries).toHaveLength(17);
  expect(attendance(1)).toContain(`${S.ALINE.name}:makeup`);

  await page.getByRole("button", { name: "Aula seguinte" }).click();
  await expect(page.getByText(/A chamada libera em /)).toBeVisible();
  await expect(page.getByRole("group", { name: /^Presença de/ })).toHaveCount(0);
});

test("o rascunho volta depois de recarregar, e sair com alterações pergunta (AQ-12, UX-EE-30)", async ({ page }) => {
  await S.signIn(page, S.PAULO);
  await page.goto("/classes");
  await page.getByRole("link", { name: S.OPEN_CLASS, exact: true }).click();
  await page.getByRole("button", { name: /^3/ }).click();
  await presence(page, S.ALINE, "Ausente").click();
  await page.getByRole("button", { name: `Adicionar justificativa de ${S.ALINE.name}` }).click();
  await page.getByLabel(`Justificativa de ${S.ALINE.name} (opcional)`).fill("Plantão");

  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await page.getByRole("button", { name: "Recuperar" }).click();
  await expect(page.getByLabel(`Justificativa de ${S.ALINE.name} (opcional)`)).toHaveValue("Plantão");

  // O menu e o voltar do navegador perguntam; ficar mantém tudo.
  const question = page.getByRole("alertdialog", { name: "Descartar as alterações da aula 3?" });
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await question.getByRole("button", { name: "Continuar editando" }).click();
  const here = page.url();
  await page.goBack();
  await expect(question).toBeVisible();
  expect(page.url()).toBe(here);
  await question.getByRole("button", { name: "Continuar editando" }).click();
  await expect(presence(page, S.ALINE, "Ausente")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Salvar chamada da aula 3" }).click();
  await expect(page.getByText("Chamada da aula 3 salva.", { exact: true })).toBeVisible();
  expect(attendance(3)).toBe(`${S.ALINE.name}:absent`);

  // Salvo, o voltar não pergunta, e o foco vai para o cartão aberto.
  await page.goBack();
  await expect(page.getByRole("link", { name: S.OPEN_CLASS, exact: true })).toBeFocused();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("attendance-draft")))).toEqual([]);
});

test("a marca desfeita depois de um envio sem resposta continua gravada, e a tela avisa (ESC-14)", async ({ page }) => {
  await S.signIn(page, S.PAULO);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance&lesson=3`);
  await presence(page, S.LONG_NAME, "Presente").click();
  // O servidor grava, mas a resposta se perde, e as recargas falham até a rede voltar.
  await page.route(/rpc\/save_attendance/, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.route(/school_attendance_view/, (route) => (attendance(3).includes(S.LONG_NAME.name) ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Salvar chamada da aula 3" }).click();
  const retry = page.getByRole("button", { name: "Tentar de novo" });
  await expect(retry).toBeVisible();
  await presence(page, S.LONG_NAME, "Presente").click();
  await expect(page.getByText("O último envio ainda não foi confirmado")).toBeVisible();

  await page.unrouteAll({ behavior: "wait" });
  await retry.click();
  await expect(page.getByText(/^A presença que você desfez já tinha sido gravada/)).toBeVisible();
  await expect(presence(page, S.LONG_NAME, "Presente")).toHaveAttribute("aria-pressed", "true");
  expect(attendance(3)).toBe([`${S.ALINE.name}:absent`, `${S.LONG_NAME.name}:present`].join(","));
});

test("duas pessoas na mesma aula: a falta que o diretor lançou não é apagada pelo professor", async ({ page, browser }) => {
  const ABSENTEE = S.CROWD[0] ?? S.LONG_NAME;
  const openThird = async (target: Page, person: S.Person) => {
    await S.signIn(target, person);
    await target.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance&lesson=3`);
    await expect(presence(target, ABSENTEE, "Presente")).toBeVisible();
  };
  const SAVED = { name: "Salvar chamada da aula 3" };
  await openThird(page, S.PAULO);
  await page.getByRole("button", { name: "Marcar todos como presentes" }).click();

  const context = await browser.newContext();
  const other = await context.newPage();
  await openThird(other, S.DORA);
  await presence(other, ABSENTEE, "Ausente").click();
  await other.getByRole("button", SAVED).click();
  await expect(other.getByText("Chamada da aula 3 salva.", { exact: true })).toBeVisible();
  await context.close();

  await page.getByRole("button", SAVED).click();
  await expect(page.getByText(/^Outra pessoa mudou a presença de 1 aluno /)).toBeVisible();
  await page.getByRole("button", { name: `${ABSENTEE.name}: gravada como Ausente` }).click();
  await expect(presence(page, ABSENTEE, "Ausente")).toHaveAttribute("aria-pressed", "true");
  expect(attendance(3)).toBe([`${S.ALINE.name}:absent`, `${S.LONG_NAME.name}:present`, `${ABSENTEE.name}:absent`].join(","));
  // Conferido, o resto é salvo, e a falta continua.
  await page.getByRole("button", SAVED).click();
  await expect(page.getByText("Chamada da aula 3 salva.", { exact: true })).toBeVisible();
  expect(attendance(3)).toContain(`${ABSENTEE.name}:absent`);
});

test("a aprovação aparece em 'Escolas concluídas'; o gestor concede e revoga a manual (ESC-25 a ESC-27)", async ({ page }) => {
  await S.signIn(page, S.DORA);
  const lists: string[] = [];
  page.on("request", (request) => {
    if (/member_certifications_view/.test(request.url())) lists.push(request.url());
  });
  await page.goto(`/members?q=${encodeURIComponent(S.LEO.name)}`);
  const open = page.getByRole("button", { name: `Escolas de ${S.LEO.name}` });
  await expect(open).toBeVisible();
  expect(lists).toEqual([]);
  await open.click();
  const sheet = page.getByRole("dialog", { name: `Escolas de ${S.LEO.name}` });
  await expect(sheet.getByText(S.PRE, { exact: true })).toBeVisible();
  await expect(sheet.getByRole("link", { name: `Turma ${S.SMALL_CLASS}` })).toBeVisible();
  await expect(sheet.getByRole("button", { name: `Revogar certificação de ${S.PRE}` })).toHaveCount(0);

  await sheet.getByRole("button", { name: "Conceder certificação" }).click();
  const form = page.getByRole("dialog", { name: "Conceder certificação" });
  await form.getByLabel("Escola *").fill("E2E Escola");
  await page.getByRole("option", { name: /E2E Escola Antiga/ }).click();
  await form.getByLabel("Concluída em *").fill("2019-05-10");
  await form.getByLabel("Observação").fill("Antes do sistema");
  await form.getByRole("button", { name: "Conceder certificação" }).click();
  await expect(form).toHaveCount(0);
  await expect(sheet.getByText("Observação: Antes do sistema")).toBeVisible();

  await sheet.getByRole("button", { name: `Revogar certificação de ${S.OLD}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revogar certificação" }).click();
  await expect(sheet.getByText(S.OLD, { exact: true })).toHaveCount(0);
  await expect(sheet.getByText(S.PRE, { exact: true })).toBeVisible();
});

test("conceder dentro do cadastro não salva o cadastro nem o fecha", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/members?q=${encodeURIComponent(S.NOVO.name)}`);
  await page.getByRole("button", { name: `Editar ${S.NOVO.name}` }).click();
  const member = page.getByRole("dialog");
  await member.getByLabel("Observações").fill("Ainda não salvo");
  await member.getByRole("button", { name: "Conceder certificação" }).click();
  const form = page.getByRole("dialog", { name: "Conceder certificação" });
  await form.getByLabel("Escola *").fill("E2E Universidade");
  await page.getByRole("option", { name: S.UV }).click();
  await form.getByLabel("Concluída em *").fill("2020-01-15");
  await form.getByLabel("Concluída em *").press("Enter");
  await expect(form).toHaveCount(0);
  await expect(member.getByText(S.UV, { exact: true })).toBeVisible();
  await expect(member.getByLabel("Observações")).toHaveValue("Ainda não salvo");
  expect(sql(env, `SELECT coalesce(notes, '-') FROM public.members WHERE id = ${lit(S.memberId(S.NOVO))}`)).toBe("-");
});

test("o aluno vê as turmas dele no próprio cadastro e abre uma por 'Ver turma' (T10, T13)", async ({ page }) => {
  await S.signIn(page, S.ALINE);
  await page.getByRole("button", { name: /^(Editar|Ver) meus dados$/ }).click();
  const member = page.getByRole("dialog");
  await expect(member.getByRole("heading", { name: "Minhas turmas" })).toBeVisible();
  await expect(member.getByRole("button", { name: "Conceder certificação" })).toHaveCount(0);
  await member.getByRole("link", { name: `Ver turma ${S.OPEN_CLASS} de ${S.PRE}` }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Minhas presenças" })).toBeVisible();
});

test("o diretor edita as aulas, reabre e exclui a turma (ESC-09, ESC-22, ESC-23)", async ({ page }) => {
  await S.signIn(page, S.DORA);
  await page.goto(`/classes/${S.classId(env, NEW_CLASS)}?tab=class`);
  await page.getByRole("button", { name: "Editar aulas" }).click();
  const lessons = page.getByRole("dialog", { name: `Aulas da turma ${NEW_CLASS}` });
  await lessons.getByLabel("Título da aula 2").fill("Ressurreição");
  await lessons.getByLabel("Data da aula 2").fill(S.day(env, 8));
  await lessons.getByRole("button", { name: "Salvar aulas" }).click();
  await expect(lessons).toHaveCount(0);
  await expect(page.getByText("Ressurreição")).toBeVisible();

  await page.getByRole("button", { name: `Ações de ${NEW_CLASS}` }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir turma" }).click();
  await expect(page).toHaveURL(/\/classes$/);
  await expect(page.getByRole("link", { name: NEW_CLASS, exact: true })).toHaveCount(0);

  await page.goto(`/classes/${S.classId(env, S.SMALL_CLASS)}`);
  await page.getByRole("button", { name: `Ações de ${S.SMALL_CLASS}` }).click();
  await page.getByRole("menuitem", { name: "Reabrir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reabrir turma" }).click();
  await expect(page.getByText(/^Turma encerrada em /)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Matricular alunos" })).toBeVisible();
});

/** Nenhuma tabela passa da largura dela: a rolagem interna esconderia a última coluna. */
for (const width of [360, 768, 1024, 1100, 1280]) {
  test(`${width} px: sem rolagem horizontal da página, e a barra do lote fica à vista`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await S.signIn(page, S.DORA);
    const paths = ["/schools", `/schools/${S.schoolId(env, S.UV)}`, "/classes", `/classes/${S.classId(env, S.OPEN_CLASS)}`];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await S.expectNoHorizontalScroll(page);
      await S.expectTablesToFit(page);
    }
    await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance&lesson=3`);
    for (const option of ["Presente", "Ausente", "Reposição"]) {
      const box = await presence(page, S.LONG_NAME, option).boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      // O texto cabe no botão.
      expect(await presence(page, S.LONG_NAME, option).evaluate((button) => button.scrollWidth - button.clientWidth)).toBeLessThanOrEqual(0);
    }
    await S.expectNoHorizontalScroll(page);
    await S.expectTablesToFit(page);
    await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=students`);
    if (width < 1280) await page.getByRole("button", { name: "Selecionar", exact: true }).click();
    await page.getByRole("button", { name: /^Selecionar os \d+ em andamento$/ }).click();
    await expect(page.getByRole("button", { name: /^Aprovar \(/ })).toBeInViewport();
  });
}

test("360×800: a chamada abre com o primeiro aluno à vista, acima do rodapé", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await S.signIn(page, S.PAULO);
  await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance&lesson=1`);
  const first = await presence(page, S.ALINE, "Presente").boundingBox();
  const footer = await page.getByRole("region", { name: "Salvar a chamada" }).boundingBox();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect((first?.y ?? Infinity) + (first?.height ?? 0)).toBeLessThanOrEqual(footer?.y ?? 0);

  // A busca abre no botão, já com o foco; ficar na aula devolve o foco a quem pediu a troca.
  await page.getByRole("button", { name: "Buscar aluno" }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar aluno" })).toBeFocused();
  await presence(page, S.ALINE, "Ausente").click();
  const trigger = page.getByRole("button", { name: /Trocar aula$/ });
  await trigger.click();
  await page.getByRole("dialog").getByRole("button", { name: /^3/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Continuar editando" }).click();
  await expect(trigger).toBeFocused();
});

test("marcar um aluno para matricular não tira a lista do lugar no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await S.signIn(page, S.DORA);
  await page.goto(`/classes/${S.classId(env, S.EMPTY_CLASS)}?tab=students`);
  await page.getByRole("button", { name: "Matricular alunos" }).click();
  await page.getByLabel("Buscar pessoa pelo nome").fill("Escola");
  // A última linha da primeira página fica abaixo de quem será marcado, seja quem for o primeiro liberado.
  const options = page.getByRole("dialog").getByRole("checkbox", { name: / Escola / });
  await expect(options).toHaveCount(20);
  const free = page.getByRole("dialog").locator('[role="checkbox"]:not([disabled])').first();
  await free.scrollIntoViewIfNeeded();
  const before = await options.last().boundingBox();
  await free.click();
  await expect(page.getByRole("button", { name: "Matricular 1 aluno" })).toBeEnabled();
  expect(await options.last().boundingBox()).toEqual(before);
});

test("as telas não têm violação séria de acessibilidade, fora o contraste dos tokens do tema", async ({ page }) => {
  await S.signIn(page, S.DORA);
  for (const path of ["/schools", `/schools/${S.schoolId(env, S.PRE)}`, "/classes", `/classes/${S.classId(env, S.OPEN_CLASS)}`, `/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance`, `/classes/${S.classId(env, S.OPEN_CLASS)}?tab=attendance&view=grid`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { violations } = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path}: ${v.id}`)).toEqual([]);
  }
});

for (const [width, height] of [[320, 640], [360, 740], [768, 700]] as const) {
  test(`${width}×${height}: escolhendo alunos pelo teclado, o foco nunca fica atrás da barra do lote`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await S.signIn(page, S.DORA);
    await page.goto(`/classes/${S.classId(env, S.OPEN_CLASS)}?tab=students`);
    await page.getByRole("button", { name: "Selecionar", exact: true }).press("Enter");
    await page.getByRole("button", { name: /^Selecionar os \d+ em andamento$/ }).press("Enter");
    expect(await S.tabUntilBar(page, "Ações dos alunos selecionados")).toBeGreaterThan(10);
  });
}
