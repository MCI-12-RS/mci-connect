import { expect, type Page } from "@playwright/test";
import { createAuthUser, deleteAuthUser, lit, rpcsAs, sql, type E2EEnv } from "./exclusao-support";

// Massa e apoio dos testes de Escolas e Turmas (ESC.02). As pessoas entram por SQL, com os gatilhos; as
// escolas, as turmas, as matrículas e as chamadas, pelas RPCs, como a Dora (Diretor de escolas). As
// datas são relativas a hoje. Só roda na stack local (ver e2e/exclusao-support.ts).

/** O começo do id de toda pessoa da massa: o que elas criaram (`created_by`) também se acha por ele. */
const PREFIX = "e2e5c002";
export const PASSWORD = "QaEscolas#2027x";
const EMAIL_SUFFIX = ".esc02@teste.invalid";

export interface Person {
  n: number;
  name: string;
  gender: "M" | "F";
  /** O nome da função semeada; sem ela, Membro. */
  role?: string;
  login?: boolean;
}

export const DORA: Person = { n: 1, name: "Dora Escola Prado", gender: "F", role: "Diretor de escolas", login: true };
export const PAULO: Person = { n: 2, name: "Paulo Escola Ramos", gender: "M", role: "Professor", login: true };
export const ALINE: Person = { n: 3, name: "Aline Escola Moraes", gender: "F", login: true };
export const LEO: Person = { n: 4, name: "Leo Escola Nunes", gender: "M" };
/** Ativo e fora das turmas: o aluno novo. */
export const NOVO: Person = { n: 5, name: "Novo Escola Batista", gender: "M" };
export const LONG_NAME: Person = { n: 6, name: "Maria Aparecida Escola do Nascimento Vasconcelos de Albuquerque", gender: "F" };
/** Mais de 15 alunos, para a busca local aparecer. */
export const CROWD: Person[] = Array.from({ length: 16 }, (_, index) => ({
  n: 10 + index,
  name: `Turma Escola ${String.fromCharCode(65 + index)}${String.fromCharCode(97 + index)}`,
  gender: index % 2 === 0 ? "M" : "F",
}));
const PEOPLE: Person[] = [DORA, PAULO, ALINE, LEO, NOVO, LONG_NAME, ...CROWD];

export const PRE = "E2E Pré-Encontro";
export const UV = "E2E Universidade da Vida";
export const OLD = "E2E Escola Antiga";
/** Aberta, com alunos e chamada na primeira aula. */
export const OPEN_CLASS = "E2E 2027.1";
/** Aberta, com um aluno só. */
export const SMALL_CLASS = "E2E Pequena";
/** Aberta e sem alunos. */
export const EMPTY_CLASS = "E2E Vazia";

export const memberId = (person: Pick<Person, "n">) => `${PREFIX}-0001-0000-0000-${String(person.n).padStart(12, "0")}`;
export const emailOf = (person: Pick<Person, "n">) => `p${person.n}${EMAIL_SUFFIX}`;

export const schoolId = (env: E2EEnv, name: string) => sql(env, `SELECT id FROM public.schools WHERE name = ${lit(name)} AND deleted_at IS NULL`);
export const classId = (env: E2EEnv, name: string) =>
  sql(env, `SELECT id FROM public.school_classes WHERE name = ${lit(name)} AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`);

/** A data de hoje, em Brasília, mais `days`, em "aaaa-mm-dd". */
export const day = (env: E2EEnv, days: number) => sql(env, `SELECT public.sp_today() + ${days}`);

export async function cleanup(env: E2EEnv) {
  const accounts = sql(env, `SELECT id FROM auth.users WHERE email LIKE '%${EMAIL_SUFFIX}'`);
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     CREATE TEMP TABLE doomed ON COMMIT DROP AS SELECT id FROM public.schools WHERE created_by::text LIKE '${PREFIX}%';
     CREATE TEMP TABLE doomed_classes ON COMMIT DROP AS SELECT id FROM public.school_classes WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.school_attendance WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.member_certifications WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.school_enrollments WHERE class_id IN (SELECT id FROM doomed_classes);
     CREATE TEMP TABLE doomed_settings ON COMMIT DROP AS SELECT id FROM public.registration_settings WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM public.registrations WHERE class_id IN (SELECT id FROM doomed_classes));
     DELETE FROM public.registrations WHERE class_id IN (SELECT id FROM doomed_classes);
     CREATE TEMP TABLE doomed_members ON COMMIT DROP AS
       SELECT id FROM public.members WHERE registration_source_id IN (SELECT id FROM doomed_classes) OR id::text LIKE '${PREFIX}%';
     DELETE FROM public.registration_prices WHERE settings_id IN (SELECT id FROM doomed_settings);
     DELETE FROM public.registration_settings WHERE id IN (SELECT id FROM doomed_settings);
     DELETE FROM public.school_class_teachers WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_class_lessons WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_classes WHERE id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_prerequisites WHERE school_id IN (SELECT id FROM doomed) OR required_school_id IN (SELECT id FROM doomed);
     DELETE FROM public.school_lessons WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.schools WHERE id IN (SELECT id FROM doomed);
     DELETE FROM public.members WHERE id IN (SELECT id FROM doomed_members);
     DELETE FROM private.member_hierarchy WHERE member_id IN (SELECT id FROM doomed_members);
     COMMIT;
     DELETE FROM private.sign_in_throttle;`,
  );
  for (const id of accounts.split("\n").filter(Boolean)) await deleteAuthUser(env, id);
}

export const resetThrottle = (env: E2EEnv) => sql(env, "DELETE FROM private.sign_in_throttle;");

const textArray = (values: readonly string[]) => `ARRAY[${values.map(lit).join(", ")}]::text[]`;
const uuidArray = (values: readonly string[]) => `ARRAY[${values.map(lit).join(", ")}]::uuid[]`;

export async function seed(env: E2EEnv) {
  let doraAuth = "";
  for (const person of PEOPLE) {
    const auth = person.login ? await createAuthUser(env, emailOf(person), PASSWORD) : null;
    if (person === DORA) doraAuth = auth ?? "";
    sql(
      env,
      `INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, leader_id, auth_user_id, role_id, email)
       VALUES (${lit(memberId(person))}, ${lit(person.name)}, ${lit(person.gender)}, ${person === DORA}, ${person !== DORA},
               ${person === DORA ? "NULL" : lit(memberId(DORA))}, ${auth ? lit(auth) : "NULL"},
               (SELECT id FROM public.roles WHERE name = ${lit(person.role ?? "Membro")}), ${lit(emailOf(person))});`,
    );
  }
  const asDora = (...calls: string[]) => rpcsAs(env, doraAuth, calls);

  asDora(
    `public.save_school(NULL, ${lit(PRE)}, 'Preparação para o Encontro.', NULL, NULL, ${textArray(["Boas-vindas", "Quem é Jesus", ""])}, '{}')`,
    `public.save_school(NULL, ${lit(OLD)}, NULL, NULL, NULL, ${textArray([""])}, '{}')`,
  );
  asDora(
    `public.save_school(NULL, ${lit(UV)}, ${lit("Dez semanas de estudo para quem já passou pelo Encontro, com encontros às quartas e um retiro no fim.")},
       '#1D4ED8', '#F59E0B', ${textArray(["Salvação", "Oração", "A Bíblia", ""])}, ${uuidArray([schoolId(env, PRE)])})`,
    `public.set_school_active(${lit(schoolId(env, OLD))}, false)`,
  );
  const newClass = (school: string, name: string, teachers: Person[]) =>
    `public.save_school_class(NULL, ${lit(schoolId(env, school))}, ${lit(name)}, public.sp_today() - 14, public.sp_today() + 60, 'Quarta', '20:00',
       'Sala 3 da igreja', ${lit("Livro do aluno\nhttps://exemplo.invalid/livro")}, ${uuidArray(teachers.map(memberId))})`;
  asDora(newClass(PRE, OPEN_CLASS, [PAULO]), newClass(PRE, SMALL_CLASS, [PAULO, DORA]), newClass(PRE, EMPTY_CLASS, [DORA]));

  const open = classId(env, OPEN_CLASS);
  const small = classId(env, SMALL_CLASS);
  asDora(
    `public.enroll_members(${lit(open)}, ${uuidArray([ALINE, LONG_NAME, ...CROWD].map(memberId))})`,
    `public.enroll_members(${lit(small)}, ${uuidArray([memberId(LEO)])})`,
  );
  const lessons = sql(env, `SELECT id FROM public.school_class_lessons WHERE class_id = ${lit(open)} ORDER BY position`).split("\n");
  asDora(
    `public.save_class_lessons(${lit(open)}, jsonb_build_array(
       jsonb_build_object('id', ${lit(lessons[0] ?? "")}, 'title', 'Boas-vindas', 'lesson_date', public.sp_today() - 7),
       jsonb_build_object('id', ${lit(lessons[1] ?? "")}, 'title', 'Quem é Jesus', 'lesson_date', public.sp_today() + 7),
       jsonb_build_object('id', ${lit(lessons[2] ?? "")}, 'title', NULL, 'lesson_date', NULL)))`,
  );
  const enrollment = (person: Person) =>
    sql(env, `SELECT id FROM public.school_enrollments WHERE class_id = ${lit(open)} AND member_id = ${lit(memberId(person))}`);
  asDora(
    `public.save_attendance(${lit(lessons[0] ?? "")}, jsonb_build_array(
       jsonb_build_object('enrollment_id', ${lit(enrollment(ALINE))}, 'status', 'absent', 'justification', 'Viagem de trabalho'),
       jsonb_build_object('enrollment_id', ${lit(enrollment(CROWD[0] ?? ALINE))}, 'status', 'present')))`,
  );
}

export async function signIn(page: Page, person: Pick<Person, "n">) {
  await page.goto("/login");
  await page.getByLabel("Identificação").fill(emailOf(person));
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("menu-loading")).toHaveCount(0);
}

/** Nada passa da largura da tela. */
export async function expectNoHorizontalScroll(page: Page) {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scroll).toBeLessThanOrEqual(client ?? 0);
}

/** As tabelas cabem na largura delas, sem coluna cortada. */
export const expectTablesToFit = async (page: Page) =>
  expect(await page.locator("table").evaluateAll((tables) => tables.map((table) => table.scrollWidth - (table.parentElement?.clientWidth ?? 0)).filter((extra) => extra > 0))).toEqual([]);

/** Com Tab, do foco atual até a barra fixa: nenhum controle fica atrás dela (WCAG 2.4.11). Devolve quantos passaram. */
export async function tabUntilBar(page: Page, barName: string): Promise<number> {
  const bar = page.getByRole("region", { name: barName });
  await expect(bar).toBeVisible();
  for (let count = 0; count < 120; count += 1) {
    await page.keyboard.press("Tab");
    const step = await bar.evaluate(async (element) => {
      // O navegador rola, e só então a tela corrige.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const active = document.activeElement;
      if (!active || element.contains(active)) return null;
      return { name: active.getAttribute("aria-label") ?? active.textContent, over: active.getBoundingClientRect().bottom - element.getBoundingClientRect().top };
    });
    if (!step) return count;
    expect(step.over, `"${step.name}" atrás da barra`).toBeLessThanOrEqual(0);
  }
  throw new Error("o Tab não chegou à barra");
}
