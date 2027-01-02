import { expect, type Page } from "@playwright/test";
import { createAuthUser, deleteAuthUser, lit, rpcsAs, sql, type E2EEnv } from "./exclusao-support";
import { PNG_BUCKET } from "./image-fixture";

// Massa e apoio dos testes de Eventos (INS.03). As pessoas entram por SQL; os eventos e as inscrições, pelas
// RPCs, como o Gil (Criador de eventos). As datas são relativas a hoje. Só roda na stack local.

/** O começo do id de toda pessoa da massa: o que elas criaram (`created_by`) também se acha por ele. */
export const PREFIX = "e2e1e003";
const PASSWORD = "QaEventos#2027x";
const EMAIL_SUFFIX = ".ins03@teste.invalid";

export interface Person {
  n: number;
  name: string;
  role: string;
}

export const GIL: Person = { n: 1, name: "Gil Evento Prado", role: "Criador de eventos" };
/** Só "Gerenciar Eventos". */
export const MARA: Person = { n: 2, name: "Mara Evento Dias", role: "Gerenciador de eventos" };
export const CAIO: Person = { n: 3, name: "Caio Evento Reis", role: "Membro" };
const PEOPLE = [GIL, MARA, CAIO];

/** Com uma inscrição gratuita, do Caio. */
export const OPEN_EVENT = "E2E Conferência";
/** Já começou: vem de uma alteração direta das datas. */
export const STARTED_EVENT = "E2E Vigília";

const memberId = (person: Person) => `${PREFIX}-0001-0000-0000-${String(person.n).padStart(12, "0")}`;
const emailOf = (person: Person) => `p${person.n}${EMAIL_SUFFIX}`;

export const eventId = (env: E2EEnv, title: string) =>
  sql(env, `SELECT id FROM public.church_events WHERE title = ${lit(title)} AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`);

/** A data de hoje, em Brasília, mais `days`, em "aaaa-mm-dd". */
export const day = (env: E2EEnv, days: number) => sql(env, `SELECT public.sp_today() + ${days}`);

export const resetThrottle = (env: E2EEnv) => sql(env, "DELETE FROM private.sign_in_throttle;");

export async function cleanup(env: E2EEnv) {
  const accounts = sql(env, `SELECT id FROM auth.users WHERE email LIKE '%${EMAIL_SUFFIX}'`);
  // Os arquivos saem pela API do Storage, que não aceita o DELETE direto na tabela.
  const images = sql(env, `SELECT path FROM private.uploaded_images WHERE uploaded_by::text LIKE '${PREFIX}%'`).split("\n").filter(Boolean);
  if (images.length > 0) {
    const response = await fetch(`${env.apiUrl}/storage/v1/object/${PNG_BUCKET}`, {
      method: "DELETE",
      headers: { apikey: env.serviceRoleKey, Authorization: `Bearer ${env.serviceRoleKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: images }),
    });
    expect(response.ok, "limpeza das imagens do teste").toBe(true);
  }
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     CREATE TEMP TABLE doomed ON COMMIT DROP AS SELECT id FROM public.church_events WHERE created_by::text LIKE '${PREFIX}%';
     CREATE TEMP TABLE doomed_settings ON COMMIT DROP AS SELECT id FROM public.registration_settings WHERE event_id IN (SELECT id FROM doomed);
     DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM public.registrations WHERE event_id IN (SELECT id FROM doomed));
     DELETE FROM public.registrations WHERE event_id IN (SELECT id FROM doomed);
     DELETE FROM public.registration_prices WHERE settings_id IN (SELECT id FROM doomed_settings);
     DELETE FROM public.registration_settings WHERE id IN (SELECT id FROM doomed_settings);
     DELETE FROM public.church_events WHERE id IN (SELECT id FROM doomed);
     DELETE FROM private.uploaded_images WHERE uploaded_by::text LIKE '${PREFIX}%';
     DELETE FROM public.members WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM private.member_hierarchy WHERE member_id::text LIKE '${PREFIX}%';
     COMMIT;
     DELETE FROM private.sign_in_throttle;`,
  );
  for (const id of accounts.split("\n").filter(Boolean)) await deleteAuthUser(env, id);
}

export async function seed(env: E2EEnv) {
  const auth = new Map<Person, string>();
  for (const person of PEOPLE) {
    auth.set(person, await createAuthUser(env, emailOf(person), PASSWORD));
    sql(
      env,
      `INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, leader_id, auth_user_id, role_id, email, birth_date, cpf)
       VALUES (${lit(memberId(person))}, ${lit(person.name)}, 'M', ${person === GIL}, ${person !== GIL},
               ${person === GIL ? "NULL" : lit(memberId(GIL))}, ${lit(auth.get(person) ?? "")},
               (SELECT id FROM public.roles WHERE name = ${lit(person.role)}), ${lit(emailOf(person))}, '1990-05-10',
               ${person === CAIO ? lit("52998224725") : "NULL"});`,
    );
  }
  const free = `'{"is_open": true, "accepts_guests": true, "prices": [{"amount": 0, "until": null}]}'::jsonb`;
  const save = (title: string) =>
    `public.save_church_event(NULL, ${lit(title)}, ${lit("Três noites de celebração, com louvor e palavra. ".repeat(12).trim())},
       (public.sp_today() + 30) + time '19:00', NULL, 'Templo principal', NULL, NULL, ${free})`;
  rpcsAs(env, auth.get(GIL) ?? "", [save(OPEN_EVENT), save(STARTED_EVENT)]);
  sql(
    env,
    `UPDATE public.church_events SET starts_at = date_trunc('minute', now()) - interval '1 hour', ends_at = date_trunc('minute', now()) + interval '5 hours' WHERE id = ${lit(eventId(env, STARTED_EVENT))};`,
  );
  rpcsAs(env, auth.get(CAIO) ?? "", [`public.registration_submit(gen_random_uuid(), 'event', ${lit(eventId(env, OPEN_EVENT))}, 'self')`]);
}

export async function signIn(page: Page, person: Person) {
  await page.goto("/login");
  await page.getByLabel("Identificação").fill(emailOf(person));
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("menu-loading")).toHaveCount(0);
}
