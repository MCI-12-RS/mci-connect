-- INS.01 (migration 8 de 10) — Eventos e inscrições: escrita com sessão. Ver docs/specs/escolas-e-eventos.md
-- no repositório apps-mci (GER-02, EVT-03, EVT-05 a EVT-07, ESC-16, ESC-31, ESC-39, INS-09 a INS-15, INS-28;
-- DT-EE-15, DT-EE-17, DT-EE-18).
--
-- Conteúdo:
--   1. Travas de uma inscrição, na ordem da migration 5.
--   2. Eventos: save_church_event, cancel_church_event e delete_church_event.
--   3. registration_submit: "Para mim", "Para outra pessoa" e "Inscrever pessoa".
--   4. Gestor: registration_approve, registration_refuse, registration_cancel e cancel_class_registrations.
--
-- Recusas: 42501 só para falta de permissão, sempre antes de validar; as regras, no formato app_error, com
-- field quando o erro é de um campo. O valor maior que zero é recusado até os pagamentos serem configurados
-- (registration_assert_payments, migration 4).
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Travas de uma inscrição
-- ===========================================================================
-- Trava o alvo, o membro, (membro, escola) e a inscrição, e a devolve como ficou. Quem não gerencia o alvo
-- recebe 42501; quem gerencia, "não encontrada".
CREATE OR REPLACE FUNCTION private.registration_lock(_id uuid, _me uuid)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _r public.registrations;
  _class public.school_classes;
  _target_found boolean := false;
BEGIN
  SELECT r.* INTO _r FROM public.registrations r WHERE r.id = _id AND r.deleted_at IS NULL;
  IF _me IS NULL
     OR NOT (CASE WHEN _r.class_id IS NOT NULL THEN public.viewer_has('manage_schools')
                  WHEN _r.event_id IS NOT NULL THEN public.viewer_has('manage_events')
                  ELSE public.viewer_has('manage_schools') OR public.viewer_has('manage_events') END) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF _r.class_id IS NOT NULL THEN
    SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _r.class_id AND c.deleted_at IS NULL FOR NO KEY UPDATE;
    _target_found := FOUND;
  ELSIF _r.event_id IS NOT NULL THEN
    PERFORM 1 FROM public.church_events e WHERE e.id = _r.event_id AND e.deleted_at IS NULL FOR NO KEY UPDATE;
    _target_found := FOUND;
  END IF;
  IF _target_found THEN
    PERFORM private.school_lock_members(ARRAY[_r.member_id], _me, _class.school_id);
    SELECT r.* INTO _r FROM public.registrations r WHERE r.id = _id AND r.deleted_at IS NULL FOR UPDATE;
  END IF;
  IF NOT _target_found OR _r.id IS NULL THEN
    PERFORM public._del_raise('registration_not_found', 'Inscrição não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  IF NOT private.registration_is_active(_r.status, _r.expires_at, _r.deleted_at) THEN
    PERFORM public._del_raise('registration_not_active', 'Esta inscrição não está mais ativa. Atualize a lista.');
  END IF;
  RETURN _r;
END;
$$;

-- ===========================================================================
-- 2. Eventos
-- ===========================================================================
-- Datas e horas em Brasília, sem segundos. _registration: a configuração (INS-01), obrigatória ao criar; nula
-- na edição, não muda. Duplicar é criar: a tela preenche, e nada liga a cópia ao original (GER-04).
CREATE OR REPLACE FUNCTION public.save_church_event(
  _id uuid, _title text, _description text, _starts_at timestamp, _ends_at timestamp, _location text,
  _image_path text, _receipt_prefix text, _registration jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _creating constant boolean := _id IS NULL;
  _eid uuid := _id;
  _old public.church_events;
  _start timestamptz;
  _end timestamptz;
  _set jsonb;
  _locked_field text;
BEGIN
  PERFORM private.registration_assert_manager('event');
  IF _creating AND NOT public.viewer_has('create_events') THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;

  -- Forma
  _title := private.school_text(_title);
  _description := private.school_text(_description);
  _location := private.school_text(_location);
  IF _title IS NULL THEN
    PERFORM public._del_raise('event_title_required', 'Informe o título do evento.', '{"field": "title"}');
  END IF;
  PERFORM private.school_assert_length(_title, 120, 'O título', 'title');
  IF _description IS NULL THEN
    PERFORM public._del_raise('event_description_required', 'Informe a descrição do evento.', '{"field": "description"}');
  END IF;
  PERFORM private.school_assert_length(_description, 5000, 'A descrição', 'description');
  PERFORM private.school_assert_length(_location, 200, 'O local', 'location');
  _receipt_prefix := private.receipt_prefix_input(_receipt_prefix);
  IF NOT coalesce(isfinite(_starts_at), false) THEN
    PERFORM public._del_raise('event_start_required', 'Informe a data e o horário de início.', '{"field": "starts_at"}');
  END IF;
  IF NOT isfinite(_ends_at) THEN
    PERFORM public._del_raise('event_end_invalid', 'Data de término inválida.', '{"field": "ends_at"}');
  END IF;
  _start := public.sp_instant(date_trunc('minute', _starts_at));
  _end := public.sp_instant(date_trunc('minute', _ends_at));
  IF _end < _start THEN
    PERFORM public._del_raise('event_period_invalid', 'O término não pode ser anterior ao início.', '{"field": "ends_at"}');
  END IF;

  IF NOT _creating THEN
    SELECT e.* INTO _old FROM public.church_events e WHERE e.id = _eid AND e.deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM private.registration_raise_target_not_found('event');
    END IF;
    IF _old.cancelled_at IS NOT NULL THEN
      PERFORM public._del_raise('event_cancelled', 'Este evento foi cancelado.');
    END IF;
    IF _old.starts_at <= now() THEN                                                    -- EVT-05
      _locked_field := CASE
        WHEN _start <> _old.starts_at THEN 'starts_at'
        WHEN _location IS DISTINCT FROM _old.location THEN 'location'
        WHEN _receipt_prefix IS DISTINCT FROM _old.receipt_prefix THEN 'receipt_prefix'
        WHEN private.registration_settings_differ(private.registration_settings_json('event', _eid), _registration)
          THEN 'registration' END;
      IF _locked_field IS NOT NULL THEN
        PERFORM public._del_raise('event_started', 'O evento já começou.', jsonb_build_object('field', _locked_field));
      END IF;
    END IF;
  END IF;
  IF _start IS DISTINCT FROM _old.starts_at AND _start <= now() THEN                   -- EVT-03, EVT-05
    PERFORM public._del_raise('event_start_past', 'O início precisa ser no futuro.', '{"field": "starts_at"}');
  END IF;
  PERFORM private.image_path_assert(_image_path, _old.image_path);

  IF _creating THEN
    INSERT INTO public.church_events (title, description, starts_at, ends_at, location, image_path, receipt_prefix)
    VALUES (_title, _description, _start, _end, _location, _image_path, _receipt_prefix)
    RETURNING id INTO _eid;
  ELSE
    UPDATE public.church_events e
       SET title = _title, description = _description, starts_at = _start, ends_at = _end, location = _location,
           image_path = _image_path, receipt_prefix = _receipt_prefix
     WHERE e.id = _eid;
    -- O início também expira a que aguarda pagamento (INS-15).
    UPDATE public.registrations r SET expires_at = _start
     WHERE r.event_id = _eid AND r.status = 'pending_payment' AND r.expires_at > _start AND r.deleted_at IS NULL;
  END IF;

  IF _creating OR _old.starts_at > now() THEN
    _set := private.registration_settings_save('event', _eid, _registration, _starts_at::date, _starts_at::date);
  END IF;
  IF _set IS NOT NULL THEN
    PERFORM private.school_audit_children('church_event', _eid, jsonb_build_object('registration', _set));
  END IF;
  RETURN _eid;
END;
$$;

-- EVT-06, INS-15: cancela as que não foram pagas e, na turma, tira os alunos que vieram delas. As pagas ficam
-- Confirmadas até a devolução, e a do aluno aprovado também fica. Quem chama já travou o alvo.
CREATE OR REPLACE FUNCTION private.registration_cancel_all(_kind public.registration_target, _id uuid, _me uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _school uuid := (SELECT c.school_id FROM public.school_classes c WHERE _kind = 'class' AND c.id = _id);
  _member_ids uuid[];
  _r record;
  _cancelled integer := 0;
  _students integer := 0;
  _paid integer := 0;
  _approved integer := 0;
BEGIN
  PERFORM private.registration_expire_target(_kind, _id);
  SELECT private.school_ids(array_agg(r.member_id)) INTO _member_ids
    FROM public.registrations r
   WHERE CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
     AND r.status IN ('pending_payment', 'confirmed') AND r.deleted_at IS NULL;
  PERFORM private.school_lock_members(_member_ids, _me, _school);
  FOR _r IN
    SELECT r.id, e.id AS enrollment_id, e.status AS enrollment_status, private.registration_refund_due(r.id) AS paid
      FROM public.registrations r
      LEFT JOIN public.school_enrollments e ON e.id = r.enrollment_id AND e.deleted_at IS NULL
     WHERE CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
       AND r.status IN ('pending_payment', 'confirmed') AND r.deleted_at IS NULL
     ORDER BY r.id
       FOR UPDATE OF r
  LOOP
    IF _r.paid THEN
      _paid := _paid + 1;
    ELSIF _r.enrollment_status = 'approved' THEN
      _approved := _approved + 1;
    ELSE
      PERFORM private.registration_cancel_row(_r.id, _me);
      _cancelled := _cancelled + 1;
      _students := _students + (_r.enrollment_id IS NOT NULL)::int;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('cancelled', _cancelled, 'students_removed', _students, 'paid_kept', _paid,
                            'approved_kept', _approved);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_church_event(_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.registration_assert_manager('event');
  _old public.church_events;
BEGIN
  SELECT e.* INTO _old FROM public.church_events e WHERE e.id = _id AND e.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM private.registration_raise_target_not_found('event');
  END IF;
  IF _old.cancelled_at IS NOT NULL THEN
    PERFORM public._del_raise('event_cancelled', 'Este evento foi cancelado.');
  END IF;
  UPDATE public.church_events e SET cancelled_at = now(), cancelled_by = _me WHERE e.id = _id;
  RETURN private.registration_cancel_all('event', _id, _me);
END;
$$;

-- EVT-07, GER-02: excluir exige também "Criar Eventos".
CREATE OR REPLACE FUNCTION public.delete_church_event(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.registration_assert_manager('event');
  IF NOT public.viewer_has('create_events') THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.church_events e WHERE e.id = _id AND e.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM private.registration_raise_target_not_found('event');
  END IF;
  PERFORM private.registration_expire_target('event', _id);
  IF EXISTS (SELECT 1 FROM public.registrations r
              WHERE r.event_id = _id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)) THEN
    PERFORM public._del_raise('event_has_registrations', 'Cancele as inscrições antes de excluir.');
  END IF;
  UPDATE public.church_events e SET deleted_at = now() WHERE e.id = _id;
END;
$$;

-- ===========================================================================
-- 3. Inscrever (INS-09, INS-11, INS-28)
-- ===========================================================================
-- _id: gerado ao abrir o formulário; o reenvio devolve a mesma inscrição (created = false).
--   self   só _kind e _target_id: o próprio, com o cadastro como está. A tela salva antes o que mudou.
--   other  _person, e a declaração de autorização em _consent_version.
--   staff  o gestor do alvo ou o professor da turma: _member_id (um cadastro) ou _person com a declaração. O
--          professor escolhe pelo nome só entre os membros; quem está em consolidação, pelo CPF.
-- { result: ok, created, registration }. Com _person, a recusa que depende dos cadastros volta como resultado,
-- { result: refused, code, field, fields, message }, e conta para quem envia: 20 por hora, e a seguinte é
-- { result: locked, retry_after_minutes, message }. As demais recusas são exceções, como nas outras RPCs.
-- _person: name, gender, birth_date, cpf e, opcionais, mobile_whatsapp, email, zip_code, street, number,
-- complement, neighborhood, city, state, ministry_g12_id, declared_guest e cell_id.
CREATE OR REPLACE FUNCTION public.registration_submit(
  _id uuid, _kind public.registration_target, _target_id uuid, _channel public.registration_channel,
  _member_id uuid DEFAULT NULL, _person jsonb DEFAULT NULL, _consent_version text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
  c_limit constant integer := 20;
  c_window constant interval := interval '1 hour';
  _row private.sign_in_throttle;
  _role text;
  _result record;
  _message text;
  _hint text;
  _raw text;
BEGIN
  IF _me IS NULL THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF _channel = 'staff' THEN
    _role := private.registration_assert_staff(_kind, _target_id);
  END IF;
  _person := nullif(_person, 'null'::jsonb);
  IF _id IS NULL OR _kind IS NULL OR _target_id IS NULL OR _channel IS NULL OR _channel = 'public'
     OR (_channel = 'self' AND (_member_id IS NOT NULL OR _person IS NOT NULL))
     OR (_channel = 'other' AND (_member_id IS NOT NULL OR _person IS NULL))
     OR (_channel = 'staff' AND num_nonnulls(_member_id, _person) <> 1) THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados enviados.');
  END IF;
  IF _person IS NOT NULL THEN
    _person := private.registration_person_input(_person, _channel);
    IF coalesce(_consent_version, '') !~ '^[a-z0-9][a-z0-9._-]{0,39}$' THEN
      PERFORM public._del_raise('consent_required', 'Confirme que você tem autorização desta pessoa.', '{"field": "consent"}');
    END IF;
  ELSE
    _consent_version := NULL;
  END IF;
  IF _role = 'teacher' AND EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.in_consolidation) THEN
    PERFORM public._del_raise('person_not_found', 'Pessoa não encontrada.', '{"field": "member_id"}');
  END IF;

  IF _person IS NULL THEN
    SELECT c.registration, c.created INTO _result
      FROM private.registration_create(_id, _kind, _target_id, _channel, _me,
             CASE WHEN _channel = 'self' THEN _me ELSE _member_id END, NULL, NULL) c;
  ELSE
    -- A trava do limite fica até o fim: envios simultâneos da mesma pessoa contam um a um
    _row := private.throttle_lock('registration_submit', _me::text, c_window);
    IF cardinality(_row.failures) >= c_limit THEN
      RETURN private.registration_locked_json(_row.failures[1] + c_window);
    END IF;
    BEGIN
      SELECT c.registration, c.created INTO _result
        FROM private.registration_create(_id, _kind, _target_id, _channel, _me, NULL, _person, _consent_version) c;
    EXCEPTION WHEN invalid_parameter_value THEN                     -- app_error: nada do envio fica gravado
      GET STACKED DIAGNOSTICS _message = MESSAGE_TEXT, _hint = PG_EXCEPTION_HINT, _raw = PG_EXCEPTION_DETAIL;
      IF _hint IS DISTINCT FROM 'app_error' THEN
        RAISE;
      END IF;
      UPDATE private.sign_in_throttle t
         SET failures = t.failures || clock_timestamp(), expires_at = clock_timestamp() + c_window
       WHERE t.kind = _row.kind AND t.key_hash = _row.key_hash;
      RETURN private.registration_refused_json(_raw::jsonb, _message);
    END;
  END IF;
  -- O professor não vê valor, número nem forma (ESC-16).
  RETURN jsonb_build_object(
    'result', 'ok', 'created', _result.created,
    'registration', private.registration_situation_json(_result.registration)
                    - CASE WHEN _role = 'teacher' THEN ARRAY['amount', 'receipt_number', 'receipt_method'] ELSE '{}'::text[] END);
END;
$$;

-- ===========================================================================
-- 4. O que só o gestor faz (INS-15, ESC-39)
-- ===========================================================================
-- Aprova a matrícula de uma ou várias, tudo ou nada. Serve à que aguarda aprovação e à pendente.
CREATE OR REPLACE FUNCTION public.registration_approve(_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.registration_assert_manager('class');
  _list constant uuid[] := private.school_ids(_ids);
  _class public.school_classes;
  _member_ids uuid[];
  _items jsonb;
  _count integer;
BEGIN
  IF cardinality(_list) = 0 THEN
    PERFORM public._del_raise('registrations_required', 'Escolha pelo menos uma inscrição.', '{"field": "ids"}');
  ELSIF cardinality(_list) > 1000 THEN
    PERFORM public._del_raise('too_many_registrations', 'Aprove no máximo 1000 matrículas por vez.', '{"field": "ids"}');
  END IF;
  IF (SELECT count(DISTINCT r.class_id) FROM public.registrations r WHERE r.id = ANY (_list)) > 1 THEN
    PERFORM public._del_raise('invalid_input', 'Escolha inscrições de uma turma só.', '{"field": "ids"}');
  END IF;
  SELECT c.* INTO _class FROM public.school_classes c
   WHERE c.id = (SELECT r.class_id FROM public.registrations r WHERE r.id = ANY (_list) AND r.class_id IS NOT NULL LIMIT 1)
     AND c.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('registration_not_found', 'Inscrição não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  SELECT private.school_ids(array_agg(r.member_id)) INTO _member_ids
    FROM public.registrations r WHERE r.id = ANY (_list) AND r.class_id = _class.id;
  PERFORM private.school_lock_members(_member_ids, _me, _class.school_id);
  PERFORM 1 FROM public.registrations r WHERE r.id = ANY (_list) AND r.class_id = _class.id ORDER BY r.id FOR UPDATE;

  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'code', p.code, 'message', p.message)
                   ORDER BY p.name NULLS LAST, p.id, p.n) INTO _items
    FROM (SELECT t.id, m.name, 0 AS n, 'not_awaiting' AS code,
                 'Esta inscrição não está mais aguardando a matrícula. Atualize a lista.' AS message
            FROM unnest(_list) t (id)
            LEFT JOIN public.registrations r ON r.id = t.id AND r.class_id = _class.id AND r.deleted_at IS NULL
            LEFT JOIN public.members m ON m.id = r.member_id
           WHERE r.enrollment_step IS NULL OR r.enrollment_step = 'enrolled'
          UNION ALL
          SELECT r.id, x.name, x.n, x.code, x.message
            FROM private.school_enrollment_problems(_class, _member_ids, false) x
            JOIN public.registrations r ON r.member_id = x.member_id AND r.class_id = _class.id AND r.id = ANY (_list)
           WHERE r.enrollment_step IN ('awaiting_approval', 'pending')) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('ids', _items, cardinality(_list), 'Nenhuma matrícula foi aprovada.');
  END IF;

  WITH enrolled AS (
    INSERT INTO public.school_enrollments (class_id, school_id, member_id)
    SELECT _class.id, _class.school_id, t.id FROM unnest(_member_ids) t (id) ORDER BY t.id
    RETURNING id, member_id
  )
  UPDATE public.registrations r
     SET enrollment_step = 'enrolled', enrollment_id = e.id, step_reason = NULL
    FROM enrolled e
   WHERE r.id = ANY (_list) AND r.member_id = e.member_id;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

-- Recusa a matrícula, com motivo, e cancela a inscrição.
CREATE OR REPLACE FUNCTION public.registration_refuse(_id uuid, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.registration_assert_manager('class');
  _r public.registrations;
BEGIN
  _reason := private.school_text(_reason);
  IF _reason IS NULL THEN
    PERFORM public._del_raise('reason_required', 'Informe o motivo da recusa.', '{"field": "reason"}');
  END IF;
  PERFORM private.school_assert_length(_reason, 500, 'O motivo', 'reason');
  _r := private.registration_lock(_id, _me);
  IF coalesce(_r.enrollment_step, 'enrolled') = 'enrolled' THEN
    PERFORM public._del_raise('not_awaiting', 'Esta inscrição não está mais aguardando a matrícula. Atualize a lista.');
  END IF;
  PERFORM private.registration_assert_refunded(_id);
  PERFORM private.registration_cancel_row(_id, _me, _reason);
END;
$$;

-- INS-15: cancela a que aguarda e a confirmada; a do aluno o remove da turma.
CREATE OR REPLACE FUNCTION public.registration_cancel(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
  _r public.registrations;
BEGIN
  _r := private.registration_lock(_id, _me);
  IF EXISTS (SELECT 1 FROM public.school_enrollments e
              WHERE e.id = _r.enrollment_id AND e.deleted_at IS NULL AND e.status = 'approved') THEN
    PERFORM public._del_raise('enrollment_approved',
                              'Este aluno está aprovado. Desfaça a aprovação antes de removê-lo da turma.');
  END IF;
  PERFORM private.registration_assert_refunded(_id);
  PERFORM private.registration_cancel_row(_id, _me);
END;
$$;

-- "Cancelar inscrições da turma". Devolve as contagens: cancelled, students_removed, paid_kept, approved_kept.
CREATE OR REPLACE FUNCTION public.cancel_class_registrations(_class_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.registration_assert_manager('class');
  _class public.school_classes;
BEGIN
  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM private.registration_raise_target_not_found('class');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  RETURN private.registration_cancel_all('class', _class_id, _me);
END;
$$;

-- ===========================================================================
-- 5. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_lock(uuid, uuid)',
    'private.registration_cancel_all(public.registration_target, uuid, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  FOREACH _f IN ARRAY ARRAY[
    'public.save_church_event(uuid, text, text, timestamp, timestamp, text, text, text, jsonb)',
    'public.cancel_church_event(uuid)', 'public.delete_church_event(uuid)',
    'public.registration_submit(uuid, public.registration_target, uuid, public.registration_channel, uuid, jsonb, text)',
    'public.registration_approve(uuid[])', 'public.registration_refuse(uuid, text)',
    'public.registration_cancel(uuid)', 'public.cancel_class_registrations(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
