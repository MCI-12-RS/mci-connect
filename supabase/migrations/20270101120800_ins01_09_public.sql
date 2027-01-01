-- INS.01 (migration 9 de 10) — Inscrições: as RPCs da página pública. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (INS-24 a INS-27, P-TEC-1; DT-EE-19, DT-EE-21, DT-EE-22, DT-EE-23).
--
-- Só a service_role executa: quem chama é a Edge Function registration-public, que confere a proteção contra
-- robôs, passa a origem (CF-Connecting-IP) e mantém o tempo mínimo de resposta. Toda recusa volta como
-- resultado, e não como exceção, senão a contagem dos limites seria desfeita com ela. Exceção só para erro de
-- uso ou de infraestrutura.
--
--   registration_public_page(_kind, _id)
--     { result: ok, page } | { result: not_found }
--   registration_public_identify(_kind, _id, _cpf, _birth_date, _origin)
--     { result: ok, token, known, first_name, registration, blocked }
--     | { result: invalid, field, message } | { result: locked, retry_after_minutes, message } | not_found
--   registration_public_options(_token, _what, _g12_id, _patterns, _limit, _offset)
--     { result: ok, items } | { result: session_expired }        _what: couples | cells
--   registration_public_submit(_token, _kind, _id, _registration_id, _person, _consent_version, _origin)
--     { result: ok, created, first_name, registration }
--     | { result: refused, code, field, fields, message } | locked | session_expired
--   registration_public_status(_token, _kind, _id)
--     { result: ok, first_name, registration, receipt } | { result: session_expired }
--
-- P-TEC-1: CPF sem cadastro, data que não confere, cadastro sem data e cadastro excluído têm a mesma resposta
-- (known = false) e contam igual nos limites. A diferença só aparece no envio, com um texto só.
--
-- LIMITES, todos em 15 minutos e separados dos do login: 5 por CPF (registration_cpf), 50 identificações sem
-- correspondência por origem (registration_lookup) e 50 envios recusados por dados por origem
-- (registration_origin). Chegou ao limite: 15 minutos de bloqueio.
--
-- CREDENCIAL: 256 bits aleatórios, devolvidos uma vez; o banco guarda só o hash, por 60 minutos, e ela abre
-- só a inscrição daquela pessoa naquele alvo. CPF e data nunca são gravados nela, só o HMAC dos dois.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Limites
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.registration_origin_key(_origin text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF NOT coalesce(pg_input_is_valid(_origin, 'inet'), false) THEN
    RAISE EXCEPTION 'Inscrição: origem ausente ou inválida.' USING ERRCODE = '22023';
  END IF;
  RETURN private.sign_in_origin_key(_origin::inet);
END;
$$;

-- Até quando um dos limites bloqueia, ou nulo. Só lê.
CREATE OR REPLACE FUNCTION private.registration_blocked_until(_cpf text, _origin_kind text, _origin_key text)
RETURNS timestamptz
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT max(t.blocked_until)
    FROM private.sign_in_throttle t
   WHERE (   (t.kind = 'registration_cpf' AND t.key_hash = private.sign_in_key('registration_cpf', _cpf))
          OR (t.kind = _origin_kind AND t.key_hash = private.sign_in_key(_origin_kind, _origin_key)))
     AND t.blocked_until > clock_timestamp()
$$;

-- Conta um erro no CPF e na origem, nesta ordem, e devolve até quando bloqueou, se bloqueou.
CREATE OR REPLACE FUNCTION private.registration_count_error(_cpf text, _origin_kind text, _origin_key text)
RETURNS timestamptz
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  c_window constant interval := interval '15 minutes';
  _row private.sign_in_throttle;
  _k record;
  _full boolean;
  _until timestamptz;
BEGIN
  FOR _k IN SELECT * FROM (VALUES (1, 'registration_cpf', _cpf, 5), (2, _origin_kind, _origin_key, 50)) v (n, kind, value, max)
             ORDER BY n LOOP
    _row := private.throttle_lock(_k.kind, _k.value, c_window);
    _full := cardinality(_row.failures) + 1 >= _k.max;
    UPDATE private.sign_in_throttle t
       SET failures = CASE WHEN _full THEN '{}' ELSE t.failures || clock_timestamp() END,
           blocked_until = CASE WHEN _full THEN clock_timestamp() + c_window ELSE t.blocked_until END,
           expires_at = clock_timestamp() + c_window
     WHERE t.kind = _row.kind AND t.key_hash = _row.key_hash;
    IF _full THEN
      _until := clock_timestamp() + c_window;
    END IF;
  END LOOP;
  RETURN _until;
END;
$$;

-- ===========================================================================
-- 2. Credencial
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.registration_person_key(_cpf text, _birth_date date)
RETURNS bytea
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT private.sign_in_key('registration_person', public.normalize_digits(_cpf) || '|' || _birth_date::text) $$;

-- A credencial válida, com a linha travada, ou nula. _kind nulo: qualquer alvo (as opções não são de um alvo).
-- O cadastro é conferido num comando à parte, depois da trava: o envio simultâneo com a mesma credencial pode
-- tê-lo criado enquanto esta esperava.
CREATE OR REPLACE FUNCTION private.registration_session(_token text, _kind public.registration_target, _id uuid)
RETURNS private.registration_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _s private.registration_sessions;
BEGIN
  SELECT s.* INTO _s FROM private.registration_sessions s
   WHERE s.token_hash = sha256(convert_to(_token, 'UTF8'))
     AND s.expires_at > now()
     AND CASE WHEN _kind IS NULL THEN true WHEN _kind = 'class' THEN s.class_id = _id ELSE s.event_id = _id END
     FOR UPDATE;
  IF _s.member_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = _s.member_id AND m.deleted_at IS NULL) THEN
    RETURN NULL;
  END IF;
  RETURN _s;
END;
$$;

CREATE OR REPLACE FUNCTION private.first_name(_member_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$ SELECT split_part(btrim(m.name), ' ', 1) FROM public.members m WHERE m.id = _member_id $$;

-- ===========================================================================
-- 3. As RPCs
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.registration_public_page(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN p.page IS NULL THEN '{"result": "not_found"}'::jsonb
              ELSE jsonb_build_object('result', 'ok', 'page', p.page) END
    FROM (SELECT private.registration_page_json(_kind, _id) AS page) p
$$;

CREATE OR REPLACE FUNCTION public.registration_public_identify(
  _kind public.registration_target, _id uuid, _cpf text, _birth_date text, _origin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  _origin_key constant text := private.registration_origin_key(_origin);
  _digits constant text := public.normalize_digits(_cpf);
  _facts jsonb;
  _birth date;
  _until timestamptz;
  _member_id uuid;
  _token text;
BEGIN
  IF _kind IS NULL THEN
    RAISE EXCEPTION 'Inscrição: tipo ausente.' USING ERRCODE = '22023';
  END IF;
  _facts := private.registration_target_facts(_kind, _id);
  IF NOT coalesce((_facts ->> 'configured')::boolean, false) THEN
    RETURN '{"result": "not_found"}';
  END IF;
  IF NOT coalesce(public.is_valid_cpf(_cpf), false) THEN
    RETURN jsonb_build_object('result', 'invalid', 'field', 'cpf', 'message', 'Informe um CPF válido.');
  END IF;
  IF coalesce(_birth_date, '') !~ '^\d{4}-\d{2}-\d{2}$' OR NOT pg_input_is_valid(_birth_date, 'date')
     OR public.birth_date_problem(_birth_date::date, public.sp_today()) IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'invalid', 'field', 'birth_date', 'message', 'Confira a data de nascimento.');
  END IF;
  _birth := _birth_date::date;

  -- As travas dos dois limites antes de conferir: tentativas simultâneas contam uma a uma
  PERFORM private.throttle_lock('registration_cpf', _digits, interval '15 minutes');
  PERFORM private.throttle_lock('registration_lookup', _origin_key, interval '15 minutes');
  _until := private.registration_blocked_until(_digits, 'registration_lookup', _origin_key);
  IF _until IS NOT NULL THEN
    RETURN private.registration_locked_json(_until);
  END IF;

  SELECT m.id INTO _member_id FROM public.members m
   WHERE m.deleted_at IS NULL AND public.normalize_digits(m.cpf) = _digits AND m.birth_date = _birth;
  IF _member_id IS NULL THEN
    _until := private.registration_count_error(_digits, 'registration_lookup', _origin_key);
    IF _until IS NOT NULL THEN
      RETURN private.registration_locked_json(_until);
    END IF;
  ELSE
    UPDATE private.sign_in_throttle t SET failures = '{}'
     WHERE t.kind = 'registration_cpf' AND t.key_hash = private.sign_in_key('registration_cpf', _digits);
  END IF;

  _token := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO private.registration_sessions (token_hash, class_id, event_id, person_key, member_id, expires_at)
  VALUES (sha256(convert_to(_token, 'UTF8')), CASE WHEN _kind = 'class' THEN _id END, CASE WHEN _kind = 'event' THEN _id END,
          private.registration_person_key(_cpf, _birth), _member_id, now() + interval '60 minutes');
  RETURN jsonb_build_object(
    'result', 'ok', 'token', _token, 'known', _member_id IS NOT NULL, 'first_name', private.first_name(_member_id),
    'registration', private.registration_situation_json(private.registration_current(_kind, _id, _member_id)),
    'blocked', private.registration_block_rule(
                 _facts, private.registration_person_facts(_kind, _id, _member_id, NULL, _birth), 'public'));
END;
$$;

CREATE OR REPLACE FUNCTION public.registration_public_options(
  _token text, _what text, _g12_id uuid DEFAULT NULL, _patterns text[] DEFAULT '{}', _limit integer DEFAULT 21,
  _offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _search constant text[] := private.registration_patterns(_patterns);
  _n constant integer := least(greatest(coalesce(_limit, 21), 1), 101);
  _from constant integer := greatest(coalesce(_offset, 0), 0);
  _items jsonb;
BEGIN
  IF (private.registration_session(_token, NULL, NULL)).token_hash IS NULL THEN
    RETURN '{"result": "session_expired"}';
  END IF;
  IF _what = 'couples' THEN
    SELECT jsonb_agg(jsonb_build_object('g12_id', x.g12_id, 'name', x.name) ORDER BY x.sort_name, x.g12_id) INTO _items
      FROM (SELECT c.g12_id, c.name, public.search_normalize(c.name) COLLATE "C" AS sort_name
              FROM private.registration_g12_couples(_search) c
             ORDER BY 3, 1 LIMIT _n OFFSET _from) x;
  ELSIF _what = 'cells' THEN
    SELECT jsonb_agg(jsonb_build_object('cell_id', x.cell_id, 'leader_name', x.leader_name, 'meeting_day', x.meeting_day,
                                        'neighborhood', x.neighborhood) ORDER BY x.sort_name, x.day, x.cell_id) INTO _items
      FROM (SELECT c.*, public.search_normalize(c.leader_name) COLLATE "C" AS sort_name,
                   public.weekday_index(c.meeting_day) AS day
              FROM private.registration_g12_cells(_g12_id) c
             WHERE public.search_normalize(concat_ws(' ', c.leader_name, c.neighborhood)) LIKE ALL (_search)
             ORDER BY sort_name, day, c.cell_id LIMIT _n OFFSET _from) x;
  ELSE
    RAISE EXCEPTION 'Inscrição: opção desconhecida.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('result', 'ok', 'items', coalesce(_items, '[]'::jsonb));
END;
$$;

-- _person só para quem não foi reconhecido (known = false): os dados da INS-25, com o CPF e a data de novo,
-- iguais aos da identificação. De quem foi reconhecido, nada é lido nem alterado.
CREATE OR REPLACE FUNCTION public.registration_public_submit(
  _token text, _kind public.registration_target, _id uuid, _registration_id uuid, _person jsonb,
  _consent_version text, _origin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  _origin_key constant text := private.registration_origin_key(_origin);
  _session constant private.registration_sessions := private.registration_session(_token, _kind, _id);
  _digits constant text := public.normalize_digits(_person ->> 'cpf');
  _confirmed boolean;
  _until timestamptz;
  _result record;
  _message text;
  _hint text;
  _raw text;
  _detail jsonb;
BEGIN
  IF _session.token_hash IS NULL THEN
    RETURN '{"result": "session_expired"}';
  END IF;
  IF _registration_id IS NULL OR _kind IS NULL THEN
    RAISE EXCEPTION 'Inscrição: id ou tipo ausente.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(_consent_version, '') !~ '^[a-z0-9][a-z0-9._-]{0,39}$' THEN
    RETURN jsonb_build_object('result', 'refused', 'code', 'consent_required', 'field', 'consent', 'fields', NULL,
                              'message', 'Para se inscrever, autorize o uso dos dados.');
  END IF;

  -- Os dados são os da identificação? Então as travas dos dois limites, na ordem da contagem e até o fim: envios
  -- simultâneos contam um a um. Fora do bloco abaixo, senão a recusa as soltaria antes da contagem.
  IF _session.member_id IS NULL THEN
    _confirmed := CASE WHEN pg_input_is_valid(_person ->> 'birth_date', 'date') THEN
      coalesce(private.registration_person_key(_digits, (_person ->> 'birth_date')::date) = _session.person_key, false)
      ELSE false END;
    IF _confirmed THEN
      PERFORM private.throttle_lock('registration_cpf', _digits, interval '15 minutes');
      PERFORM private.throttle_lock('registration_origin', _origin_key, interval '15 minutes');
      _until := private.registration_blocked_until(_digits, 'registration_origin', _origin_key);
      IF _until IS NOT NULL THEN
        RETURN private.registration_locked_json(_until);
      END IF;
    END IF;
  END IF;

  BEGIN
    -- O autor, na Auditoria e na autoria, só nesta transação (DT-EE-09)
    PERFORM set_config('mci.actor_kind', 'registration_page', true);
    IF _session.member_id IS NULL THEN
      _person := private.registration_person_input(_person, 'public');
      IF NOT _confirmed THEN
        PERFORM set_config('mci.actor_kind', '', true);
        RETURN '{"result": "session_expired"}';
      END IF;
    END IF;
    SELECT c.registration, c.created INTO _result
      FROM private.registration_create(_registration_id, _kind, _id, 'public', NULL, _session.member_id,
             CASE WHEN _session.member_id IS NULL THEN _person END, _consent_version) c;
    PERFORM set_config('mci.actor_kind', '', true);
  EXCEPTION WHEN invalid_parameter_value THEN                       -- app_error: nada do envio fica gravado
    GET STACKED DIAGNOSTICS _message = MESSAGE_TEXT, _hint = PG_EXCEPTION_HINT, _raw = PG_EXCEPTION_DETAIL;
    IF _hint IS DISTINCT FROM 'app_error' THEN
      RAISE;
    END IF;
    _detail := _raw::jsonb;
  END;

  IF _detail IS NOT NULL THEN
    IF _session.member_id IS NULL AND _detail ->> 'code' IN ('not_confirmed', 'value_in_use') THEN          -- DT-EE-21
      _until := private.registration_count_error(_digits, 'registration_origin', _origin_key);
      IF _until IS NOT NULL THEN
        RETURN private.registration_locked_json(_until);
      END IF;
    END IF;
    RETURN private.registration_refused_json(_detail, _message);
  END IF;

  UPDATE private.registration_sessions s SET member_id = (_result.registration).member_id
   WHERE s.token_hash = _session.token_hash AND s.member_id IS NULL;
  RETURN jsonb_build_object(
    'result', 'ok', 'created', _result.created, 'first_name', private.first_name((_result.registration).member_id),
    'registration', private.registration_situation_json(_result.registration));
END;
$$;

CREATE OR REPLACE FUNCTION public.registration_public_status(_token text, _kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _session constant private.registration_sessions := private.registration_session(_token, _kind, _id);
  _r public.registrations;
  _name text;
BEGIN
  IF _session.token_hash IS NULL OR _kind IS NULL THEN
    RETURN '{"result": "session_expired"}';
  END IF;
  _r := private.registration_current(_kind, _id, _session.member_id);
  _name := private.first_name(_session.member_id);
  RETURN jsonb_build_object('result', 'ok', 'first_name', _name, 'registration', private.registration_situation_json(_r),
                            'receipt', private.registration_receipt_json(_r, _name));
END;
$$;

-- ===========================================================================
-- 4. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_origin_key(text)', 'private.registration_blocked_until(text, text, text)',
    'private.registration_count_error(text, text, text)', 'private.registration_person_key(text, date)',
    'private.registration_session(text, public.registration_target, uuid)', 'private.first_name(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  FOREACH _f IN ARRAY ARRAY[
    'public.registration_public_page(public.registration_target, uuid)',
    'public.registration_public_identify(public.registration_target, uuid, text, text, text)',
    'public.registration_public_options(text, text, uuid, text[], integer, integer)',
    'public.registration_public_submit(text, public.registration_target, uuid, uuid, jsonb, text, text)',
    'public.registration_public_status(text, public.registration_target, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', _f);
  END LOOP;
END;
$$;
