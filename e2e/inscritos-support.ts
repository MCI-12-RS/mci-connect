import * as S from "./escolas-support";
import { createAuthUser, lit, rpcsAs, sql, type E2EEnv } from "./exclusao-support";
import { cpf } from "./inscricao-support";

// Os inscritos de uma turma (INS.03, T17) sobre a massa de Escolas: pessoas com o cadastro completo e as
// inscrições por SQL, que é o único jeito de ter uma paga enquanto o pagamento não existe.

/** A turma com aprovação manual: a Dora gerencia, o Paulo dá aula, e o Leo é aluno por matrícula direta. */
export const CLASS = S.SMALL_CLASS;
export const CAPACITY = 25;
export const RECEIPT = "ZZINS-2027-000123";

interface Registrant extends S.Person {
  cpf: string;
}
const person = (n: number, name: string, gender: "M" | "F"): Registrant => ({ n, name, gender, cpf: cpf(200 + n) });

/** Aguardam aprovação; a inscrição da Célia informa o ministério e a célula do Leo. */
export const BRUNO = person(40, "Bruno Inscrito Alves", "M");
export const CELIA = person(41, "Celia Inscrita Borges", "F");
/** Ficou inativo depois de inscrito: não pode ser matriculado. */
export const DAVI = person(42, "Davi Inscrito Castro", "M");
/** Paga e confirmada, com a matrícula pendente. */
export const ELIS = person(43, "Elis Inscrita Dias", "F");
/** Ainda não pagou. */
export const FABIO = person(44, "Fabio Inscrito do Nascimento Vasconcelos de Albuquerque", "M");
/** Com o cadastro completo e sem inscrição. */
export const GABI = person(45, "Gabi Inscrita Esteves", "F");
/** Administradora: a única da massa que vê o CPF. */
export const ADA = { n: 46, name: "Ada Administradora Nunes" };
const PEOPLE = [BRUNO, CELIA, DAVI, ELIS, FABIO, GABI];

const CELL = "e2e5c002-0005-4000-8000-000000000001";

export async function cleanup(env: E2EEnv) {
  sql(
    env,
    `BEGIN;
     SET LOCAL session_replication_role = replica;
     DELETE FROM public.cells WHERE id = '${CELL}';
     DELETE FROM private.cell_active_periods WHERE cell_id = '${CELL}';
     COMMIT;`,
  );
  await S.cleanup(env);
}

export async function seed(env: E2EEnv) {
  await S.seed(env);
  const ada = await createAuthUser(env, S.emailOf(ADA), S.PASSWORD);
  const dora = lit(S.memberId(S.DORA));
  const leo = lit(S.memberId(S.LEO));
  const target = lit(S.classId(env, CLASS));
  const registration = (who: Registrant, columns: string, values: string) =>
    `INSERT INTO public.registrations (id, class_id, member_id, channel, registered_by, ${columns})
       VALUES (gen_random_uuid(), ${target}, ${lit(S.memberId(who))}, 'staff', ${dora}, ${values});`;
  sql(
    env,
    `BEGIN;
     ${PEOPLE.map(
       (who) =>
         `INSERT INTO public.members (id, name, gender, has_leadership, leader_id, role_id, email, cpf, birth_date)
            VALUES (${lit(S.memberId(who))}, ${lit(who.name)}, '${who.gender}', true, ${dora},
                    (SELECT id FROM public.roles WHERE name = 'Membro'), ${lit(`p${who.n}.ins@teste.invalid`)}, '${who.cpf}', '1990-05-10');`,
     ).join("\n")}
     INSERT INTO public.members (id, name, gender, has_leadership, leader_id, role_id, email, auth_user_id)
       VALUES (${lit(S.memberId(ADA))}, ${lit(ADA.name)}, 'F', true, ${dora}, (SELECT id FROM public.roles WHERE is_system), ${lit(S.emailOf(ADA))}, ${lit(ada)});
     INSERT INTO public.cells (id, leader_id, timothy_id, host_id, type, meeting_day, meeting_time, neighborhood)
       VALUES ('${CELL}', ${leo}, ${lit(S.memberId(S.NOVO))}, ${lit(S.memberId(S.NOVO))}, 'Evangelística', 'Quarta', '20:00', 'Centro');
     UPDATE public.school_classes SET start_date = public.sp_today() + 10 WHERE id = ${target};
     WITH settings AS (
       INSERT INTO public.registration_settings (class_id, is_open, enrollment_mode, accepts_guests, capacity)
         VALUES (${target}, true, 'approval', true, ${CAPACITY}) RETURNING id
     ) INSERT INTO public.registration_prices (settings_id, position, amount) SELECT id, 1, 0 FROM settings;
     ${registration(BRUNO, "status, amount, confirmed_at, enrollment_step", "'confirmed', 0, now(), 'awaiting_approval'")}
     ${registration(CELIA, "status, amount, confirmed_at, enrollment_step, ministry_g12_id, cell_id", `'confirmed', 0, now(), 'awaiting_approval', ${leo}, '${CELL}'`)}
     ${registration(DAVI, "status, amount, confirmed_at, enrollment_step", "'confirmed', 0, now(), 'awaiting_approval'")}
     ${registration(ELIS, "status, amount, confirmed_at, enrollment_step, step_reason", "'confirmed', 120, now(), 'pending', 'Este membro já está cursando esta escola (turma 2026.2).'")}
     ${registration(FABIO, "status, amount, expires_at", "'pending_payment', 120, now() + interval '1 day'")}
     INSERT INTO public.receipts (registration_id, number, amount, method)
       SELECT id, '${RECEIPT}', 120, 'pix' FROM public.registrations WHERE class_id = ${target} AND member_id = ${lit(S.memberId(ELIS))};
     UPDATE public.members SET is_active = false WHERE id = ${lit(S.memberId(DAVI))};
     COMMIT;`,
  );
}

/** As colunas da inscrição de uma pessoa na turma, separadas por "|". */
export const registrationOf = (env: E2EEnv, name: string, columns: string) =>
  sql(
    env,
    `SELECT ${columns} FROM public.registrations r JOIN public.members m ON m.id = r.member_id
      WHERE r.class_id = ${lit(S.classId(env, CLASS))} AND m.name = ${lit(name)} ORDER BY r.created_at DESC LIMIT 1`,
  );

/** Muda a situação do aluno como a Dora, pela RPC. */
export function setStudentStatus(env: E2EEnv, who: Registrant, status: "approved" | "in_progress") {
  const dora = sql(env, `SELECT auth_user_id FROM public.members WHERE id = ${lit(S.memberId(S.DORA))}`);
  const enrollment = registrationOf(env, who.name, "r.enrollment_id");
  rpcsAs(env, dora, [`public.set_enrollment_status(${lit(S.classId(env, CLASS))}, ARRAY[${lit(enrollment)}]::uuid[], ${lit(status)})`]);
}
