-- INS.02 (migration 2 de 3) — Inscrições: o cadastro que nasceu entre identificar e enviar. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (INS-25, P-TEC-1; DT-EE-22, DT-EE-23).
--
-- Quem ainda não tem cadastro pode identificar-se em dois eventos, em duas abas, e enviar os dois: o primeiro
-- envio cria o cadastro, e a credencial do segundo continua sem ele. registration_public_submit passa a
-- procurar o cadastro de novo, pelo CPF e pela data, antes de criar. A assinatura e o contrato não mudam.
--
-- O que isso revela é o que uma identificação nova já revelaria: a busca é a mesma da
-- registration_public_identify, só com o CPF e a data que a credencial confirma, e quem os tem recebe dela o
-- primeiro nome e a inscrição. Quando não confere, o envio segue como antes, com a mesma resposta e a mesma
-- contagem. A trava do limite por CPF, pega antes, põe em fila os envios simultâneos da mesma pessoa.
--
-- Muda só: _member_id, a busca depois da conferência dos dados e a chamada da registration_create.
--
-- Pode rodar de novo sem erro.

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
  _member_id uuid := _session.member_id;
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
      SELECT m.id INTO _member_id FROM public.members m
       WHERE m.deleted_at IS NULL AND public.normalize_digits(m.cpf) = _digits
         AND m.birth_date = (_person ->> 'birth_date')::date;
    END IF;
    SELECT c.registration, c.created INTO _result
      FROM private.registration_create(_registration_id, _kind, _id, 'public', NULL, _member_id,
             CASE WHEN _member_id IS NULL THEN _person END, _consent_version) c;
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
