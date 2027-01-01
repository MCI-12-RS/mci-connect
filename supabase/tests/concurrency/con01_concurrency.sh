#!/usr/bin/env bash
# CON.01: corridas das RPCs da consolidação, com duas conexões reais.
# Spec: docs/specs/escolas-e-eventos.md (repositório apps-mci), GER-07, DT-EE-12 e DT-EE-13.
#
# Em cada cenário a sessão A chama a RPC e segura a transação com pg_sleep; a B começa 1 s depois. Conferem-se
# o resultado das duas, se a B esperou e o estado final.
#
# Usa só dados fictícios, apagados no fim. Banco local, nunca o remoto:
#   PSQL="docker exec -i supabase_db_<projeto> psql -U postgres" supabase/tests/concurrency/con01_concurrency.sh
# Sai com código 1 se algum cenário falhar.
set -uo pipefail

PSQL=${PSQL:-"docker exec -i supabase_db_mci-connect psql -U postgres"}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/con01conc.XXXXXX")
FAILS=0
q() { $PSQL -X -q -At -v ON_ERROR_STOP=1 -c "$1"; }

# Ids: 1 administrador (conta e sessão), 2 líder, 3 pessoa em consolidação, 4 escola, 5 turma
m() { printf 'c0c0c0de-0000-0000-0000-%012d' "$1"; }
ADM=$(m 1); LIDER=$(m 2); ANA=$(m 3); ESC=$(m 4); TUR=$(m 5)

cleanup() {
  $PSQL -X -q >/dev/null 2>&1 <<SQL
BEGIN;
SET LOCAL session_replication_role = replica;
DELETE FROM public.events WHERE entity_id::text LIKE 'c0c0c0de%' OR actor_user_id::text LIKE 'c0c0c0de%';
DELETE FROM public.school_enrollments WHERE class_id = '$TUR';
DELETE FROM public.school_classes WHERE id = '$TUR';
DELETE FROM public.schools WHERE id = '$ESC';
DELETE FROM private.member_access_suspensions WHERE member_id::text LIKE 'c0c0c0de%';
UPDATE public.members SET leader_id = NULL, has_leadership = false, deleted_by = NULL, deleted_by_kind = NULL WHERE id::text LIKE 'c0c0c0de%';
DELETE FROM public.members WHERE id::text LIKE 'c0c0c0de%';
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM private.account_passwords WHERE auth_user_id::text LIKE 'c0c0c0de%';
DELETE FROM auth.sessions WHERE user_id::text LIKE 'c0c0c0de%';
DELETE FROM auth.users WHERE id::text LIKE 'c0c0c0de%';
COMMIT;
SQL
}
trap 'cleanup; rm -rf "$TMP"' EXIT

seed() {
  cleanup
  q "INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp, role_id) VALUES
       ('$ADM', 'CON01 Conc Adão', 'M', true, false, '51920500001', (SELECT id FROM public.roles WHERE is_system)),
       ('$LIDER', 'CON01 Conc Líder', 'M', true, false, '51920500002', NULL);
     INSERT INTO public.schools (id, name) VALUES ('$ESC', 'CON01 Conc Escola');
     INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES ('$TUR', '$ESC', 'T1', '2027-01-03', '2027-06-30');
     INSERT INTO public.members (id, name, gender, has_leadership, mobile_whatsapp, in_consolidation, registration_source, registration_source_id)
       VALUES ('$ANA', 'CON01 Conc Ana', 'F', false, '51920500003', true, 'class_registration', '$TUR');
     INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('$ADM', 'con01conc@teste.invalid', now()), ('$ANA', public.member_account_email('$ANA'), now());
     INSERT INTO auth.sessions (id, user_id) VALUES ('$ADM', '$ADM');
     UPDATE public.members SET auth_user_id = id WHERE id = '$ADM';" >/dev/null
  q "SELECT public.set_initial_password('$ANA', '$ANA', '', NULL, NULL, NULL, NULL)" >/dev/null
}

# run <arquivo> <segundos segurando> <sql>: como o administrador, pela API
run() {
  local t0 t1; t0=$(date +%s)
  $PSQL -X -q -At >"$TMP/$1" 2>&1 <<SQL
\set VERBOSITY verbose
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"$ADM","role":"authenticated","session_id":"$ADM"}', true) \g /dev/null
SET LOCAL ROLE authenticated;
$3;
SELECT pg_sleep($2) \g /dev/null
COMMIT;
SQL
  t1=$(date +%s); echo $((t1 - t0)) >"$TMP/$1.s"
}

# scenario <nome> <sql A> <sql B> <regex do resultado de A> <regex do de B> <consulta do estado> <estado>
scenario() {
  seed
  run a 3 "$2" & sleep 1; run b 0 "$3"; wait
  local state ok=1; state=$(q "$6")
  grep -Eq "$4" "$TMP/a" || ok=0
  grep -Eq "$5" "$TMP/b" || ok=0
  grep -q '40P01' "$TMP/a" "$TMP/b" && ok=0
  [ "$(cat "$TMP/b.s")" -ge 1 ] || ok=0
  [ "$state" = "$7" ] || ok=0
  if [ $ok = 1 ]; then echo "ok   $1"; else echo "FALHA $1 (estado: $state)"; cat "$TMP/a" "$TMP/b"; FAILS=$((FAILS + 1)); fi
}

CONCLUDE="SELECT 'r=' || public.conclude_consolidation('$ANA', '$LIDER')"
DELETE_ANA="SELECT 'r=' || public.delete_consolidation_person('$ANA')::text"
ENROLL="SELECT 'r=' || public.enroll_members('$TUR', ARRAY['$ANA']::uuid[])"
DELETE_LIDER="SELECT 'r=' || public.delete_member('$LIDER')::text"
ANA_STATE="SELECT concat_ws('|', in_consolidation, deleted_at IS NOT NULL, leader_id IS NOT NULL, auth_user_id IS NOT NULL) FROM public.members WHERE id = '$ANA'"
ENROLLED="SELECT concat_ws('|', m.deleted_at IS NOT NULL, (SELECT count(*) FROM public.school_enrollments e WHERE e.member_id = m.id)) FROM public.members m WHERE m.id = '$ANA'"

scenario "duas conclusões: a segunda é repetição" "$CONCLUDE" "$CONCLUDE" 'r=false' 'r=true' "$ANA_STATE" 'f|f|t|t'
scenario "conclusão e exclusão: a exclusão não acha a pessoa" "$CONCLUDE" "$DELETE_ANA" 'r=false' 'consolidation_person_not_found' "$ANA_STATE" 'f|f|t|t'
scenario "exclusão e conclusão: a conclusão não acha a pessoa" "$DELETE_ANA" "$CONCLUDE" '^r=' 'consolidation_person_not_found' "$ANA_STATE" 't|t|f|f'
scenario "matrícula e exclusão: a exclusão é recusada" "$ENROLL" "$DELETE_ANA" 'r=1' 'person_has_active_enrollment' "$ENROLLED" 'f|1'
scenario "exclusão e matrícula: a matrícula é recusada" "$DELETE_ANA" "$ENROLL" '^r=' 'ERROR' "$ENROLLED" 't|0'
scenario "exclusão do líder e conclusão: o líder não está disponível" "$DELETE_LIDER" "$CONCLUDE" '^r=' 'leader_not_available' "$ANA_STATE" 't|f|f|f'
scenario "conclusão e exclusão do líder: o líder já tem um discípulo" "$CONCLUDE" "$DELETE_LIDER" 'r=false' 'ERROR' "$ANA_STATE" 'f|f|t|t'

# Desfazer a conta durante a conclusão: espera e não apaga a conta do membro.
seed
run a 3 "$CONCLUDE" & sleep 1
DISCARDED=$(q "SELECT public.consolidation_discard_account('$ANA')"); wait
if [ "$DISCARDED" = f ] && [ "$(q "$ANA_STATE")" = 'f|f|t|t' ] && [ "$(q "SELECT count(*) FROM auth.users WHERE id = '$ANA'")" = 1 ]; then
  echo "ok   conclusão e desfazimento da conta: a conta fica"
else echo "FALHA conclusão e desfazimento da conta"; FAILS=$((FAILS + 1)); fi

[ $FAILS = 0 ] && echo "todos os cenários passaram" || exit 1
