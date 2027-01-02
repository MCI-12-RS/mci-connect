-- INS.01 (migration 5 de 10) — Inscrições: criar, confirmar, matricular, expirar e cancelar. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (ESC-11 a ESC-13, ESC-39, INS-05, INS-10 a
-- INS-15, INS-19, INS-21, INS-26, INS-28; DT-EE-07, DT-EE-15, DT-EE-16, DT-EE-17).
--
-- Tudo interno, sem EXECUTE pela API: as RPCs das migrations 6, 8 e 9 conferem quem chama e usam estas.
--
-- ORDEM DAS TRAVAS, a mesma em todo caminho de inscrição (DT-EE-15), igual à do ESC.01 no que é comum:
--   1. o alvo (school_classes ou church_events) FOR NO KEY UPDATE: decide a última vaga e a expiração
--   2. os identificadores (e-mail, celular e CPF; travas do E2.04), só na pessoa informada por CPF
--   3. os membros FOR KEY SHARE, por id, e depois a exclusão é conferida de novo
--   4. (membro, escola), na turma
--   5. a inscrição
--   6. (fase de pagamento) o pagamento e depois a transação
--   7. members:leader-tree, pelos triggers, no cadastro da pessoa nova
--   8. o contador do comprovante
-- Em READ COMMITTED, o que é lido depois da trava enxerga o que a outra transação gravou; os índices únicos
-- parciais são a última garantia.
--
-- PONTOS DE ENCAIXE DO PAGAMENTO (fase seguinte), sem mudar mais nada aqui:
--   registration_create      o valor maior que zero passa pela registration_assert_payments(); com ela
--                            liberada, a inscrição nasce aguardando, e é ali que o pagamento aberto é criado
--                            e registrations.payment_id, gravado. A isenção entra na mesma decisão.
--   registration_confirm     recebe a forma e o valor pago; serve à aguardando e à expirada (INS-18).
--   registration_refund_due  quem precisa ser devolvido antes de cancelar.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. A pessoa informada (INS-10 a INS-12, INS-25)
-- ===========================================================================
-- DDD existente e, com 11 dígitos, o 9; com 10, um prefixo de celular sem o 9 (6 a 9). Só na entrada da
-- inscrição: a regra do cadastro (E2.04) continua a mesma. Um número qualquer de 11 dígitos, como um CPF,
-- não passa por celular.
CREATE OR REPLACE FUNCTION private.registration_mobile_plausible(_mobile text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(public.normalize_mobile(_mobile) ~
    '^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])(9[0-9]{8}|[6-9][0-9]{7})$', false)
$$;

-- Confere a forma, com as mensagens do cadastro (E2.04), e devolve os dados normalizados. Nada aqui depende de
-- quem já tem cadastro, e nenhuma regra de forma fica para o INSERT.
CREATE OR REPLACE FUNCTION private.registration_person_input(
  _person jsonb, _channel public.registration_channel)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _unknown text;
  _name text;
  _birth date;
  _mobile text;
  _email text;
  _problem text;
BEGIN
  IF jsonb_typeof(_person) IS DISTINCT FROM 'object' THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados enviados.');
  END IF;
  SELECT e.key INTO _unknown FROM jsonb_each(_person) e
   WHERE e.key <> ALL (ARRAY['name', 'gender', 'birth_date', 'cpf', 'mobile_whatsapp', 'email', 'zip_code', 'street',
                             'number', 'complement', 'neighborhood', 'city', 'state', 'ministry_g12_id', 'declared_guest',
                             'cell_id'])
      OR jsonb_typeof(e.value) NOT IN ('string', 'null', CASE WHEN e.key = 'declared_guest' THEN 'boolean' ELSE 'string' END)
      OR (e.key IN ('ministry_g12_id', 'cell_id') AND NOT pg_input_is_valid(e.value #>> '{}', 'uuid'))
      OR (e.key = 'declared_guest' AND jsonb_typeof(e.value) = 'string')
      OR char_length(e.value #>> '{}') > 500
   ORDER BY e.key LIMIT 1;
  IF FOUND THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados enviados.', jsonb_build_object('field', _unknown));
  END IF;

  IF NOT coalesce(public.is_valid_cpf(_person ->> 'cpf'), false) THEN
    PERFORM public._del_raise('cpf_invalid', 'Informe um CPF válido.', '{"field": "cpf"}');
  END IF;
  _name := public.normalize_person_name(_person ->> 'name');
  IF NOT coalesce(public.is_valid_person_name(_name), false) THEN
    PERFORM public._del_raise('name_invalid', 'Informe o nome e o sobrenome.', '{"field": "name"}');
  ELSIF char_length(_name) > 200 THEN
    PERFORM public._del_raise('name_invalid', 'O nome pode ter no máximo 200 caracteres.', '{"field": "name"}');
  END IF;
  IF coalesce(_person ->> 'gender', '') NOT IN ('M', 'F') THEN
    PERFORM public._del_raise('gender_required', 'Informe o sexo.', '{"field": "gender"}');
  END IF;
  IF coalesce(_person ->> 'birth_date', '') !~ '^\d{4}-\d{2}-\d{2}$'
     OR NOT pg_input_is_valid(_person ->> 'birth_date', 'date') THEN
    PERFORM public._del_raise('birth_date_required', 'Informe a data de nascimento.', '{"field": "birth_date"}');
  END IF;
  _birth := (_person ->> 'birth_date')::date;
  _problem := public.birth_date_problem(_birth, public.sp_today());
  IF _problem IS NOT NULL THEN
    PERFORM public._del_raise(_problem,
      CASE _problem WHEN 'birth_date_future' THEN 'A data de nascimento não pode ser futura.'
                    ELSE 'Confira a data de nascimento: a pessoa teria 100 anos ou mais.' END, '{"field": "birth_date"}');
  END IF;
  _mobile := nullif(btrim(_person ->> 'mobile_whatsapp'), '');
  IF _mobile IS NULL AND _channel = 'public' THEN
    PERFORM public._del_raise('mobile_required', 'Informe o celular.', '{"field": "mobile_whatsapp"}');
  END IF;
  IF _mobile IS NOT NULL AND NOT private.registration_mobile_plausible(_mobile) THEN
    PERFORM public._del_raise('mobile_invalid', 'Celular inválido. Informe o DDD e o número.', '{"field": "mobile_whatsapp"}');
  END IF;
  _email := nullif(btrim(_person ->> 'email'), '');
  IF public.is_placeholder_email(_email) THEN
    PERFORM public._del_raise('email_placeholder',
      'Este e-mail não pode ser usado. Informe um e-mail real ou deixe o campo em branco.', '{"field": "email"}');
  ELSIF _email IS NOT NULL AND NOT coalesce(public.is_valid_email(public.normalize_email(_email)), false) THEN
    PERFORM public._del_raise('email_invalid', 'E-mail inválido. Confira o endereço digitado.', '{"field": "email"}');
  END IF;
  RETURN _person || jsonb_build_object('name', _name, 'cpf', public.normalize_digits(_person ->> 'cpf'),
                                       'mobile_whatsapp', _mobile, 'email', _email);
END;
$$;

-- As células ativas da hierarquia do casal G12, em qualquer nível, inclusive as dele (INS-12).
CREATE OR REPLACE FUNCTION private.registration_g12_cells(_g12_id uuid)
RETURNS TABLE (cell_id uuid, leader_name text, meeting_day text, neighborhood text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH couple AS (
    SELECT array_agg(x.id) AS ids
      FROM public.members g
      JOIN private.member_hierarchy h ON h.member_id = g.id AND h.g12_level = 1
     CROSS JOIN LATERAL (SELECT g.id
                         UNION
                         SELECT s.id FROM public.members s WHERE s.id = g.spouse_id AND s.deleted_at IS NULL) x
     WHERE g.id = _g12_id AND g.deleted_at IS NULL AND g.is_active AND NOT g.in_consolidation
  )
  SELECT c.id, l.name, c.meeting_day, c.neighborhood
    FROM couple k
    JOIN private.member_hierarchy lh ON lh.member_id = ANY (k.ids) OR lh.ancestor_ids && k.ids
    JOIN public.cells c ON c.leader_id = lh.member_id AND c.deleted_at IS NULL AND c.is_active
    JOIN public.members l ON l.id = c.leader_id
$$;

-- ===========================================================================
-- 2. A matrícula: os impedimentos, uma regra só (ESC-04, ESC-09, ESC-11 a ESC-13)
-- ===========================================================================
-- Uma linha por problema, para a matrícula direta (_direct) e para a que vem de inscrição. Quem chama já
-- tem as travas da turma, dos membros e de (membro, escola).
CREATE OR REPLACE FUNCTION private.school_enrollment_problems(_class public.school_classes, _ids uuid[], _direct boolean)
RETURNS TABLE (member_id uuid, name text, n integer, code text, message text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT t.id, m.name, x.n, x.code, x.message
    FROM unnest(_ids) t (id)
    LEFT JOIN public.members m ON m.id = t.id AND m.deleted_at IS NULL
    LEFT JOIN public.registrations r ON r.class_id = _class.id AND r.member_id = t.id
                                    AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)
   CROSS JOIN LATERAL (
     SELECT EXISTS (SELECT 1 FROM public.school_enrollments e
                     WHERE e.class_id = _class.id AND e.member_id = t.id AND e.deleted_at IS NULL) AS here,
            EXISTS (SELECT 1 FROM public.school_class_teachers ct
                     WHERE ct.class_id = _class.id AND ct.member_id = t.id) AS teaches,
            (SELECT c.name FROM public.school_enrollments e
               JOIN public.school_classes c ON c.id = e.class_id
              WHERE e.member_id = t.id AND e.school_id = _class.school_id AND e.class_id <> _class.id
                AND e.status = 'in_progress' AND e.deleted_at IS NULL) AS elsewhere,
            private.school_registered_elsewhere(t.id, _class.school_id, _class.id) AS registered_elsewhere,
            private.school_missing_prerequisites(t.id, _class.school_id) AS missing
   ) s
   CROSS JOIN LATERAL (VALUES
     (1, 'member_not_found', 'Membro não encontrado.', m.id IS NULL),
     (2, 'member_inactive', 'Este membro está inativo.', m.id IS NOT NULL AND m.is_active IS NOT TRUE),
     (3, 'already_in_class', 'Este membro já está nesta turma.', m.id IS NOT NULL AND s.here),
     (4, 'teacher_of_class', 'Esta pessoa é professor(a) desta turma e não pode ser aluno(a) dela.',
      m.id IS NOT NULL AND s.teaches),
     (5, 'in_progress_elsewhere', format('Este membro já está cursando esta escola (turma %s).', s.elsewhere),
      m.id IS NOT NULL AND s.elsewhere IS NOT NULL),
     (6, 'missing_prerequisites', format('Falta concluir: %s.', array_to_string(s.missing, ', ')),
      m.id IS NOT NULL AND NOT s.here AND cardinality(s.missing) > 0),
     (7, 'registration_pending_payment',
      'Esta pessoa tem uma inscrição aguardando pagamento. Isente o pagamento ou cancele a inscrição.',
      _direct AND m.id IS NOT NULL AND r.status = 'pending_payment'),
     (8, 'already_registered', 'Esta pessoa já tem uma inscrição nesta turma. Aprove a matrícula em Inscritos.',
      _direct AND m.id IS NOT NULL AND NOT s.here AND r.status = 'confirmed'),
     (9, 'registered_elsewhere', 'Esta pessoa já está cursando esta escola ou inscrita em outra turma dela.',
      m.id IS NOT NULL AND s.elsewhere IS NULL AND s.registered_elsewhere)
   ) x (n, code, message, applies)
   WHERE x.applies
$$;

-- Matricula uma inscrição. Sem impedimento, devolve a matrícula; com, o motivo (Matrícula pendente, ESC-39).
CREATE OR REPLACE FUNCTION private.registration_enroll(
  _class public.school_classes, _member_id uuid, OUT enrollment_id uuid, OUT reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  SELECT string_agg(p.message, ' ' ORDER BY p.n) INTO reason
    FROM private.school_enrollment_problems(_class, ARRAY[_member_id], false) p;
  IF reason IS NULL AND _class.closed_at IS NOT NULL THEN
    reason := 'Esta turma está encerrada.';
  END IF;
  IF reason IS NOT NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.school_enrollments (class_id, school_id, member_id)
  VALUES (_class.id, _class.school_id, _member_id)
  RETURNING id INTO enrollment_id;
EXCEPTION WHEN unique_violation THEN                        -- a última garantia: a inscrição não se perde
  enrollment_id := NULL;
  reason := 'Esta pessoa já está cursando esta escola.';
END;
$$;

-- ===========================================================================
-- 3. Comprovante e confirmação (INS-19, ESC-39)
-- ===========================================================================
-- O próximo número do prefixo no ano de Brasília, na transação da confirmação: sem lacuna nem repetição.
CREATE OR REPLACE FUNCTION private.receipt_next_number(_prefix text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO private.receipt_counters AS c (prefix, year, last_number)
  VALUES (coalesce(_prefix, 'INS'), extract(year FROM public.sp_today())::int, 1)
  ON CONFLICT (prefix, year) DO UPDATE SET last_number = c.last_number + 1
  RETURNING c.prefix || '-' || c.year || '-' || lpad(c.last_number::text, greatest(6, length(c.last_number::text)), '0')
$$;

-- Confirma: comprovante e, na turma, a matrícula ou a espera pela aprovação. Serve à aguardando e à
-- expirada; quem chama já tem as travas e decidiu que ela pode ser confirmada.
CREATE OR REPLACE FUNCTION private.registration_confirm(_id uuid, _method public.receipt_method, _amount numeric)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _r public.registrations;
  _class public.school_classes;
  _step public.registration_enrollment_step;
  _enrollment uuid;
  _reason text;
  _prefix text;
BEGIN
  SELECT r.* INTO STRICT _r FROM public.registrations r WHERE r.id = _id AND r.deleted_at IS NULL FOR UPDATE;
  IF _r.status NOT IN ('pending_payment', 'expired') THEN
    RETURN _r;
  END IF;
  IF _r.class_id IS NOT NULL THEN
    SELECT c.* INTO STRICT _class FROM public.school_classes c WHERE c.id = _r.class_id;
    _prefix := (SELECT s.receipt_prefix FROM public.schools s WHERE s.id = _class.school_id);
    IF (SELECT s.enrollment_mode FROM public.registration_settings s WHERE s.class_id = _class.id) = 'approval' THEN
      _step := 'awaiting_approval';
    ELSE
      SELECT e.enrollment_id, e.reason INTO _enrollment, _reason
        FROM private.registration_enroll(_class, _r.member_id) e;
      _step := CASE WHEN _enrollment IS NULL THEN 'pending' ELSE 'enrolled' END;
    END IF;
  ELSE
    _prefix := (SELECT e.receipt_prefix FROM public.church_events e WHERE e.id = _r.event_id);
  END IF;
  UPDATE public.registrations r
     SET status = 'confirmed', confirmed_at = now(), expires_at = NULL, enrollment_step = _step,
         enrollment_id = _enrollment, step_reason = _reason
   WHERE r.id = _id
  RETURNING r.* INTO _r;
  INSERT INTO public.receipts (registration_id, number, amount, method)
  VALUES (_id, private.receipt_next_number(_prefix), _amount, _method);
  RETURN _r;
END;
$$;

-- ===========================================================================
-- 4. Expiração (INS-15, DT-EE-16)
-- ===========================================================================
-- As vencidas do alvo, sob a trava dele: antes de criar, encerrar, excluir ou cancelar. Na Auditoria, quem
-- expira é o Sistema, e não quem chegou depois.
CREATE OR REPLACE FUNCTION private.registration_expire_target(_kind public.registration_target, _id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _actor constant text := coalesce(current_setting('mci.actor_kind', true), '');
BEGIN
  PERFORM set_config('mci.actor_kind', 'system', true);
  UPDATE public.registrations r SET status = 'expired'
   WHERE r.status = 'pending_payment' AND r.expires_at <= now() AND r.deleted_at IS NULL
     AND CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END;
  PERFORM set_config('mci.actor_kind', _actor, true);
END;
$$;

-- Todas as vencidas, pelo agendador. Pula as que outra transação está mudando: a próxima volta as pega.
CREATE OR REPLACE FUNCTION private.registration_expire_due()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _n integer;
BEGIN
  UPDATE public.registrations r SET status = 'expired'
    FROM (SELECT x.id FROM public.registrations x
           WHERE x.status = 'pending_payment' AND x.expires_at <= now() AND x.deleted_at IS NULL
           ORDER BY x.expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED) d
   WHERE r.id = d.id;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;

-- ===========================================================================
-- 5. Criar (DT-EE-15): a única porta, para os quatro canais
-- ===========================================================================
-- _member_id: um cadastro existente (o próprio, o escolhido pelo gestor ou o identificado na página).
-- _person:    os dados de uma pessoa informada por CPF (registration_person_input). Com cadastro, a
--             inscrição vai para ele, sem alterá-lo; sem cadastro, a pessoa é criada Em Consolidação.
-- created = false: já havia uma inscrição ativa desta pessoa, ou este id já foi gravado (reenvio).
-- Na página pública, os dados de quem tem cadastro e não foi reconhecido (P-TEC-1) seguem por todas as
-- conferências como os de uma pessoa nova, e a recusa vem no fim delas. Quem chama conta nos limites essa
-- recusa e a de celular ou e-mail em uso: não mude a ordem nem ponha outra recusa entre elas e o INSERT.
CREATE OR REPLACE FUNCTION private.registration_create(
  _id uuid, _kind public.registration_target, _target_id uuid, _channel public.registration_channel,
  _registered_by uuid, _member_id uuid, _person jsonb, _consent_version text,
  OUT registration public.registrations, OUT created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _audience constant text := _channel::text;
  _public_refusal constant text :=
    'Não foi possível continuar com estes dados. Entre com a sua conta ou procure a secretaria da igreja.';
  _starts_at timestamptz;
  _school uuid;
  _target jsonb;
  _used text[];
  _email_taken boolean;
  _facts jsonb;
  _blocked jsonb;
  _amount numeric;
  _expires timestamptz;
  _g12 uuid;
  _cell uuid;
  _guest boolean := false;
  _new_person boolean := false;
  _unconfirmed boolean := false;
BEGIN
  created := false;

  -- 1. O alvo, e as vencidas dele
  IF _kind = 'class' THEN
    SELECT c.school_id INTO _school FROM public.school_classes c
     WHERE c.id = _target_id AND c.deleted_at IS NULL FOR NO KEY UPDATE;
  ELSE
    SELECT e.starts_at INTO _starts_at FROM public.church_events e
     WHERE e.id = _target_id AND e.deleted_at IS NULL FOR NO KEY UPDATE;
  END IF;
  IF NOT FOUND THEN
    PERFORM private.registration_raise_target_not_found(_kind);
  END IF;
  PERFORM private.registration_expire_target(_kind, _target_id);

  -- 2. Os identificadores e, só depois, quem tem o CPF
  IF _member_id IS NULL THEN
    _used := public._member_values_in_use(NULL, _person ->> 'email', _person ->> 'mobile_whatsapp', _person ->> 'cpf', true);
    SELECT m.id INTO _member_id FROM public.members m
     WHERE m.deleted_at IS NULL AND public.normalize_digits(m.cpf) = public.normalize_digits(_person ->> 'cpf');
    IF _channel = 'other' AND _member_id = _registered_by THEN            -- INS-13
      PERFORM public._del_raise('own_cpf', 'Para se inscrever, use Minha inscrição.', '{"field": "cpf"}');
    END IF;
    _new_person := _member_id IS NULL;
    _unconfirmed := NOT _new_person OR EXISTS (
      SELECT 1 FROM public.members m
       WHERE m.deleted_at IS NOT NULL AND public.normalize_digits(m.cpf) = public.normalize_digits(_person ->> 'cpf'));
    IF _channel = 'public' THEN                                           -- P-TEC-1: recusada no passo 6
      _member_id := NULL;
      _new_person := true;
    ELSIF _new_person AND _unconfirmed THEN
      PERFORM public._del_raise('cpf_unavailable', 'Não foi possível usar este CPF. Procure a secretaria da igreja.',
                                '{"field": "cpf"}');
    END IF;
  END IF;

  -- 3. O cadastro existente, com a exclusão conferida depois da trava
  IF NOT _new_person THEN
    PERFORM private.school_lock_members(ARRAY[_member_id], _registered_by, _school);
    IF NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.deleted_at IS NULL) THEN
      IF _channel = 'public' THEN
        PERFORM public._del_raise('not_confirmed', _public_refusal);
      END IF;
      PERFORM public._del_raise('person_not_found', 'Pessoa não encontrada.', '{"field": "member_id"}');
    END IF;

    -- 4. Já inscrita (INS-14): o próprio e quem a inscreveu retomam; os demais são recusados
    SELECT r.* INTO registration FROM public.registrations r
     WHERE r.member_id = _member_id
       AND CASE _kind WHEN 'class' THEN r.class_id = _target_id ELSE r.event_id = _target_id END
       AND (private.registration_is_active(r.status, r.expires_at, r.deleted_at) OR r.id = _id)
     ORDER BY private.registration_is_active(r.status, r.expires_at, r.deleted_at) DESC
     LIMIT 1;
    IF FOUND THEN
      IF _channel IN ('self', 'public') OR registration.registered_by = _registered_by THEN
        RETURN;
      END IF;
      PERFORM public._del_raise('already_registered', 'Esta pessoa já está inscrita.');
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.registrations r WHERE r.id = _id) THEN
    PERFORM public._del_raise('attempt_already_used', 'Este envio já foi usado. Recarregue a página e tente de novo.');
  END IF;

  -- 5. Elegibilidade, vaga e valor do dia
  _target := private.registration_target_facts(_kind, _target_id);
  _facts := private.registration_person_facts(_kind, _target_id, _member_id, _person ->> 'gender',
                                              (_person ->> 'birth_date')::date);
  _blocked := private.registration_block_rule(_target, _facts, _audience);
  IF _blocked IS NOT NULL THEN
    PERFORM public._del_raise(_blocked ->> 'code', _blocked ->> 'message');
  END IF;
  _amount := (_target #>> '{price,amount}')::numeric;
  IF _amount > 0 THEN
    PERFORM private.registration_assert_payments();
  END IF;

  IF _new_person THEN
    -- 6. Ministério e célula informados (INS-11, INS-12): só de quem não tem cadastro
    _g12 := (_person ->> 'ministry_g12_id')::uuid;
    _guest := coalesce((_person ->> 'declared_guest')::boolean, false);
    _cell := (_person ->> 'cell_id')::uuid;
    IF _g12 IS NOT NULL AND _guest
       OR _g12 IS NULL AND (_cell IS NOT NULL OR (_channel IN ('other', 'staff') AND NOT _guest)) THEN
      PERFORM public._del_raise('ministry_required', 'Escolha o ministério.', '{"field": "ministry_g12_id"}');
    END IF;
    IF _g12 IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.members m JOIN private.member_hierarchy h ON h.member_id = m.id AND h.g12_level = 1
          WHERE m.id = _g12 AND m.deleted_at IS NULL AND m.is_active) THEN
      PERFORM public._del_raise('ministry_not_found', 'Este ministério não está mais disponível. Escolha outro.',
                                '{"field": "ministry_g12_id"}');
    END IF;
    IF _cell IS NOT NULL AND NOT EXISTS (SELECT 1 FROM private.registration_g12_cells(_g12) c WHERE c.cell_id = _cell) THEN
      PERFORM public._del_raise('cell_not_found', 'Esta célula não está mais disponível. Escolha outra.',
                                '{"field": "cell_id"}');
    END IF;
    IF _channel = 'public' AND _unconfirmed THEN
      PERFORM public._del_raise('not_confirmed', _public_refusal);
    END IF;

    -- INS-26. A conta de um cadastro excluído com este e-mail também o impede (E2.04).
    _email_taken := 'email' = ANY (_used)
      OR EXISTS (SELECT 1 FROM public.members d
                  WHERE d.deleted_at IS NOT NULL AND d.auth_user_id IS NOT NULL
                    AND public.normalize_email(d.email) = public.normalize_email(_person ->> 'email'));
    IF 'mobile' = ANY (_used) OR _email_taken THEN
      PERFORM public._del_raise('value_in_use',
        format('Este %s já está em uso em outro cadastro. Informe outro ou procure a secretaria da igreja.',
               CASE WHEN 'mobile' = ANY (_used) THEN 'celular' ELSE 'e-mail' END),
        jsonb_build_object(
          'field', CASE WHEN 'mobile' = ANY (_used) THEN 'mobile_whatsapp' ELSE 'email' END,
          'fields', to_jsonb(array_remove(ARRAY[CASE WHEN 'mobile' = ANY (_used) THEN 'mobile_whatsapp' END,
                                                CASE WHEN _email_taken THEN 'email' END], NULL))));
    END IF;

    -- 7. A pessoa nova, Em Consolidação (INS-21), e a origem (GER-08)
    INSERT INTO public.members (
      name, gender, birth_date, cpf, mobile_whatsapp, email, zip_code, street, number, complement, neighborhood,
      city, state, is_pastor, has_leadership, is_active, in_consolidation, registration_source, registration_source_id)
    VALUES (
      _person ->> 'name', _person ->> 'gender', (_person ->> 'birth_date')::date, _person ->> 'cpf',
      _person ->> 'mobile_whatsapp', _person ->> 'email', _person ->> 'zip_code', _person ->> 'street',
      _person ->> 'number', _person ->> 'complement', _person ->> 'neighborhood', _person ->> 'city',
      _person ->> 'state', false, false, true, true,
      CASE _kind WHEN 'class' THEN 'class_registration' ELSE 'event_registration' END::public.member_registration_source,
      _target_id)
    RETURNING id INTO _member_id;
  END IF;

  -- A espera: a do gestor ou professor, até o fim do prazo (INS-28); o início do evento sempre expira
  _expires := CASE WHEN _channel = 'staff' THEN public.sp_instant((_target ->> 'last_day')::date + 1)
                   ELSE now() + private.registration_hold_interval() END;
  INSERT INTO public.registrations (
    id, class_id, event_id, member_id, channel, registered_by, informed_name, status, amount, expires_at,
    ministry_g12_id, declared_guest, cell_id, consent_version, consent_at)
  VALUES (
    _id, CASE WHEN _kind = 'class' THEN _target_id END, CASE WHEN _kind = 'event' THEN _target_id END, _member_id,
    _channel, _registered_by, CASE WHEN _channel = 'other' THEN _person ->> 'name' END, 'pending_payment', _amount,
    least(_expires, _starts_at), _g12, _guest, _cell, _consent_version,
    CASE WHEN _consent_version IS NOT NULL THEN now() END)
  RETURNING * INTO registration;
  created := true;

  IF _amount = 0 THEN
    registration := private.registration_confirm(_id, 'free', 0);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.registration_raise_target_not_found(_kind public.registration_target)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF _kind = 'class' THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  PERFORM public._del_raise('event_not_found', 'Evento não encontrado.');
END;
$$;

-- ===========================================================================
-- 6. Cancelar (INS-15, ESC-31)
-- ===========================================================================
-- Paga: só é cancelada depois da devolução (INS-15). A fase de pagamento troca esta função.
CREATE OR REPLACE FUNCTION private.registration_refund_due(_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.receipts c WHERE c.registration_id = _id AND c.method IN ('pix', 'credit_card'))
$$;

-- Cancela uma inscrição ativa e, se ela virou matrícula, tira o aluno da turma. Quem chama já conferiu as
-- recusas e tem as travas. _keep_enrollment: a matrícula já está sendo excluída por quem chama.
CREATE OR REPLACE FUNCTION private.registration_cancel_row(
  _id uuid, _me uuid, _reason text DEFAULT NULL, _keep_enrollment boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _enrollment uuid;
BEGIN
  UPDATE public.registrations r
     SET status = 'cancelled', cancelled_at = now(), cancelled_by = _me, cancel_reason = _reason,
         enrollment_step = NULL, step_reason = NULL
   WHERE r.id = _id
  RETURNING r.enrollment_id INTO _enrollment;
  IF NOT _keep_enrollment THEN
    UPDATE public.school_enrollments e SET deleted_at = now() WHERE e.id = _enrollment AND e.deleted_at IS NULL;
  END IF;
END;
$$;

-- ===========================================================================
-- 7. Agendador
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.registration_sessions_purge()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _n integer;
BEGIN
  DELETE FROM private.registration_sessions s WHERE s.expires_at < now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;

-- ===========================================================================
-- 8. Privilégios: nenhuma pela API
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_mobile_plausible(text)',
    'private.registration_person_input(jsonb, public.registration_channel)',
    'private.registration_g12_cells(uuid)',
    'private.school_enrollment_problems(public.school_classes, uuid[], boolean)',
    'private.registration_enroll(public.school_classes, uuid)',
    'private.receipt_next_number(text)',
    'private.registration_confirm(uuid, public.receipt_method, numeric)',
    'private.registration_expire_target(public.registration_target, uuid)',
    'private.registration_expire_due()',
    'private.registration_create(uuid, public.registration_target, uuid, public.registration_channel, uuid, uuid, jsonb, text)',
    'private.registration_raise_target_not_found(public.registration_target)',
    'private.registration_refund_due(uuid)',
    'private.registration_cancel_row(uuid, uuid, text, boolean)',
    'private.registration_sessions_purge()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
END;
$$;
