#!/usr/bin/env bash
# INS.01: corridas das inscrições, com duas conexões reais.
# Spec: docs/specs/escolas-e-eventos.md (repositório apps-mci), INS-03, INS-14, INS-15, ESC-11, ESC-13,
# ESC-39, EVT-06 e a ordem das travas da DT-EE-15.
#
# Em cada cenário a sessão A chama a RPC e segura a transação com pg_sleep; a B começa 1 s depois. Conferem-se
# o resultado das duas, se a B esperou, a falta de deadlock e o estado final.
#
# Usa só dados fictícios, apagados no fim. Banco local, nunca o remoto:
#   PSQL="docker exec -i supabase_db_<projeto> psql -U postgres" supabase/tests/concurrency/ins01_concurrency.sh
# Sai com código 1 se algum cenário falhar.
set -uo pipefail

PSQL=${PSQL:-"docker exec -i supabase_db_mci-connect psql -U postgres"}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/ins01conc.XXXXXX")
FAILS=0
q() { $PSQL -X -q -At -v ON_ERROR_STOP=1 -c "$1"; }

# Ids: 1 administrador, 2 e 3 membros com conta, 4 escola, 5 e 6 turmas, 7 e 8 eventos
m() { printf '15c0c0de-0000-0000-0000-%012d' "$1"; }
ADM=$(m 1); ANA=$(m 2); BIA=$(m 3); ESC=$(m 4); T1=$(m 5); T2=$(m 6); EV1=$(m 7); EV2=$(m 8)
CPF=52998224725   # fictício, com dígitos válidos

cleanup() {
  $PSQL -X -q >/dev/null 2>&1 <<SQL
BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE id::text LIKE '15c0c0de%' OR registration_source_id::text LIKE '15c0c0de%';
CREATE TEMP TABLE regs ON COMMIT DROP AS SELECT id FROM public.registrations WHERE class_id::text LIKE '15c0c0de%' OR event_id::text LIKE '15c0c0de%';
DELETE FROM public.events WHERE entity_id IN (SELECT id FROM gone UNION SELECT id FROM regs) OR actor_user_id::text LIKE '15c0c0de%' OR entity_id::text LIKE '15c0c0de%';
DELETE FROM private.registration_sessions WHERE class_id::text LIKE '15c0c0de%' OR event_id::text LIKE '15c0c0de%';
DELETE FROM private.sign_in_throttle WHERE kind LIKE 'registration%';
DELETE FROM private.receipt_counters WHERE prefix = 'ZZCON';
DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM regs);
DELETE FROM public.registrations WHERE id IN (SELECT id FROM regs);
DELETE FROM public.registration_prices WHERE settings_id::text LIKE '15c0c0de%';
DELETE FROM public.registration_settings WHERE id::text LIKE '15c0c0de%';
DELETE FROM public.church_events WHERE id::text LIKE '15c0c0de%';
DELETE FROM public.school_enrollments WHERE school_id = '$ESC';
DELETE FROM public.school_classes WHERE school_id = '$ESC';
DELETE FROM public.schools WHERE id = '$ESC';
DELETE FROM private.member_access_suspensions WHERE member_id IN (SELECT id FROM gone);
DELETE FROM public.members WHERE id IN (SELECT id FROM gone);
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM auth.sessions WHERE user_id::text LIKE '15c0c0de%';
DELETE FROM auth.users WHERE id::text LIKE '15c0c0de%';
COMMIT;
SQL
}
trap 'cleanup; rm -rf "$TMP"' EXIT

# seed <vagas do evento 1, ou NULL> <matrícula da turma: automatic ou approval>
seed() {
  cleanup
  q "INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp, cpf, birth_date, role_id) VALUES
       ('$ADM', 'INS01 Conc Adão', 'M', true, false, '51920600001', '11144477735', '1980-01-01', (SELECT id FROM public.roles WHERE is_system)),
       ('$ANA', 'INS01 Conc Ana', 'F', true, false, '51920600002', '12345678909', '1990-01-01', NULL),
       ('$BIA', 'INS01 Conc Bia', 'F', true, false, '51920600003', '98765432100', '1990-01-01', NULL);
     INSERT INTO auth.users (id, email, email_confirmed_at) SELECT id, 'ins01conc' || right(id::text, 1) || '@teste.invalid', now() FROM public.members WHERE id::text LIKE '15c0c0de%';
     INSERT INTO auth.sessions (id, user_id) SELECT id, id FROM auth.users WHERE id::text LIKE '15c0c0de%';
     UPDATE public.members SET auth_user_id = id WHERE id::text LIKE '15c0c0de%';
     INSERT INTO public.schools (id, name, receipt_prefix) VALUES ('$ESC', 'INS01 Conc Escola', 'ZZCON');
     INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
       ('$T1', '$ESC', 'T1', public.sp_today() + 10, public.sp_today() + 40), ('$T2', '$ESC', 'T2', public.sp_today() + 10, public.sp_today() + 40);
     INSERT INTO public.church_events (id, title, description, starts_at, receipt_prefix) VALUES
       ('$EV1', 'INS01 Conc Um', 'x', now() + interval '10 days', 'ZZCON'), ('$EV2', 'INS01 Conc Dois', 'x', now() + interval '10 days', 'ZZCON');
     INSERT INTO public.registration_settings (id, class_id, event_id, is_open, enrollment_mode, accepts_guests, capacity) VALUES
       ('$(m 11)', '$T1', NULL, true, '$2', true, NULL), ('$(m 12)', '$T2', NULL, true, '$2', true, NULL),
       ('$(m 13)', NULL, '$EV1', true, NULL, true, $1), ('$(m 14)', NULL, '$EV2', true, NULL, true, NULL);
     INSERT INTO public.registration_prices (settings_id, position, amount) SELECT id, 1, 0 FROM public.registration_settings WHERE id::text LIKE '15c0c0de%';" >/dev/null
}

# run <arquivo> <segundos segurando> <quem; vazio = service_role> <sql>
run() {
  local t0 t1 claims role=authenticated; t0=$(date +%s)
  claims="{\"sub\":\"$3\",\"role\":\"authenticated\",\"session_id\":\"$3\"}"
  [ -z "$3" ] && { role=service_role; claims='{"role":"service_role"}'; }
  $PSQL -X -q -At >"$TMP/$1" 2>&1 <<SQL
\set VERBOSITY verbose
BEGIN;
SELECT set_config('request.jwt.claims', '$claims', true) \g /dev/null
SET LOCAL ROLE $role;
$4;
SELECT pg_sleep($2) \g /dev/null
COMMIT;
SQL
  t1=$(date +%s); echo $((t1 - t0)) >"$TMP/$1.s"
}

# scenario <nome> <quem A> <sql A> <quem B> <sql B> <regex de A> <regex de B> <consulta do estado> <estado>
# (a massa vem antes, por seed)
scenario() {
  run a 3 "$2" "$3" & sleep 1; run b 0 "$4" "$5"; wait
  local state ok=1; state=$(q "$8")
  grep -Eq "$6" "$TMP/a" || ok=0
  grep -Eq "$7" "$TMP/b" || ok=0
  grep -q '40P01' "$TMP/a" "$TMP/b" && ok=0
  [ "$(cat "$TMP/b.s")" -ge 1 ] || ok=0
  [ "$state" = "$9" ] || ok=0
  if [ $ok = 1 ]; then echo "ok   $1"; else echo "FALHA $1 (estado: $state)"; cat "$TMP/a" "$TMP/b"; FAILS=$((FAILS + 1)); fi
}

# self <id> <tipo> <alvo> · staff <id> <tipo> <alvo> <pessoa> · other <id> <tipo> <alvo>: a pessoa nova, pelo CPF
submit() { echo "SELECT 'r=' || (r ->> 'created') || '/' || (r #>> '{registration,status}') FROM public.registration_submit('$(m "$1")', '$2', '$3', $4) r"; }
self() { submit "$1" "$2" "$3" "'self'"; }
staff() { submit "$1" "$2" "$3" "'staff', '$4'"; }
PERSON="'{\"name\": \"Nova Pessoa\", \"gender\": \"F\", \"birth_date\": \"2000-01-15\", \"cpf\": \"$CPF\", \"mobile_whatsapp\": \"51920600009\", \"declared_guest\": true}'"
other() { submit "$1" "$2" "$3" "'other', NULL, $PERSON, 'v1'"; }
ACTIVE="SELECT count(*) FROM public.registrations WHERE status = 'confirmed' AND (event_id = '$EV1' OR class_id IN ('$T1', '$T2'))"
STUDENTS="(SELECT count(*) FROM public.school_enrollments WHERE school_id = '$ESC' AND deleted_at IS NULL)"
NEW_PEOPLE="SELECT count(*) || '|' || (SELECT count(*) FROM public.registrations r JOIN public.members m ON m.id = r.member_id WHERE m.in_consolidation AND m.cpf = '$CPF') FROM public.members WHERE cpf = '$CPF'"

seed 1 automatic
scenario "última vaga do evento: só uma entra" "$ANA" "$(self 101 event "$EV1")" "$BIA" "$(self 102 event "$EV1")" 'r=true/confirmed' 'sold_out' "$ACTIVE" 1

seed NULL automatic
scenario "dois envios da mesma pessoa: uma inscrição" "$ANA" "$(self 101 event "$EV1")" "$ANA" "$(self 102 event "$EV1")" 'r=true/confirmed' 'r=false/confirmed' "$ACTIVE" 1

seed NULL automatic
scenario "o mesmo CPF novo em dois alvos: um cadastro, duas inscrições" "$ANA" "$(other 101 event "$EV1")" "$BIA" "$(other 102 class "$T1")" 'r=true/confirmed' 'r=true/confirmed' "$NEW_PEOPLE" '1|2'
seed NULL automatic
scenario "e na ordem inversa" "$BIA" "$(other 101 class "$T1")" "$ANA" "$(other 102 event "$EV1")" 'r=true/confirmed' 'r=true/confirmed' "$NEW_PEOPLE" '1|2'

seed NULL automatic
scenario "duas turmas da mesma escola: só uma" "$ANA" "$(self 101 class "$T1")" "$ADM" "$(staff 102 class "$T2" "$ANA")" 'r=true/confirmed' 'in_progress_elsewhere' "SELECT ($ACTIVE) || '|' || $STUDENTS" '1|1'

seed NULL approval
q "SELECT private.registration_create('$(m 101)', 'class', '$T1', 'staff', '$ADM', '$ANA', NULL, NULL)" >/dev/null
APPROVE="SELECT 'r=' || public.registration_approve(ARRAY['$(m 101)']::uuid[])"
CANCEL="SELECT 'r=' || public.registration_cancel('$(m 101)')::text"
STATE="SELECT (SELECT status || '/' || coalesce(enrollment_step::text, '-') FROM public.registrations WHERE id = '$(m 101)') || '|' || $STUDENTS"
scenario "aprovação e cancelamento: cancela e tira da turma" "$ADM" "$APPROVE" "$ADM" "$CANCEL" 'r=1' '^r=' "$STATE" 'cancelled/-|0'
seed NULL approval
q "SELECT private.registration_create('$(m 101)', 'class', '$T1', 'staff', '$ADM', '$ANA', NULL, NULL)" >/dev/null
scenario "cancelamento e aprovação: a aprovação é recusada" "$ADM" "$CANCEL" "$ADM" "$APPROVE" '^r=' 'not_awaiting' "$STATE" 'cancelled/-|0'
seed NULL approval
q "SELECT private.registration_create('$(m 101)', 'class', '$T1', 'staff', '$ADM', '$ANA', NULL, NULL)" >/dev/null
scenario "duas aprovações: uma matrícula" "$ADM" "$APPROVE" "$ADM" "$APPROVE" 'r=1' 'not_awaiting' "$STATE" 'confirmed/enrolled|1'

ENROLL="SELECT 'r=' || public.enroll_members('$T1', ARRAY['$ANA']::uuid[])"
seed NULL automatic
scenario "inscrição e matrícula direta: a direta é recusada" "$ANA" "$(self 101 class "$T1")" "$ADM" "$ENROLL" 'r=true/confirmed' 'already_in_class' "SELECT ($ACTIVE) || '|' || $STUDENTS" '1|1'
seed NULL automatic
scenario "matrícula direta e inscrição: já inscrita" "$ADM" "$ENROLL" "$ANA" "$(self 101 class "$T1")" 'r=1' 'already_registered' "SELECT ($ACTIVE) || '|' || $STUDENTS" '0|1'

ENROLL_BIA="SELECT 'r=' || public.enroll_members('$T1', ARRAY['$BIA']::uuid[])"
seed NULL automatic; q "UPDATE public.registration_settings SET capacity = 1 WHERE class_id = '$T1'"
scenario "última vaga da turma, inscrição e depois a direta de outra pessoa: só a inscrição" "$ANA" "$(self 101 class "$T1")" "$ADM" "$ENROLL_BIA" 'r=true/confirmed' 'sold_out' "SELECT ($ACTIVE) || '|' || $STUDENTS" '1|1'
seed NULL automatic; q "UPDATE public.registration_settings SET capacity = 1 WHERE class_id = '$T1'"
scenario "última vaga da turma, direta e depois a inscrição de outra pessoa: só a direta" "$ADM" "$ENROLL_BIA" "$ANA" "$(self 101 class "$T1")" 'r=1' 'sold_out' "SELECT ($ACTIVE) || '|' || $STUDENTS" '0|1'

seed NULL automatic
scenario "cancelar o evento e inscrever: recusada" "$ADM" "SELECT 'r=' || public.cancel_church_event('$EV1')::text" "$ANA" "$(self 101 event "$EV1")" '^r=' 'event_cancelled' "$ACTIVE" 0
seed NULL automatic
scenario "inscrever e cancelar o evento: cancelada junto" "$ANA" "$(self 101 event "$EV1")" "$ADM" "SELECT 'r=' || public.cancel_church_event('$EV1')::text" 'r=true/confirmed' '"cancelled": 1' "$ACTIVE" 0

seed NULL automatic
scenario "excluir o membro e inscrevê-lo: pessoa não encontrada" "$ADM" "SELECT 'r=' || public.delete_member('$ANA')::text" "$ADM" "$(staff 101 event "$EV1" "$ANA")" '^r=' 'person_not_found' "$ACTIVE" 0

seed NULL automatic
scenario "comprovantes do mesmo prefixo: em sequência, sem repetir" "$ANA" "$(self 101 event "$EV1")" "$BIA" "$(self 102 event "$EV2")" 'r=true/confirmed' 'r=true/confirmed' \
  "SELECT string_agg(right(number, 6), ',' ORDER BY number) FROM public.receipts WHERE number LIKE 'ZZCON-%'" '000001,000002'

# A página pública: dois envios com a mesma credencial, de quem não tem cadastro
seed NULL automatic
TOKEN=$(q "SELECT public.registration_public_identify('event', '$EV1', '$CPF', '2000-01-15', '203.0.113.9') ->> 'token'")
public() { echo "SELECT 'r=' || (r ->> 'result') || '/' || coalesce(r ->> 'created', '-') FROM public.registration_public_submit('$TOKEN', 'event', '$EV1', '$(m "$1")', $PERSON, 'v1', '203.0.113.9') r"; }
scenario "a mesma credencial em dois envios: um cadastro, uma inscrição" "" "$(public 101)" "" "$(public 102)" 'r=ok/true' 'r=ok/false' "$NEW_PEOPLE" '1|1'

# Envios recusados ao mesmo tempo contam um a um: o quinto erro do CPF bloqueia o que esperava
seed NULL automatic
TOKEN=$(q "SELECT public.registration_public_identify('event', '$EV1', '$CPF', '2000-01-15', '203.0.113.9') ->> 'token'")
q "UPDATE private.sign_in_throttle SET failures = array_fill(clock_timestamp(), ARRAY[3]) WHERE kind = 'registration_cpf'"
used() { public "$1" | sed 's/51920600009/51920600002/'; }
scenario "dois envios recusados no limite: o segundo já encontra o bloqueio" "" "$(used 101)" "" "$(used 102)" 'r=refused/-' 'r=locked/-' "$NEW_PEOPLE" '0|0'

[ $FAILS = 0 ] && echo "todos os cenários passaram" || exit 1
