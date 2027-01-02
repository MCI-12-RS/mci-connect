#!/usr/bin/env bash
# INS.02: corridas da imagem contra a limpeza das órfãs e das duas abas da página de inscrição.
# Spec: docs/specs/escolas-e-eventos.md (repositório apps-mci), ESC-40, EVT-04, INS-26, DT-EE-29.
#
# Em cada cenário a sessão A chama a RPC e segura a transação com pg_sleep; a B começa 1 s depois. Conferem-se
# o resultado das duas, se a B esperou (ou não), a falta de deadlock e o estado final.
#
# Usa só dados fictícios, apagados no fim. Banco local, nunca o remoto:
#   PSQL="docker exec -i supabase_db_<projeto> psql -U postgres" supabase/tests/concurrency/ins02_concurrency.sh
# Sai com código 1 se algum cenário falhar.
set -uo pipefail

PSQL=${PSQL:-"docker exec -i supabase_db_mci-connect psql -U postgres"}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/ins02conc.XXXXXX")
FAILS=0
q() { $PSQL -X -q -At -v ON_ERROR_STOP=1 -c "$1"; }

# Ids: 1 administrador, 2 escola, 3 e 4 eventos
m() { printf '15d0c0de-0000-0000-0000-%012d' "$1"; }
ADM=$(m 1); ESC=$(m 2); EV1=$(m 3); EV2=$(m 4)
CPF=52998224725   # fictício, com dígitos válidos
IMG="schools/$(m 9).jpg"

cleanup() {
  $PSQL -X -q >/dev/null 2>&1 <<SQL
BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id FROM public.members WHERE id::text LIKE '15d0c0de%' OR registration_source_id::text LIKE '15d0c0de%';
CREATE TEMP TABLE regs ON COMMIT DROP AS SELECT id FROM public.registrations WHERE event_id::text LIKE '15d0c0de%';
DELETE FROM public.events WHERE entity_id IN (SELECT id FROM gone UNION SELECT id FROM regs) OR actor_user_id::text LIKE '15d0c0de%' OR entity_id::text LIKE '15d0c0de%';
DELETE FROM private.registration_sessions WHERE event_id::text LIKE '15d0c0de%';
DELETE FROM private.sign_in_throttle WHERE kind LIKE 'registration%';
DELETE FROM private.receipt_counters WHERE prefix = 'ZZCOM';
DELETE FROM public.receipts WHERE registration_id IN (SELECT id FROM regs);
DELETE FROM public.registrations WHERE id IN (SELECT id FROM regs);
DELETE FROM public.registration_prices WHERE settings_id::text LIKE '15d0c0de%';
DELETE FROM public.registration_settings WHERE id::text LIKE '15d0c0de%';
DELETE FROM public.church_events WHERE id::text LIKE '15d0c0de%';
DELETE FROM public.school_lessons WHERE school_id = '$ESC';
DELETE FROM public.schools WHERE id = '$ESC';
DELETE FROM private.uploaded_images WHERE uploaded_by = '$ADM';
DELETE FROM public.members WHERE id IN (SELECT id FROM gone);
DELETE FROM private.member_hierarchy h WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = h.member_id);
DELETE FROM auth.sessions WHERE user_id::text LIKE '15d0c0de%';
DELETE FROM auth.users WHERE id::text LIKE '15d0c0de%';
COMMIT;
SQL
}
trap 'cleanup; rm -rf "$TMP"' EXIT

seed() {
  cleanup
  q "INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp, role_id) VALUES
       ('$ADM', 'INS02 Conc Adão', 'M', true, false, '51920700001', (SELECT id FROM public.roles WHERE is_system));
     INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('$ADM', 'ins02conc@teste.invalid', now());
     INSERT INTO auth.sessions (id, user_id) VALUES ('$ADM', '$ADM');
     UPDATE public.members SET auth_user_id = id WHERE id = '$ADM';
     INSERT INTO public.schools (id, name) VALUES ('$ESC', 'INS02 Conc Escola');
     INSERT INTO private.uploaded_images (path, uploaded_by, created_at) VALUES ('$IMG', '$ADM', now() - interval '25 hours');
     INSERT INTO public.church_events (id, title, description, starts_at, receipt_prefix) VALUES
       ('$EV1', 'INS02 Conc Um', 'x', now() + interval '10 days', 'ZZCOM'), ('$EV2', 'INS02 Conc Dois', 'x', now() + interval '10 days', 'ZZCOM');
     INSERT INTO public.registration_settings (id, event_id, is_open, accepts_guests) VALUES ('$(m 13)', '$EV1', true, true), ('$(m 14)', '$EV2', true, true);
     INSERT INTO public.registration_prices (settings_id, position, amount) SELECT id, 1, 0 FROM public.registration_settings WHERE id::text LIKE '15d0c0de%';" >/dev/null
}

# run <arquivo> <segundos segurando> <quem; vazio = service_role> <sql>
run() {
  local t0 t1 claims role=authenticated; t0=$(date +%s%N)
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
  t1=$(date +%s%N); echo $(((t1 - t0) / 1000000)) >"$TMP/$1.ms"
}

# scenario <nome> <quem A> <sql A> <quem B> <sql B> <regex de A> <regex de B> <B espera: sim ou nao> <consulta do estado> <estado>
scenario() {
  run a 3 "$2" "$3" & sleep 1; run b 0 "$4" "$5"; wait
  local state ms ok=1; state=$(q "$9"); ms=$(cat "$TMP/b.ms")
  grep -Eq "$6" "$TMP/a" || ok=0
  grep -Eq "$7" "$TMP/b" || ok=0
  grep -q '40P01' "$TMP/a" "$TMP/b" && ok=0
  if [ "$8" = sim ]; then [ "$ms" -ge 1200 ] || ok=0; else [ "$ms" -lt 1200 ] || ok=0; fi
  [ "$state" = "${10}" ] || ok=0
  if [ $ok = 1 ]; then echo "ok   $1"; else echo "FALHA $1 (estado: $state; B: $ms ms)"; cat "$TMP/a" "$TMP/b"; FAILS=$((FAILS + 1)); fi
}

SAVE="SELECT 'salva=' || (public.save_school('$ESC', 'INS02 Conc Escola', NULL, '#112233', '#445566', ARRAY['Um'], '{}', NULL, '$IMG') = '$ESC')"
CLAIM="SELECT 'limpas=' || ('$IMG' = ANY (public.entity_image_orphans_claim(100)))"
IMAGE="SELECT (SELECT coalesce(image_path, '-') FROM public.schools WHERE id = '$ESC') || '|' || (SELECT (discarded_at IS NOT NULL)::text FROM private.uploaded_images WHERE path = '$IMG')"

seed
scenario "salvar e a limpeza ao mesmo tempo: a limpeza não espera e a imagem fica" "$ADM" "$SAVE" "" "$CLAIM" 'salva=true' 'limpas=false' nao "$IMAGE" "$IMG|false"

seed
scenario "a limpeza e salvar ao mesmo tempo: quem salva espera e é recusado" "" "$CLAIM" "$ADM" "$SAVE" 'limpas=true' 'image_not_found' sim "$IMAGE" "-|true"

seed
scenario "duas limpezas ao mesmo tempo: a segunda não espera nem repete" "" "$CLAIM" "" "$CLAIM" 'limpas=true' 'limpas=false' nao "$IMAGE" "-|true"

# Duas abas da mesma pessoa nova, cada uma com a credencial do seu evento
identify() { q "SELECT public.registration_public_identify('event', '$1', '$CPF', '2000-01-15', '203.0.113.77') ->> 'token'"; }
PERSON="'{\"name\": \"Nova Pessoa\", \"gender\": \"F\", \"birth_date\": \"2000-01-15\", \"cpf\": \"$CPF\", \"mobile_whatsapp\": \"51920700009\", \"declared_guest\": true}'"
send() { echo "SELECT 'r=' || (r ->> 'result') || '/' || (r ->> 'created') || '/' || (r ->> 'first_name') FROM public.registration_public_submit('$1', 'event', '$2', gen_random_uuid(), $PERSON, 'v1', '203.0.113.77') r"; }
seed
TOKEN1=$(identify "$EV1"); TOKEN2=$(identify "$EV2")
scenario "duas abas da mesma pessoa nova: um cadastro, duas inscrições" "" "$(send "$TOKEN1" "$EV1")" "" "$(send "$TOKEN2" "$EV2")" 'r=ok/true/Nova' 'r=ok/true/Nova' sim \
  "SELECT (SELECT count(*) FROM public.members WHERE cpf = '$CPF') || '|' || (SELECT count(*) FROM public.registrations WHERE event_id IN ('$EV1', '$EV2') AND status = 'confirmed')" '1|2'

[ $FAILS = 0 ] && echo "ins02: todos os cenários passaram" || echo "ins02: $FAILS cenário(s) falharam"
exit $((FAILS > 0))
