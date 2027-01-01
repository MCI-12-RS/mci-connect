#!/usr/bin/env bash
# ESC.01: corridas das RPCs de Escolas, com duas conexões reais.
# Spec: docs/specs/escolas-e-eventos.md (repositório apps-mci), DT-EE-02.
#
# Em cada cenário a sessão A chama a RPC e segura a transação com pg_sleep; a B começa 1 s depois.
# Conferem-se o resultado das duas, se a B esperou, o estado final e a ausência de 40P01.
#
# Usa só dados fictícios, gravados e apagados no fim. Banco local, nunca o remoto:
#   PSQL="docker exec -i supabase_db_<projeto> psql -U postgres" supabase/tests/concurrency/esc01_concurrency.sh
# Sai com código 1 se algum cenário falhar.

set -uo pipefail

PSQL=${PSQL:-"docker exec -i supabase_db_mci-connect psql -U postgres"}
HOLD=${HOLD:-3}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/esc01conc.XXXXXX")
FAILS=0

q() { $PSQL -X -q -At -v ON_ERROR_STOP=1 -c "$1"; }

# Ids: e5c0c0de-<tipo>-... (1 membro, que é também a conta e a sessão; 2 escola; 3 turma)
m() { printf 'e5c0c0de-0001-0000-0000-%012d' "$1"; }
G1=$(m 1); G2=$(m 2); ADM=$(m 3); T1U=$(m 4); T2U=$(m 5); ALUNO=$(m 6)
SA=e5c0c0de-0002-0000-0000-000000000001
SB=e5c0c0de-0002-0000-0000-000000000002
K1=e5c0c0de-0003-0000-0000-000000000001    # turma da escola A
K2=e5c0c0de-0003-0000-0000-000000000002    # turma da escola A
KB=e5c0c0de-0003-0000-0000-000000000003    # turma da escola B
LOTE=300                                   # alunos do lote (ids 101 a 400)

cleanup() {
  $PSQL -X -q -v ON_ERROR_STOP=0 >/dev/null 2>&1 <<SQL
BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE s ON COMMIT DROP AS SELECT id FROM public.schools WHERE id::text LIKE 'e5c0c0de%' OR name LIKE 'ESC01 Conc%';
CREATE TEMP TABLE c ON COMMIT DROP AS SELECT id FROM public.school_classes WHERE school_id IN (SELECT id FROM s);
DELETE FROM public.events WHERE entity_id IN (SELECT id FROM s UNION SELECT id FROM c
  UNION SELECT id FROM public.school_class_lessons WHERE class_id IN (SELECT id FROM c)
  UNION SELECT id FROM public.school_enrollments WHERE school_id IN (SELECT id FROM s)
  UNION SELECT id FROM public.member_certifications WHERE school_id IN (SELECT id FROM s))
  OR entity_id::text LIKE 'e5c0c0de%' OR actor_user_id::text LIKE 'e5c0c0de%';
DELETE FROM public.school_attendance WHERE class_id IN (SELECT id FROM c);
DELETE FROM public.member_certifications WHERE school_id IN (SELECT id FROM s);
DELETE FROM public.school_enrollments WHERE school_id IN (SELECT id FROM s);
DELETE FROM public.school_class_lessons WHERE class_id IN (SELECT id FROM c);
DELETE FROM public.school_class_teachers WHERE class_id IN (SELECT id FROM c);
DELETE FROM public.school_classes WHERE id IN (SELECT id FROM c);
DELETE FROM public.school_prerequisites WHERE school_id IN (SELECT id FROM s) OR required_school_id IN (SELECT id FROM s);
DELETE FROM public.school_lessons WHERE school_id IN (SELECT id FROM s);
DELETE FROM public.schools WHERE id IN (SELECT id FROM s);
DELETE FROM private.member_access_suspensions WHERE member_id::text LIKE 'e5c0c0de%';
UPDATE public.members SET leader_id = NULL, has_leadership = false, deleted_by = NULL, deleted_by_kind = NULL WHERE id::text LIKE 'e5c0c0de%';
DELETE FROM public.members WHERE id::text LIKE 'e5c0c0de%';
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM auth.sessions WHERE user_id::text LIKE 'e5c0c0de%';
DELETE FROM auth.users WHERE id::text LIKE 'e5c0c0de%';
COMMIT;
SQL
}
trap 'cleanup; rm -rf "$TMP"' EXIT

# Base: pastor; G1 e G2 (gestores: Diretor de escolas), ADM (Administrador), T1U e T2U (professores),
# um aluno, LOTE membros; escolas A e B; turmas K1 e K2 (A) e KB (B), todas com o professor T1U e 2 aulas.
base() {
  cleanup
  $PSQL -X -q -v ON_ERROR_STOP=1 >/dev/null <<SQL
BEGIN;
INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, email) VALUES
  ('$(m 99)', 'Escconc Pastor', 'M', true, false, 'e5c99@teste.invalid');
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, email, role_id)
SELECT ('e5c0c0de-0001-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid, 'Escconc ' || p.nome, 'M', '$(m 99)', true,
       'e5c' || p.n || '@teste.invalid', (SELECT id FROM public.roles WHERE name = p.funcao)
  FROM (VALUES (1, 'Gestor Um', 'Diretor de escolas'), (2, 'Gestor Dois', 'Diretor de escolas'), (3, 'Admin', 'Administrador'),
               (4, 'Professor Um', 'Membro'), (5, 'Professor Dois', 'Membro'), (6, 'Aluno', 'Membro')) p (n, nome, funcao);
INSERT INTO public.members (id, name, gender, leader_id, has_leadership, email)
SELECT ('e5c0c0de-0001-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Escconc Lote ' || n, 'M', '$(m 99)', true, 'e5c' || n || '@teste.invalid'
  FROM generate_series(101, 100 + $LOTE) n;
INSERT INTO auth.users (id, email) SELECT id, email FROM public.members WHERE id::text LIKE 'e5c0c0de%' AND right(id::text, 2)::int BETWEEN 1 AND 6 AND id::text LIKE '%-00000000000_';
INSERT INTO auth.sessions (id, user_id) SELECT id, id FROM auth.users WHERE id::text LIKE 'e5c0c0de%';
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT id FROM auth.users WHERE id::text LIKE 'e5c0c0de%');
INSERT INTO public.schools (id, name) VALUES ('$SA', 'ESC01 Conc A'), ('$SB', 'ESC01 Conc B');
INSERT INTO public.school_lessons (school_id, position) SELECT s, p FROM unnest(ARRAY['$SA', '$SB']::uuid[]) s, generate_series(1, 2) p;
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
  ('$K1', '$SA', 'K1', public.sp_today() - 30, public.sp_today() + 30), ('$K2', '$SA', 'K2', public.sp_today() - 30, public.sp_today() + 30),
  ('$KB', '$SB', 'KB', public.sp_today() - 30, public.sp_today() + 30);
INSERT INTO public.school_class_lessons (class_id, position) SELECT c, p FROM unnest(ARRAY['$K1', '$K2', '$KB']::uuid[]) c, generate_series(1, 2) p;
INSERT INTO public.school_class_teachers (class_id, member_id) SELECT c, '$T1U' FROM unnest(ARRAY['$K1', '$K2', '$KB']::uuid[]) c;
COMMIT;
SQL
}

# Sessão como o usuário do Auth $1 (vazio = postgres), com o SQL $2. Grava a
# saída em $3 e o tempo (s) em $3.t.
session() {
  local start end
  start=$(date +%s.%N)
  {
    echo '\set VERBOSITY verbose'
    if [ -n "$1" ]; then
      echo "SELECT set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\",\"session_id\":\"$1\"}', false) \\g /dev/null"
      echo "SET ROLE authenticated;"
    fi
    echo "$2"
  } | $PSQL -X -q -At -v ON_ERROR_STOP=0 > "$3" 2>&1
  end=$(date +%s.%N)
  echo "$end - $start" | bc > "$3.t"
}

# Duas sessões: a primeira começa, a segunda entra 1 s depois.
pair() { # nome uidA sqlA uidB sqlB
  session "$2" "$3" "$TMP/$1.A" &
  sleep 1
  session "$4" "$5" "$TMP/$1.B" &
  wait
}

# Resumo do resultado de uma sessão: OK, ou SQLSTATE + code do app_error.
outcome() {
  local f=$1 err code
  err=$(grep -m1 -E '^(psql:.*)?ERROR:' "$f" | sed -E 's/.*ERROR: +//')
  if [ -z "$err" ]; then echo "OK"; return; fi
  code=$(grep -m1 '^DETAIL:' "$f" | sed -n 's/.*"code": "\([a-z_]*\)".*/\1/p')
  echo "${err%%:*}${code:+ $code} | ${err#*: }"
}

check() { # descrição, SQL booleano
  local v; v=$(q "$2")
  if [ "$v" = "t" ]; then echo "  PASS  $1"; else echo "  FAIL  $1 (obtido: $v)"; FAILS=$((FAILS + 1)); fi
}
is_ok() { [[ "$(outcome "$1")" == OK* ]] && echo true || echo false; }
has() { grep -q "\"code\": \"$2\"" "$1" && echo true || echo false; }
denied() { grep -q 'ERROR:  42501' "$1" && echo true || echo false; }
waited() { echo "$(cat "$1.t") >= $HOLD - 1 - 0.3" | bc | sed 's/1/true/;s/0/false/'; }
show() {
  echo "  sessão A: $(outcome "$TMP/$1.A" | cut -c1-150) ($(cut -c1-4 "$TMP/$1.A.t") s)"
  echo "  sessão B: $(outcome "$TMP/$1.B" | cut -c1-150) ($(cut -c1-4 "$TMP/$1.B.t") s)"
  check "sem deadlock" "SELECT $(grep -q '40P01\|deadlock' "$TMP/$1.A" "$TMP/$1.B" && echo false || echo true)"
}
# run nome uidA rpcA uidB rpcB: A segura a transação; B chama 1 s depois.
run() { pair "$1" "$2" "BEGIN; $3; SELECT pg_sleep($HOLD); COMMIT;" "$4" "$5"; show "$1"; }

enr() { q "SELECT id FROM public.school_enrollments WHERE class_id = '$1' AND member_id = '$2' AND deleted_at IS NULL"; }
enrol() { q "INSERT INTO public.school_enrollments (class_id, school_id, member_id) SELECT id, school_id, '$2' FROM public.school_classes WHERE id = '$1'" >/dev/null; }
setst() { q "UPDATE public.school_enrollments SET status = '$3', approved_on = CASE WHEN '$3' = 'approved' THEN public.sp_today() - 5 END, status_changed_at = now() WHERE class_id = '$1' AND member_id = '$2'" >/dev/null; }
status() { echo "SELECT public.set_enrollment_status('$1', ARRAY['$(enr "$1" "$2")']::uuid[], '$3')"; }
lesson() { q "SELECT id FROM public.school_class_lessons WHERE class_id = '$1' AND position = $2"; }
att() { echo "SELECT public.save_attendance('$(lesson "$1" 1)', '[{\"enrollment_id\": \"$(enr "$1" "$2")\", \"status\": \"$3\"}]')"; }
enroll() { echo "SELECT public.enroll_members('$1', ARRAY[$(printf "'%s'," "${@:2}" | sed 's/,$//')]::uuid[])"; }
# Os ids do lote vêm de generate_series: o gestor (escopo de ministério) não os vê na members_view.
lot() { echo "SELECT public.enroll_members('$1', ARRAY(SELECT ('e5c0c0de-0001-0000-0000-' || lpad(n::text, 12, '0'))::uuid FROM generate_series(101, 100 + $LOTE) n ORDER BY n $2))"; }
certs() { echo "SELECT count(*) FROM public.member_certifications WHERE member_id = '$1' AND school_id = '$2' AND deleted_at IS NULL"; }
cert_class() { echo "SELECT e.class_id FROM public.member_certifications mc JOIN public.school_enrollments e ON e.id = mc.enrollment_id WHERE mc.member_id = '$1' AND mc.school_id = '$2' AND mc.deleted_at IS NULL"; }
N_ENR() { echo "SELECT count(*) FROM public.school_enrollments WHERE class_id = '$1' AND deleted_at IS NULL"; }

echo "== 1. Duas aprovações do mesmo membro em turmas diferentes da mesma escola (ESC-24)"
base; enrol $K1 $ALUNO; setst $K1 $ALUNO failed; enrol $K2 $ALUNO
run c1 $G1 "$(status $K1 $ALUNO approved)" $G2 "$(status $K2 $ALUNO approved)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c1.A") AND $(is_ok "$TMP/c1.B") AND $(waited "$TMP/c1.B")"
check "uma certificação só, da primeira (K1)" "SELECT ($(certs $ALUNO $SA)) = 1 AND ($(cert_class $ALUNO $SA)) = '$K1'"

echo "== 2a. Desfazer a aprovação (K1) × aprovar em K2"
base; enrol $K1 $ALUNO; setst $K1 $ALUNO approved; enrol $K2 $ALUNO
q "INSERT INTO public.member_certifications (member_id, school_id, source, enrollment_id, completed_on) VALUES ('$ALUNO', '$SA', 'enrollment', '$(enr $K1 $ALUNO)', public.sp_today() - 5)" >/dev/null
run c2a $G1 "$(status $K1 $ALUNO failed)" $G2 "$(status $K2 $ALUNO approved)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c2a.A") AND $(is_ok "$TMP/c2a.B") AND $(waited "$TMP/c2a.B")"
check "uma certificação, agora de K2" "SELECT ($(certs $ALUNO $SA)) = 1 AND ($(cert_class $ALUNO $SA)) = '$K2'"

echo "== 2b. Aprovar em K2 × desfazer a aprovação de K1"
base; enrol $K1 $ALUNO; setst $K1 $ALUNO approved; enrol $K2 $ALUNO
q "INSERT INTO public.member_certifications (member_id, school_id, source, enrollment_id, completed_on) VALUES ('$ALUNO', '$SA', 'enrollment', '$(enr $K1 $ALUNO)', public.sp_today() - 5)" >/dev/null
run c2b $G1 "$(status $K2 $ALUNO approved)" $G2 "$(status $K1 $ALUNO failed)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c2b.A") AND $(is_ok "$TMP/c2b.B") AND $(waited "$TMP/c2b.B")"
check "uma certificação, repontada para K2" "SELECT ($(certs $ALUNO $SA)) = 1 AND ($(cert_class $ALUNO $SA)) = '$K2'"

echo "== 3. Duas chamadas da mesma aula (ESC-14)"
base; enrol $K1 $ALUNO
run c3 $T1U "$(att $K1 $ALUNO present)" $G1 "$(att $K1 $ALUNO absent)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c3.A") AND $(is_ok "$TMP/c3.B") AND $(waited "$TMP/c3.B")"
check "um registro, o da última (Ausente)" "SELECT count(*) = 1 AND min(status::text) = 'absent' FROM public.school_attendance WHERE class_id = '$K1'"
check "a Auditoria da B mostra o antes real (present -> absent)" "SELECT count(*) = 1 FROM public.events WHERE entity_id = '$(lesson $K1 1)' AND changes::text LIKE '%\"from\": \"present\"%' AND changes::text LIKE '%\"to\": \"absent\"%'"

# A chamada com o valor que a tela mostrava: $4 é o "expected".
att_from() { echo "SELECT public.save_attendance('$(lesson "$1" 1)', '[{\"enrollment_id\": \"$(enr "$1" "$2")\", \"status\": \"$3\", \"expected\": {\"status\": $4}}]')"; }

echo "== 3b. Duas chamadas da mesma aula, as duas a partir de \"não lançada\""
base; enrol $K1 $ALUNO
run c3b $T1U "$(att_from $K1 $ALUNO absent null)" $G1 "$(att_from $K1 $ALUNO present null)"
check "A grava, B esperou e recebe attendance_changed" "SELECT $(is_ok "$TMP/c3b.A") AND $(waited "$TMP/c3b.B") AND $(has "$TMP/c3b.B" attendance_changed)"
check "fica o da primeira (Ausente), com um evento só" "SELECT (SELECT count(*) = 1 AND min(status::text) = 'absent' FROM public.school_attendance WHERE class_id = '$K1') AND (SELECT count(*) = 1 FROM public.events WHERE entity_id = '$(lesson $K1 1)')"

echo "== 3c. As duas pedem a mesma presença"
base; enrol $K1 $ALUNO
run c3c $T1U "$(att_from $K1 $ALUNO present null)" $G1 "$(att_from $K1 $ALUNO present null)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c3c.A") AND $(is_ok "$TMP/c3c.B") AND $(waited "$TMP/c3c.B")"
check "um registro e um evento só" "SELECT (SELECT count(*) = 1 FROM public.school_attendance WHERE class_id = '$K1') AND (SELECT count(*) = 1 FROM public.events WHERE entity_id = '$(lesson $K1 1)')"

echo "== 4a. Aprovar × excluir a turma (ESC-32)"
base; enrol $K1 $ALUNO
run c4a $G1 "$(status $K1 $ALUNO approved)" $G2 "SELECT public.delete_school_class('$K1')"
check "B esperou e recebe class_has_approved" "SELECT $(waited "$TMP/c4a.B") AND $(has "$TMP/c4a.B" class_has_approved)"
check "turma viva, uma certificação" "SELECT (SELECT deleted_at IS NULL FROM public.school_classes WHERE id = '$K1') AND ($(certs $ALUNO $SA)) = 1"

echo "== 4b. Excluir a turma × aprovar nela"
base; enrol $K1 $ALUNO
run c4b $G1 "SELECT public.delete_school_class('$K1')" $G2 "$(status $K1 $ALUNO approved)"
check "B esperou e recebe class_not_found" "SELECT $(waited "$TMP/c4b.B") AND $(has "$TMP/c4b.B" class_not_found)"
check "nenhuma matrícula nem certificação" "SELECT ($(N_ENR $K1)) = 0 AND ($(certs $ALUNO $SA)) = 0"

drop_classes() { q "SET session_replication_role = replica; DELETE FROM public.school_class_lessons WHERE class_id = '$KB'; DELETE FROM public.school_class_teachers WHERE class_id = '$KB'; DELETE FROM public.school_classes WHERE id = '$KB'" >/dev/null; }
new_class() { echo "SELECT public.save_school_class(NULL, '$SB', 'Nova', public.sp_today(), public.sp_today() + 30, NULL, NULL, NULL, NULL, ARRAY['$T1U']::uuid[])"; }
grant() { echo "SELECT public.grant_certification('$ALUNO', '$SB', public.sp_today() - 1)"; }
DEL_B="SELECT public.delete_school('$SB')"
LIVE_B="SELECT deleted_at IS NULL FROM public.schools WHERE id = '$SB'"
CLASSES_B="SELECT count(*) FROM public.school_classes WHERE school_id = '$SB' AND deleted_at IS NULL"

echo "== 5a. Excluir escola × abrir turma"
base; drop_classes
run c5a $G1 "$DEL_B" $G2 "$(new_class)"
check "B esperou e recebe school_not_found" "SELECT $(waited "$TMP/c5a.B") AND $(has "$TMP/c5a.B" school_not_found)"
check "escola excluída e sem turma" "SELECT NOT ($LIVE_B) AND ($CLASSES_B) = 0"

echo "== 5b. Abrir turma × excluir escola"
base; drop_classes
run c5b $G1 "$(new_class)" $G2 "$DEL_B"
check "B esperou e recebe school_has_classes" "SELECT $(waited "$TMP/c5b.B") AND $(has "$TMP/c5b.B" school_has_classes)"
check "escola viva com a turma" "SELECT ($LIVE_B) AND ($CLASSES_B) = 1"

echo "== 5c. Excluir escola × conceder certificação"
base; drop_classes
run c5c $G1 "$DEL_B" $G2 "$(grant)"
check "B esperou e recebe school_not_found" "SELECT $(waited "$TMP/c5c.B") AND $(has "$TMP/c5c.B" school_not_found)"
check "nenhuma certificação" "SELECT NOT ($LIVE_B) AND ($(certs $ALUNO $SB)) = 0"

echo "== 5d. Conceder certificação × excluir escola"
base; drop_classes
run c5d $G1 "$(grant)" $G2 "$DEL_B"
check "B esperou e recebe school_has_certifications" "SELECT $(waited "$TMP/c5d.B") AND $(has "$TMP/c5d.B" school_has_certifications)"
check "escola viva com a certificação" "SELECT ($LIVE_B) AND ($(certs $ALUNO $SB)) = 1"

swap() { echo "SELECT public.save_school_class('$K1', '$SA', 'K1', public.sp_today() - 30, public.sp_today() + 30, NULL, NULL, NULL, NULL, ARRAY['$1']::uuid[])"; }

echo "== 6a. Trocar o professor × chamada do que sai"
base; enrol $K1 $ALUNO
run c6a $G1 "$(swap $T2U)" $T1U "$(att $K1 $ALUNO present)"
check "B esperou e recebe 42501" "SELECT $(waited "$TMP/c6a.B") AND $(denied "$TMP/c6a.B")"
check "nada lançado" "SELECT count(*) = 0 FROM public.school_attendance WHERE class_id = '$K1'"

echo "== 6b. Chamada do professor × trocar o professor"
base; enrol $K1 $ALUNO
run c6b $T1U "$(att $K1 $ALUNO present)" $G1 "$(swap $T2U)"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c6b.A") AND $(is_ok "$TMP/c6b.B") AND $(waited "$TMP/c6b.B")"
check "presença fica e o professor mudou" "SELECT (SELECT count(*) FROM public.school_attendance WHERE class_id = '$K1') = 1 AND (SELECT array_agg(member_id) = ARRAY['$T2U']::uuid[] FROM public.school_class_teachers WHERE class_id = '$K1')"

echo "== 7a. Lotes sobrepostos em ordem invertida, turmas da mesma escola (ESC-13)"
base
run c7a $G1 "$(lot $K1 ASC)" $G2 "$(lot $K2 DESC)"
check "A matricula, B esperou e é recusada inteira" "SELECT $(is_ok "$TMP/c7a.A") AND $(waited "$TMP/c7a.B") AND $(has "$TMP/c7a.B" batch_refused)"
check "$LOTE em K1 e nenhum em K2" "SELECT ($(N_ENR $K1)) = $LOTE AND ($(N_ENR $K2)) = 0"

echo "== 7b. Lotes sobrepostos em ordem invertida, escolas diferentes"
base
run c7b $G1 "$(lot $K1 ASC)" $G2 "$(lot $KB DESC)"
check "as duas aceitas" "SELECT $(is_ok "$TMP/c7b.A") AND $(is_ok "$TMP/c7b.B")"
check "$LOTE em cada" "SELECT ($(N_ENR $K1)) = $LOTE AND ($(N_ENR $KB)) = $LOTE"

echo "== 7c. Lotes e situações em paralelo, sem pausa, 10 rodadas"
base
DEAD=0; BAD=0
for i in $(seq 1 10); do
  q "SET session_replication_role = replica; DELETE FROM public.member_certifications WHERE school_id IN ('$SA','$SB'); DELETE FROM public.school_enrollments WHERE class_id IN ('$K1','$K2','$KB')" >/dev/null
  session $G1 "$(lot $K1 ASC);" "$TMP/s7.A" & session $G2 "$(lot $K2 DESC);" "$TMP/s7.B" & wait
  grep -q '40P01\|53200' "$TMP/s7.A" "$TMP/s7.B" && DEAD=1
  [ "$(q "SELECT ($(N_ENR $K1)) + ($(N_ENR $K2)) = $LOTE AND (($(N_ENR $K1)) = 0 OR ($(N_ENR $K2)) = 0)")" = t ] || BAD=1
done
check "nenhum 40P01 nem 53200" "SELECT $DEAD = 0"
check "em toda rodada entrou um lote inteiro e só um" "SELECT $BAD = 0"

echo "== 8a. Lote do gestor × delete_member do próprio gestor"
base
run c8a $G1 "$(enroll $K1 $ALUNO)" $ADM "SELECT public.delete_member('$G1')"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c8a.A") AND $(is_ok "$TMP/c8a.B") AND $(waited "$TMP/c8a.B")"
check "matrícula feita e gestor excluído" "SELECT ($(N_ENR $K1)) = 1 AND (SELECT deleted_at IS NOT NULL FROM public.members WHERE id = '$G1')"

echo "== 8b. delete_member do gestor × lote dele"
base
run c8b $ADM "SELECT public.delete_member('$G1')" $G1 "$(enroll $K1 $ALUNO)"
echo "  matrículas depois: $(q "$(N_ENR $K1)")"
check "B esperou a exclusão" "SELECT $(waited "$TMP/c8b.B")"
check "excluído não grava: B recusada e nenhuma matrícula" "SELECT NOT $(is_ok "$TMP/c8b.B") AND ($(N_ENR $K1)) = 0"

echo "== 9. Mesmo membro em duas turmas da mesma escola (ESC-13)"
base
run c9 $G1 "$(enroll $K1 $ALUNO)" $G2 "$(enroll $K2 $ALUNO)"
check "B esperou e recebe in_progress_elsewhere" "SELECT $(waited "$TMP/c9.B") AND $(grep -q 'in_progress_elsewhere' "$TMP/c9.B" && echo true || echo false)"
check "uma matrícula só" "SELECT ($(N_ENR $K1)) = 1 AND ($(N_ENR $K2)) = 0"

CLOSE="SELECT public.close_school_class('$K1')"
echo "== 10a. Encerrar × chamada (ESC-10)"
base; enrol $K1 $ALUNO; setst $K1 $ALUNO failed
run c10a $G1 "$CLOSE" $T1U "$(att $K1 $ALUNO present)"
check "B esperou e recebe class_closed" "SELECT $(waited "$TMP/c10a.B") AND $(has "$TMP/c10a.B" class_closed)"
check "encerrada sem presença" "SELECT (SELECT closed_at IS NOT NULL FROM public.school_classes WHERE id = '$K1') AND (SELECT count(*) = 0 FROM public.school_attendance WHERE class_id = '$K1')"

echo "== 10b. Chamada × encerrar"
base; enrol $K1 $ALUNO; setst $K1 $ALUNO failed
run c10b $T1U "$(att $K1 $ALUNO present)" $G1 "$CLOSE"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c10b.A") AND $(is_ok "$TMP/c10b.B") AND $(waited "$TMP/c10b.B")"
check "encerrada com a presença" "SELECT (SELECT closed_at IS NOT NULL FROM public.school_classes WHERE id = '$K1') AND (SELECT count(*) = 1 FROM public.school_attendance WHERE class_id = '$K1')"

echo "== 11a. Excluir o membro × matricular"
base
run c11a $ADM "SELECT public.delete_member('$ALUNO')" $G1 "$(enroll $K1 $ALUNO)"
check "B esperou e recebe member_not_found" "SELECT $(waited "$TMP/c11a.B") AND $(grep -q 'member_not_found' "$TMP/c11a.B" && echo true || echo false)"
check "nenhuma matrícula" "SELECT ($(N_ENR $K1)) = 0"

echo "== 11b. Matricular × excluir o membro"
base
run c11b $G1 "$(enroll $K1 $ALUNO)" $ADM "SELECT public.delete_member('$ALUNO')"
check "as duas aceitas, B esperou" "SELECT $(is_ok "$TMP/c11b.A") AND $(is_ok "$TMP/c11b.B") AND $(waited "$TMP/c11b.B")"
check "a matrícula fica e some da view (ESC-33)" "SELECT ($(N_ENR $K1)) = 1 AND (SELECT deleted_at IS NOT NULL FROM public.members WHERE id = '$ALUNO')"

echo "== 12. Matricular × designar a mesma pessoa como professor (ESC-09)"
base
run c12 $G1 "$(enroll $K1 $ALUNO)" $G2 "$(swap $ALUNO)"
check "B esperou e é recusada" "SELECT $(waited "$TMP/c12.B") AND $(grep -q 'student_of_class' "$TMP/c12.B" && echo true || echo false)"
check "não é aluno e professor" "SELECT ($(N_ENR $K1)) = 1 AND (SELECT count(*) = 0 FROM public.school_class_teachers WHERE class_id = '$K1' AND member_id = '$ALUNO')"

prereq() { echo "SELECT public.save_school('$1', '$2', NULL, NULL, NULL, ARRAY[NULL, NULL]::text[], ARRAY['$3']::uuid[])"; }
echo "== 13. Ciclo de pré-requisitos montado por dois gestores (ESC-04)"
base
run c13 $G1 "$(prereq $SA 'ESC01 Conc A' $SB)" $G2 "$(prereq $SB 'ESC01 Conc B' $SA)"
check "B esperou e recebe prerequisite_cycle" "SELECT $(waited "$TMP/c13.B") AND $(has "$TMP/c13.B" prerequisite_cycle)"
check "uma aresta só" "SELECT count(*) = 1 FROM public.school_prerequisites WHERE school_id IN ('$SA','$SB')"

if [ "$FAILS" -eq 0 ]; then echo "RESULTADO: todos os cenários passaram"; exit 0; fi
echo "RESULTADO: $FAILS verificação(ões) falharam"; exit 1
