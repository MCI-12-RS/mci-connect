import { expect, type Page } from "@playwright/test";
import { startStub, stubToken } from "../supabase/tests/edge/turnstile-stub.mjs";
import { createAuthUser, deleteAuthUser, lit, sql, type E2EEnv } from "./exclusao-support";

// Massa e apoio dos testes da inscrição (INS.03). Tudo por SQL, com os gatilhos ligados; as datas são
// relativas a hoje. Só na stack local. O script do Turnstile é trocado por um widget falso, e a função local
// confere o token no provedor simulado (supabase/tests/edge/turnstile-stub.mjs).

const PREFIX = "e2e15003";
const PASSWORD = "QaInscricao#2027x";
const EMAIL_SUFFIX = ".ins03@teste.invalid";
const RECEIPT_PREFIX = "ZZPUB";
const uuid = (n: number) => `${PREFIX}-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** CPF válido e fictício, um por número. */
export function cpf(n: number): string {
  let digits = String(735000000 + n);
  for (const start of [10, 11]) {
    const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (start - index), 0);
    digits += String(((sum * 10) % 11) % 10);
  }
  return digits;
}

export const PASTOR = { id: uuid(1), name: "Plinio Inscrito Pastor" };
/** Membro com login e o cadastro completo; lidera a célula. */
export const RUTE = { id: uuid(2), name: "Rute Inscrita Prado", email: `rute${EMAIL_SUFFIX}`, cpf: cpf(1), birthDate: "1995-06-20", mobile: "51920530002" };
/** Sem data de nascimento no cadastro. */
export const EDU = { id: uuid(3), name: "Edu Inscrito Sousa", cpf: cpf(2) };
/** Cadastro completo, sem login. */
export const IVO = { id: uuid(6), name: "Ivo Inscrito Melo", cpf: cpf(4), birthDate: "1985-05-05" };
/** Excluído. */
export const ZECA = { id: uuid(4), name: "Zeca Inscrito Lima", cpf: cpf(3), birthDate: "1997-01-01" };
const CELL = uuid(5);

export const EVENT = { id: uuid(11), name: "E2E Encontro de Casais" };
export const CANCELLED_EVENT = { id: uuid(12), name: "E2E Evento Cancelado" };
export const MEN_EVENT = { id: uuid(13), name: "E2E Só Homens" };
const SCHOOL = uuid(20);
export const SCHOOL_NAME = "E2E Universidade da Vida";
export const APPROVAL_CLASS = { id: uuid(21), name: "E2E 2027.1" };
export const CLOSED_CLASS = { id: uuid(22), name: "E2E Fechada" };

export const eventPath = (event: { id: string }) => `/register/event/${event.id}`;
export const classPath = (target: { id: string }) => `/register/class/${target.id}`;

export async function cleanup(env: E2EEnv) {
  const accounts = sql(env, `SELECT id FROM auth.users WHERE email LIKE '%${EMAIL_SUFFIX}'`);
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE id::text LIKE '${PREFIX}%' OR registration_source_id::text LIKE '${PREFIX}%';
     CREATE TEMP TABLE regs ON COMMIT DROP AS SELECT id FROM public.registrations WHERE event_id::text LIKE '${PREFIX}%' OR class_id::text LIKE '${PREFIX}%';
     DELETE FROM public.events WHERE entity_id IN (SELECT id FROM gone UNION SELECT id FROM regs) OR entity_id::text LIKE '${PREFIX}%' OR actor_user_id::text = ANY (string_to_array(${lit(accounts)}, E'\\n'));
     DELETE FROM private.registration_sessions WHERE event_id::text LIKE '${PREFIX}%' OR class_id::text LIKE '${PREFIX}%';
     DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM regs);
     DELETE FROM private.receipt_counters WHERE prefix = '${RECEIPT_PREFIX}';
     DELETE FROM public.registrations WHERE id IN (SELECT id FROM regs);
     DELETE FROM public.registration_prices WHERE settings_id::text LIKE '${PREFIX}%';
     DELETE FROM public.registration_settings WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM public.church_events WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM public.school_enrollments WHERE class_id::text LIKE '${PREFIX}%';
     DELETE FROM public.school_classes WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM public.schools WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM public.cells WHERE id::text LIKE '${PREFIX}%';
     DELETE FROM private.cell_active_periods p WHERE NOT EXISTS (SELECT 1 FROM public.cells c WHERE c.id = p.cell_id);
     DELETE FROM public.members WHERE id IN (SELECT id FROM gone);
     DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
     COMMIT;
     DELETE FROM private.sign_in_throttle;`,
  );
  for (const id of accounts.split("\n").filter(Boolean)) await deleteAuthUser(env, id);
}

export async function seed(env: E2EEnv) {
  const auth = await createAuthUser(env, `rute${EMAIL_SUFFIX}`, PASSWORD);
  const role = "(SELECT id FROM public.roles WHERE name = 'Membro')";
  const inDays = (days: number) => `(public.sp_today() + ${days})`;
  sql(
    env,
    `BEGIN;
     INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp)
       VALUES ('${PASTOR.id}', ${lit(PASTOR.name)}, 'M', true, false, '51920530001');
     INSERT INTO public.members (id, name, gender, leader_id, has_leadership, mobile_whatsapp, email, cpf, birth_date, auth_user_id, role_id) VALUES
       ('${RUTE.id}', ${lit(RUTE.name)}, 'F', '${PASTOR.id}', true, '${RUTE.mobile}', 'rute${EMAIL_SUFFIX}', '${RUTE.cpf}', '${RUTE.birthDate}', '${auth}', ${role}),
       ('${EDU.id}', ${lit(EDU.name)}, 'M', '${PASTOR.id}', true, '51920530003', NULL, '${EDU.cpf}', NULL, NULL, ${role}),
       ('${IVO.id}', ${lit(IVO.name)}, 'M', '${PASTOR.id}', true, '51920530006', NULL, '${IVO.cpf}', '${IVO.birthDate}', NULL, ${role}),
       ('${ZECA.id}', ${lit(ZECA.name)}, 'M', '${PASTOR.id}', true, '51920530004', NULL, '${ZECA.cpf}', '${ZECA.birthDate}', NULL, ${role});
     UPDATE public.members SET deleted_at = now() WHERE id = '${ZECA.id}';
     INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, neighborhood, street)
       VALUES ('${CELL}', '${RUTE.id}', '${EDU.id}', '${EDU.id}', 'Evangelística', 'Quarta', '20:00', 'Centro', 'Rua Reservada');
     INSERT INTO public.church_events (id, title, description, starts_at, location, receipt_prefix) VALUES
       ('${EVENT.id}', ${lit(EVENT.name)}, ${lit("Um fim de semana para os casais da igreja. ".repeat(12).trim())}, now() + interval '30 days', 'Sítio da igreja', '${RECEIPT_PREFIX}'),
       ('${CANCELLED_EVENT.id}', ${lit(CANCELLED_EVENT.name)}, 'Descrição.', now() + interval '30 days', NULL, '${RECEIPT_PREFIX}'),
       ('${MEN_EVENT.id}', ${lit(MEN_EVENT.name)}, 'Descrição.', now() + interval '30 days', NULL, '${RECEIPT_PREFIX}');
     UPDATE public.church_events SET cancelled_at = now() WHERE id = '${CANCELLED_EVENT.id}';
     INSERT INTO public.schools (id, name, receipt_prefix, primary_color, secondary_color) VALUES ('${SCHOOL}', ${lit(SCHOOL_NAME)}, '${RECEIPT_PREFIX}', '#1d4ed8', '#f59e0b');
     INSERT INTO public.school_classes (id, school_id, name, start_date, end_date, meeting_day, meeting_time, location) VALUES
       ('${APPROVAL_CLASS.id}', '${SCHOOL}', ${lit(APPROVAL_CLASS.name)}, ${inDays(20)}, ${inDays(80)}, 'Quarta', '20:00', 'Sala 3'),
       ('${CLOSED_CLASS.id}', '${SCHOOL}', ${lit(CLOSED_CLASS.name)}, ${inDays(20)}, ${inDays(80)}, 'Quarta', '20:00', 'Sala 3');
     INSERT INTO public.registration_settings (id, class_id, event_id, is_open, enrollment_mode, accepts_guests, gender, capacity) VALUES
       ('${uuid(31)}', NULL, '${EVENT.id}', true, NULL, true, NULL, 50),
       ('${uuid(32)}', NULL, '${CANCELLED_EVENT.id}', true, NULL, true, NULL, NULL),
       ('${uuid(33)}', NULL, '${MEN_EVENT.id}', true, NULL, true, 'M', NULL),
       ('${uuid(34)}', '${APPROVAL_CLASS.id}', NULL, true, 'approval', true, NULL, NULL),
       ('${uuid(35)}', '${CLOSED_CLASS.id}', NULL, false, 'automatic', true, NULL, NULL);
     INSERT INTO public.registration_prices (settings_id, position, amount)
       SELECT id, 1, 0 FROM public.registration_settings WHERE id::text LIKE '${PREFIX}%';
     COMMIT;`,
  );
}

export const resetThrottle = (env: E2EEnv) => sql(env, "DELETE FROM private.sign_in_throttle;");

/** Sobe o provedor simulado; se outro já está na porta, usa o dele e não o encerra. */
export async function openStub(): Promise<() => Promise<void>> {
  try {
    const stub = await startStub();
    return async () => {
      await stub.stop();
    };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EADDRINUSE") return async () => {};
    throw error;
  }
}

/** O widget falso no lugar do script da Cloudflare; `accepted: false` faz o servidor recusar o token. */
export async function mockTurnstile(page: Page, { accepted = true } = {}) {
  await page.exposeFunction("e2eStubToken", (action: string) => stubToken(accepted ? { action } : { success: false }));
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile = {
        render: (container, options) => { window.e2eStubToken(options.action).then(options.callback); return "widget"; },
        remove: () => {},
      };`,
    }),
  );
}

/** As chamadas da inscrição sem login, na ordem, com a ação de cada uma. */
export function recordActions(page: Page): string[] {
  const actions: string[] = [];
  page.on("request", (request) => {
    if (!request.url().endsWith("/functions/v1/registration-public") || request.method() !== "POST") return;
    const body: unknown = request.postDataJSON();
    if (typeof body === "object" && body !== null && "action" in body) actions.push(String(body.action));
  });
  return actions;
}

export const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

export async function identify(page: Page, person: { cpf: string; birthDate: string }) {
  await page.getByLabel("CPF").fill(person.cpf);
  await page.getByLabel("Data de nascimento").fill(person.birthDate);
  await page.getByRole("button", { name: "Continuar" }).click();
}

export async function fillFirstTime(page: Page, { name, mobile }: { name: string; mobile: string }) {
  await expect(heading(page, "Seus dados")).toBeVisible();
  await page.getByLabel("Nome completo *").fill(name);
  await page.getByText("Feminino").click();
  await page.getByLabel("Celular *").fill(mobile);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(heading(page, "Revisão")).toBeVisible();
}

export async function acceptAndConfirm(page: Page) {
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();
}

/** Preenche o login já aberto (com ou sem `?next=`). */
export async function fillLogin(page: Page) {
  await page.getByLabel("Identificação").fill(`rute${EMAIL_SUFFIX}`);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
}

export async function signIn(page: Page) {
  await page.goto("/login");
  await fillLogin(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("menu-loading")).toHaveCount(0);
}

/**
 * WCAG 2.4.11: percorre o passo com Tab, do título até o botão do rodapé, e de volta, e confere que o campo em
 * foco e as mensagens dele nunca ficam sob o rodapé fixo nem fora da janela. Devolve quantos campos viu.
 */
export async function expectFocusAboveFooter(page: Page): Promise<number> {
  const seen = new Set<string>();
  const measure = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const field = document.activeElement;
      const footer = document.querySelector("[data-testid=flow-footer]");
      const main = document.querySelector("main");
      if (!field || !footer) throw new Error("sem rodapé");
      if (footer.contains(field)) return "footer" as const;
      if (field === document.querySelector("h1") || !main?.contains(field)) return "start" as const;
      const ids = (field.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
      const bottoms = [field, ...ids.map((id) => document.getElementById(id))].map((element) => element?.getBoundingClientRect().bottom ?? 0);
      return {
        name: field.id || field.getAttribute("aria-label") || (field.textContent ?? ""),
        top: field.getBoundingClientRect().top,
        bottom: Math.max(...bottoms),
        limit: footer.getBoundingClientRect().top,
      };
    });
  const walk = async (key: string, end: "footer" | "start") => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press(key);
      const at = await measure();
      if (at === end) return;
      if (typeof at === "string") continue;
      expect(at.top, `${at.name}: topo`).toBeGreaterThanOrEqual(0);
      expect(at.bottom, `${at.name}: sob o rodapé`).toBeLessThanOrEqual(at.limit);
      seen.add(at.name);
    }
    throw new Error(`${key}: não chegou ao fim do passo`);
  };
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("h1")?.focus();
  });
  await walk("Tab", "footer");
  await walk("Shift+Tab", "start");
  return seen.size;
}

/** O campo em foco agora, com a mensagem de erro dele, está inteiro acima do rodapé (que acabou de crescer). */
export async function expectFocusedFieldClear(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const field = document.activeElement;
        const footer = document.querySelector("[data-testid=flow-footer]");
        const error = document.getElementById(`${field?.id}-error`);
        if (!field || !footer || !error) return "sem campo com erro em foco";
        const hidden = error.getBoundingClientRect().bottom - footer.getBoundingClientRect().top;
        return field.getBoundingClientRect().top >= 0 && hidden <= 0 ? "livre" : `coberto: ${hidden}`;
      }),
    )
    .toBe("livre");
}

/** As telas em que o foco é conferido: o celular de referência e o menor suportado. */
export const SMALL_SCREENS = [
  { width: 360, height: 800 },
  { width: 320, height: 640 },
];
