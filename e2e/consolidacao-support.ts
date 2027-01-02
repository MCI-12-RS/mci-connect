import { expect, type Page } from "@playwright/test";
import { createAuthUser, deleteAuthUser, lit, rpcsAs, sql, type E2EEnv } from "./exclusao-support";

// Massa dos testes de Em Consolidação (INS.03, T19 e T20). As pessoas entram por SQL, com os gatilhos; a
// escola, a turma e a matrícula, pelas RPCs, como a Carmen (Administrador). Só roda na stack local.

const PREFIX = "e2e5c0c0";
const PASSWORD = "QaConsol#2027x";
const EMAIL_SUFFIX = ".ins03c@teste.invalid";

export interface Person {
  n: number;
  name: string;
  gender: "M" | "F";
  role?: string;
  login?: boolean;
  /** Em Consolidação: como o cadastro nasceu. */
  source?: "class_registration" | "event_registration";
  mobile?: string;
}

export const CARMEN: Person = { n: 1, name: "Carmen Consola Dias", gender: "F", role: "Administrador", login: true };
export const GIL: Person = { n: 2, name: "Gil Consola Souza", gender: "M", login: true };
/** Com a matrícula em andamento: não pode ser excluída, e conclui com a turma. */
export const ANA: Person = { n: 3, name: "Ana Consola Duarte", gender: "F", source: "class_registration", mobile: "51987650003" };
export const BETO: Person = {
  n: 4,
  name: "Beto Consola do Nascimento Vasconcelos de Albuquerque",
  gender: "M",
  source: "event_registration",
  mobile: "51987650004",
};
const PEOPLE: Person[] = [CARMEN, GIL, ANA, BETO];

export const SCHOOL = "E2E Consolidação";
export const CLASS = "E2E Consolidação 2027.1";

export const memberId = (person: Person) => `${PREFIX}-0001-0000-0000-${String(person.n).padStart(12, "0")}`;
const emailOf = (person: Person) => `p${person.n}${EMAIL_SUFFIX}`;
const classId = (env: E2EEnv) => sql(env, `SELECT id FROM public.school_classes WHERE name = ${lit(CLASS)}`);

export async function cleanup(env: E2EEnv) {
  // A conta que a conclusão cria tem o id do próprio membro (e o e-mail técnico).
  const accounts = sql(env, `SELECT id FROM auth.users WHERE email LIKE '%${EMAIL_SUFFIX}' OR id::text LIKE '${PREFIX}%'`);
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     CREATE TEMP TABLE doomed ON COMMIT DROP AS SELECT id FROM public.schools WHERE name = ${lit(SCHOOL)};
     CREATE TEMP TABLE doomed_classes ON COMMIT DROP AS SELECT id FROM public.school_classes WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.events WHERE entity_id IN (SELECT id FROM public.members WHERE id::text LIKE '${PREFIX}%'
        UNION ALL SELECT id FROM doomed UNION ALL SELECT id FROM doomed_classes)
        OR entity_id IN (SELECT id FROM public.school_enrollments WHERE class_id IN (SELECT id FROM doomed_classes))
        OR entity_id IN (SELECT id FROM public.member_certifications WHERE school_id IN (SELECT id FROM doomed))
        OR actor_user_id IN (SELECT id FROM auth.users WHERE email LIKE '%${EMAIL_SUFFIX}');
     DELETE FROM public.member_certifications WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.school_enrollments WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_class_teachers WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_class_lessons WHERE class_id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_classes WHERE id IN (SELECT id FROM doomed_classes);
     DELETE FROM public.school_lessons WHERE school_id IN (SELECT id FROM doomed);
     DELETE FROM public.schools WHERE id IN (SELECT id FROM doomed);
     DELETE FROM public.members WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
     COMMIT;
     DELETE FROM private.sign_in_throttle;`,
  );
  for (const id of accounts.split("\n").filter(Boolean)) await deleteAuthUser(env, id);
}

export const resetThrottle = (env: E2EEnv) => sql(env, "DELETE FROM private.sign_in_throttle;");

export async function seed(env: E2EEnv) {
  let carmenAuth = "";
  for (const person of PEOPLE.filter((one) => !one.source)) {
    const auth = person.login ? await createAuthUser(env, emailOf(person), PASSWORD) : null;
    if (person === CARMEN) carmenAuth = auth ?? "";
    sql(
      env,
      `INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, leader_id, auth_user_id, role_id, email)
       VALUES (${lit(memberId(person))}, ${lit(person.name)}, ${lit(person.gender)}, ${person === CARMEN}, ${person !== CARMEN},
               ${person === CARMEN ? "NULL" : lit(memberId(CARMEN))}, ${auth ? lit(auth) : "NULL"},
               (SELECT id FROM public.roles WHERE name = ${lit(person.role ?? "Membro")}), ${lit(emailOf(person))});`,
    );
  }
  rpcsAs(env, carmenAuth, [`public.save_school(NULL, ${lit(SCHOOL)}, NULL, NULL, NULL, ARRAY['Aula']::text[], '{}')`]);
  const school = sql(env, `SELECT id FROM public.schools WHERE name = ${lit(SCHOOL)}`);
  rpcsAs(env, carmenAuth, [
    `public.save_school_class(NULL, ${lit(school)}, ${lit(CLASS)}, public.sp_today(), public.sp_today() + 30, NULL, NULL, NULL, NULL,
       ARRAY[${lit(memberId(CARMEN))}]::uuid[])`,
  ]);
  const schoolClass = classId(env);
  for (const person of PEOPLE.filter((one) => one.source)) {
    // O evento de origem do Beto já não existe: a tela mostra só a origem.
    const origin = person.source === "class_registration" ? lit(schoolClass) : "gen_random_uuid()";
    sql(
      env,
      `INSERT INTO public.members (id, name, gender, mobile_whatsapp, is_pastor, has_leadership, in_consolidation, registration_source, registration_source_id)
       VALUES (${lit(memberId(person))}, ${lit(person.name)}, ${lit(person.gender)}, ${lit(person.mobile ?? "")}, false, false, true,
               ${lit(person.source ?? "")}, ${origin});`,
    );
  }
  rpcsAs(env, carmenAuth, [`public.enroll_members(${lit(schoolClass)}, ARRAY[${lit(memberId(ANA))}]::uuid[])`]);
}

export async function signIn(page: Page, person: Person) {
  await page.goto("/login");
  await page.getByLabel("Identificação").fill(emailOf(person));
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("menu-loading")).toHaveCount(0);
}
