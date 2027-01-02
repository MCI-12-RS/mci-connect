-- INS.01 (migration 7 de 10) — Eventos e inscrições: leitura com sessão. Ver docs/specs/escolas-e-eventos.md
-- no repositório apps-mci (ESC-16, ESC-29, ESC-30, EVT-01, INS-04, INS-12, INS-13, INS-19, INS-22, INS-24,
-- INS-27, INS-28; DT-EE-18).
--
-- Conteúdo:
--   1. Quem chama: registration_assert_manager e registration_assert_staff.
--   2. A divulgação (registration_page_json), a situação de uma inscrição, o comprovante e os casais G12: as
--      mesmas funções para a página com sessão e a pública (migration 9).
--   3. Para todo usuário logado: registration_page, church_events_list, my_registrations e _count,
--      registration_receipt, g12_couple_options, g12_cell_options, registration_cpf_check.
--   4. Para quem cuida da turma ou do evento: registration_config, registration_target_summary,
--      registrations_list e _count, class_registrations_teacher_list.
--   5. Catálogo: school_open_classes, e as colunas novas, no fim, de schools_view, school_classes_view e
--      school_enrollments_view.
--   6. person_options com a finalidade "registration" e os motivos de quem não pode ser escolhido.
--
-- Toda função passa pelo portão (viewer_member_id) antes de qualquer conferência. O G12 e a célula saem só
-- com os nomes do casal, o líder, o dia e o bairro. O CPF dos inscritos, só com "Ver Dados Sensíveis".
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Quem chama (GER-02)
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.registration_assert_manager(_kind public.registration_target)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  IF _me IS NULL OR _kind IS NULL
     OR NOT public.viewer_has(CASE _kind WHEN 'class' THEN 'manage_schools' ELSE 'manage_events' END::public.permission_action) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  RETURN _me;
END;
$$;

-- 'manager' ou 'teacher' (só na própria turma); senão, 42501.
CREATE OR REPLACE FUNCTION private.registration_assert_staff(_kind public.registration_target, _id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  IF _me IS NOT NULL AND _kind = 'class' AND NOT public.viewer_has('manage_schools')
     AND EXISTS (SELECT 1 FROM public.viewer_taught_class_ids() t (id) WHERE t.id = _id) THEN
    RETURN 'teacher';
  END IF;
  PERFORM private.registration_assert_manager(_kind);
  RETURN 'manager';
END;
$$;

-- ===========================================================================
-- 2. O que as páginas com sessão e pública têm em comum
-- ===========================================================================
-- Está aceitando inscrições agora, olhando só o alvo.
CREATE OR REPLACE FUNCTION private.registration_accepts(_kind public.registration_target, _id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(private.registration_block_rule(private.registration_target_facts(_kind, _id), NULL, 'self') IS NULL, false)
$$;

-- INS-24: só divulgação. Nula: não existe, foi excluída ou nunca recebeu inscrições. Turma encerrada ou com
-- as inscrições desligadas: só o nome (details = false).
CREATE OR REPLACE FUNCTION private.registration_page_json(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _f constant jsonb := private.registration_target_facts(_kind, _id);
  _base jsonb;
BEGIN
  IF NOT coalesce((_f ->> 'configured')::boolean, false) THEN
    RETURN NULL;
  END IF;
  _base := jsonb_build_object(
    'kind', _kind, 'id', _id, 'name', _f -> 'name', 'school_name', _f -> 'school_name', 'state', _f -> 'state',
    'today', public.sp_today(), 'blocked', private.registration_block_rule(_f, NULL, 'self'));
  IF _f ->> 'state' IN ('off', 'closed') THEN
    RETURN _base || '{"details": false}';
  END IF;
  _base := _base || jsonb_build_object(
    'details', true, 'start_date', _f -> 'start_date', 'end_date', _f -> 'end_date',
    'gender', _f -> 'gender', 'min_age', _f -> 'min_age', 'max_age', _f -> 'max_age',
    'accepts_guests', _f -> 'accepts_guests', 'last_day', _f -> 'last_day', 'seats_left', _f -> 'seats_left',
    'price', _f -> 'price', 'enrollment_mode', _f -> 'enrollment_mode');
  IF _kind = 'class' THEN
    RETURN _base || (
      SELECT jsonb_build_object(
               'description', s.description, 'image_path', s.image_path, 'primary_color', s.primary_color,
               'secondary_color', s.secondary_color, 'meeting_day', c.meeting_day,
               'meeting_time', to_char(c.meeting_time, 'HH24:MI'), 'location', c.location,
               'teacher_names', ARRAY(SELECT m.name FROM public.school_class_teachers t
                                        JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
                                       WHERE t.class_id = c.id ORDER BY m.name, m.id),
               'prerequisite_names', ARRAY(SELECT r.name FROM public.school_prerequisites p
                                             JOIN public.schools r ON r.id = p.required_school_id AND r.deleted_at IS NULL
                                            WHERE p.school_id = s.id ORDER BY r.name, r.id))
        FROM public.school_classes c JOIN public.schools s ON s.id = c.school_id WHERE c.id = _id);
  END IF;
  RETURN _base || (
    SELECT jsonb_build_object('description', e.description, 'image_path', e.image_path, 'starts_at', e.starts_at,
                              'ends_at', e.ends_at, 'location', e.location)
      FROM public.church_events e WHERE e.id = _id);
END;
$$;

-- INS-27: a situação de uma inscrição. made_by diz só se foi a organização ou outra pessoa.
CREATE OR REPLACE FUNCTION private.registration_situation_json(_r public.registrations)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN _r.id IS NOT NULL THEN jsonb_build_object(
    'id', _r.id, 'status', private.registration_shown_status(_r.status, _r.expires_at),
    'amount', _r.amount, 'expires_at', CASE WHEN _r.status = 'pending_payment' THEN _r.expires_at END,
    'enrollment_step', _r.enrollment_step, 'confirmed_at', _r.confirmed_at, 'created_at', _r.created_at,
    'made_by', CASE _r.channel WHEN 'staff' THEN 'organization' WHEN 'other' THEN 'other' ELSE 'self' END,
    'receipt_number', (SELECT c.number FROM public.receipts c WHERE c.registration_id = _r.id),
    'receipt_method', (SELECT c.method FROM public.receipts c WHERE c.registration_id = _r.id)) END
$$;

-- A inscrição que vale para a pessoa neste alvo: a ativa ou, sem ela, a última.
CREATE OR REPLACE FUNCTION private.registration_current(_kind public.registration_target, _id uuid, _member_id uuid)
RETURNS public.registrations
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.* FROM public.registrations r
   WHERE r.member_id = _member_id AND r.deleted_at IS NULL
     AND CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
   ORDER BY private.registration_is_active(r.status, r.expires_at, r.deleted_at) DESC, r.created_at DESC, r.id
   LIMIT 1
$$;

-- INS-19. _person_name: como o inscrito aparece para quem pede.
CREATE OR REPLACE FUNCTION private.registration_receipt_json(_r public.registrations, _person_name text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
           'registration_id', _r.id, 'number', x.number, 'amount', x.amount, 'method', x.method, 'issued_at', x.issued_at,
           'person_name', _person_name, 'status', _r.status, 'enrollment_step', _r.enrollment_step,
           'kind', CASE WHEN _r.class_id IS NULL THEN 'event' ELSE 'class' END,
           'target_id', coalesce(_r.class_id, _r.event_id),
           'name', coalesce(c.name, e.title), 'school_name', s.name,
           'start_date', c.start_date, 'end_date', c.end_date, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
           'location', coalesce(c.location, e.location))
    FROM public.receipts x
    LEFT JOIN public.school_classes c ON c.id = _r.class_id
    LEFT JOIN public.schools s ON s.id = c.school_id
    LEFT JOIN public.church_events e ON e.id = _r.event_id
   WHERE x.registration_id = _r.id
$$;

-- "João e Maria": o homem primeiro, como no ranking do Dashboard. O cônjuge só se for membro ativo.
CREATE OR REPLACE FUNCTION private.g12_couple_label(_g12_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN s.id IS NULL THEN g.name
              WHEN (s.gender = 'M' AND g.gender <> 'M') OR (s.gender = g.gender AND s.id < g.id) THEN s.name || ' e ' || g.name
              ELSE g.name || ' e ' || s.name END
    FROM public.members g
    LEFT JOIN public.members s ON s.id = g.spouse_id AND s.deleted_at IS NULL AND s.is_active AND NOT s.in_consolidation
   WHERE g.id = _g12_id
$$;

-- Os ministérios (INS-11): uma linha por casal com alguém no nível G12, só com os nomes.
CREATE OR REPLACE FUNCTION private.registration_g12_couples(_search text[])
RETURNS TABLE (g12_id uuid, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT x.id, x.label
    FROM (SELECT g.id, private.g12_couple_label(g.id) AS label,
                 row_number() OVER (PARTITION BY CASE WHEN sh.member_id IS NULL THEN g.id ELSE least(g.id, sh.member_id) END
                                    ORDER BY (g.gender = 'M') DESC, g.id) AS n
            FROM private.member_hierarchy h
            JOIN public.members g ON g.id = h.member_id AND g.deleted_at IS NULL AND g.is_active AND NOT g.in_consolidation
            LEFT JOIN (private.member_hierarchy sh
                       JOIN public.members s ON s.id = sh.member_id AND s.deleted_at IS NULL AND s.is_active)
              ON sh.member_id = g.spouse_id AND sh.g12_level = 1
           WHERE h.g12_level = 1) x
   WHERE x.n = 1 AND public.search_normalize(x.label) LIKE ALL (_search)
$$;

-- As buscas: até 5 padrões de LIKE já normalizados (toSearchPatterns), como em person_options.
CREATE OR REPLACE FUNCTION private.registration_patterns(_patterns text[])
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  _search constant text[] := ARRAY(SELECT p FROM unnest(_patterns) p WHERE coalesce(p, '') <> '');
BEGIN
  IF cardinality(_search) > 5 THEN
    PERFORM public._del_raise('invalid_search', 'Busca inválida.', '{"field": "patterns"}');
  END IF;
  RETURN _search;
END;
$$;

-- ===========================================================================
-- 3. Para todo usuário logado
-- ===========================================================================
-- A página da turma ou do evento: a divulgação mais a própria situação.
--   self    { registration, enrollment_id, blocked, missing }  missing: os dados exigidos que faltam (INS-10)
--   viewer  { role }: manager, teacher ou nulo
CREATE OR REPLACE FUNCTION public.registration_page(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
  _page jsonb;
  _member public.members;
BEGIN
  IF _me IS NULL THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  _page := private.registration_page_json(_kind, _id);
  IF _page IS NULL THEN
    PERFORM private.registration_raise_target_not_found(_kind);
  END IF;
  SELECT m.* INTO _member FROM public.members m WHERE m.id = _me;
  RETURN _page || jsonb_build_object(
    'self', jsonb_build_object(
      'registration', private.registration_situation_json(private.registration_current(_kind, _id, _me)),
      'enrollment_id', (SELECT e.id FROM public.school_enrollments e
                         WHERE _kind = 'class' AND e.class_id = _id AND e.member_id = _me AND e.deleted_at IS NULL),
      'blocked', private.registration_block_rule(private.registration_target_facts(_kind, _id),
                                                 private.registration_person_facts(_kind, _id, _me), 'self'),
      'missing', to_jsonb(array_remove(ARRAY[
        CASE WHEN NOT coalesce(public.is_valid_person_name(_member.name), false) THEN 'name' END,
        CASE WHEN _member.birth_date IS NULL THEN 'birth_date' END,
        CASE WHEN NOT coalesce(public.is_valid_cpf(_member.cpf), false) THEN 'cpf' END], NULL))),
    'viewer', jsonb_build_object(
      'role', CASE WHEN public.viewer_has(CASE _kind WHEN 'class' THEN 'manage_schools' ELSE 'manage_events' END::public.permission_action)
                     THEN 'manager'
                   WHEN _kind = 'class' AND _id IN (SELECT public.viewer_taught_class_ids()) THEN 'teacher' END));
END;
$$;

-- EVT-01: os que não terminaram, pela data; com _ended, os terminados há até 30 dias, do mais recente.
CREATE OR REPLACE FUNCTION public.church_events_list(
  _ended boolean DEFAULT false, _limit integer DEFAULT 12, _offset integer DEFAULT 0)
RETURNS TABLE (
  id uuid, title text, starts_at timestamptz, ends_at timestamptz, location text, image_path text,
  is_cancelled boolean, blocked_code text, amount numeric, seats_left integer, last_day date,
  my_status public.registration_status, total_count integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  IF _me IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
    WITH page AS MATERIALIZED (
      SELECT e.*, count(*) OVER ()::int AS total
        FROM public.church_events e
       WHERE e.deleted_at IS NULL
         AND CASE WHEN coalesce(_ended, false)
                  THEN private.church_event_ended_at(e.starts_at, e.ends_at) <= now()
                       AND private.church_event_ended_at(e.starts_at, e.ends_at) > now() - interval '30 days'
                  ELSE private.church_event_ended_at(e.starts_at, e.ends_at) > now() END
       ORDER BY CASE WHEN _ended THEN e.starts_at END DESC, e.starts_at, e.id
       LIMIT least(greatest(coalesce(_limit, 12), 1), 50) OFFSET greatest(coalesce(_offset, 0), 0)
    )
    SELECT p.id, p.title, p.starts_at, p.ends_at, p.location, p.image_path, p.cancelled_at IS NOT NULL,
           private.registration_block_rule(f.facts, NULL, 'self') ->> 'code',
           (f.facts #>> '{price,amount}')::numeric, (f.facts ->> 'seats_left')::int, (f.facts ->> 'last_day')::date,
           (SELECT private.registration_shown_status(r.status, r.expires_at)
              FROM private.registration_current('event', p.id, _me) r),
           p.total
      FROM page p
     CROSS JOIN LATERAL (SELECT private.registration_target_facts('event', p.id) AS facts) f
     ORDER BY CASE WHEN _ended THEN p.starts_at END DESC, p.starts_at, p.id;
END;
$$;

-- INS-22: as que a pessoa fez para si ou para outra, as feitas para ela (inclusive sem login) e as matrículas
-- diretas dela. A que ela fez como gestora ou professora fica em Inscritos. person_name da outra pessoa é o
-- nome que ela digitou (INS-13).
CREATE OR REPLACE FUNCTION private.my_registration_rows(_me uuid)
RETURNS TABLE (
  registration_id uuid, enrollment_id uuid, kind public.registration_target, target_id uuid, name text,
  school_name text, starts_at timestamptz, start_date date, end_date date, is_self boolean, person_name text,
  made_by text, status public.registration_status, amount numeric, expires_at timestamptz,
  enrollment_step public.registration_enrollment_step, receipt_number text, receipt_method public.receipt_method,
  is_direct boolean, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, CASE WHEN r.member_id = _me THEN e.id END,
         CASE WHEN r.class_id IS NULL THEN 'event' ELSE 'class' END::public.registration_target,
         coalesce(r.class_id, r.event_id), coalesce(c.name, v.title), s.name, v.starts_at, c.start_date, c.end_date,
         r.member_id = _me, CASE WHEN r.member_id = _me THEN m.name ELSE r.informed_name END,
         CASE r.channel WHEN 'staff' THEN 'organization' WHEN 'other' THEN 'other' ELSE 'self' END,
         private.registration_shown_status(r.status, r.expires_at), r.amount,
         CASE WHEN r.status = 'pending_payment' THEN r.expires_at END, r.enrollment_step, x.number, x.method, false, r.created_at
    FROM public.registrations r
    JOIN public.members m ON m.id = r.member_id
    LEFT JOIN public.school_classes c ON c.id = r.class_id
    LEFT JOIN public.schools s ON s.id = c.school_id
    LEFT JOIN public.church_events v ON v.id = r.event_id
    LEFT JOIN public.school_enrollments e ON e.id = r.enrollment_id AND e.deleted_at IS NULL
    LEFT JOIN public.receipts x ON x.registration_id = r.id
   WHERE (r.member_id = _me OR (r.registered_by = _me AND r.channel = 'other'))
     AND r.deleted_at IS NULL AND c.deleted_at IS NULL AND v.deleted_at IS NULL
  UNION ALL
  SELECT NULL, e.id, 'class', c.id, c.name, s.name, NULL, c.start_date, c.end_date, true, m.name, 'organization',
         'confirmed', NULL, NULL, 'enrolled', NULL, NULL, true, e.created_at
    FROM public.school_enrollments e
    JOIN public.school_classes c ON c.id = e.class_id AND c.deleted_at IS NULL
    JOIN public.schools s ON s.id = c.school_id
    JOIN public.members m ON m.id = e.member_id
   WHERE e.member_id = _me AND e.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.registrations r WHERE r.enrollment_id = e.id)
$$;

CREATE OR REPLACE FUNCTION public.my_registrations(
  _statuses public.registration_status[] DEFAULT '{}', _limit integer DEFAULT 25, _offset integer DEFAULT 0)
RETURNS TABLE (
  registration_id uuid, enrollment_id uuid, kind public.registration_target, target_id uuid, name text,
  school_name text, starts_at timestamptz, start_date date, end_date date, is_self boolean, person_name text,
  made_by text, status public.registration_status, amount numeric, expires_at timestamptz,
  enrollment_step public.registration_enrollment_step, receipt_number text, receipt_method public.receipt_method,
  is_direct boolean, created_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  RETURN QUERY
    SELECT r.* FROM private.my_registration_rows(_me) r
     WHERE coalesce(cardinality(_statuses), 0) = 0 OR r.status = ANY (_statuses)
     ORDER BY r.created_at DESC, coalesce(r.registration_id, r.enrollment_id)
     LIMIT least(greatest(coalesce(_limit, 25), 1), 100) OFFSET greatest(coalesce(_offset, 0), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.my_registrations_count(_statuses public.registration_status[] DEFAULT '{}')
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  RETURN (SELECT count(*)::int FROM private.my_registration_rows(_me) r
           WHERE coalesce(cardinality(_statuses), 0) = 0 OR r.status = ANY (_statuses));
END;
$$;

-- INS-19: o inscrito, quem o inscreveu e o gestor. O professor não vê número nem valor (ESC-16).
CREATE OR REPLACE FUNCTION public.registration_receipt(_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
  _r public.registrations;
  _manager boolean;
  _receipt jsonb;
BEGIN
  SELECT r.* INTO _r FROM public.registrations r WHERE _me IS NOT NULL AND r.id = _id AND r.deleted_at IS NULL;
  IF FOUND THEN
    _manager := public.viewer_has(CASE WHEN _r.class_id IS NULL THEN 'manage_events' ELSE 'manage_schools' END::public.permission_action);
    IF _manager OR _r.member_id = _me OR (_r.registered_by = _me AND _r.channel = 'other') THEN
      _receipt := private.registration_receipt_json(_r, CASE
        WHEN _manager OR _r.member_id = _me THEN (SELECT m.name FROM public.members m WHERE m.id = _r.member_id)
        ELSE _r.informed_name END);
    END IF;
  END IF;
  IF _receipt IS NULL THEN
    PERFORM public._del_raise('registration_not_found', 'Inscrição não encontrada.');
  END IF;
  RETURN _receipt;
END;
$$;

CREATE OR REPLACE FUNCTION public.g12_couple_options(
  _patterns text[] DEFAULT '{}', _limit integer DEFAULT 21, _offset integer DEFAULT 0)
RETURNS TABLE (g12_id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF public.viewer_member_id() IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT c.g12_id, c.name FROM private.registration_g12_couples(private.registration_patterns(_patterns)) c
     ORDER BY public.search_normalize(c.name) COLLATE "C", c.g12_id
     LIMIT least(greatest(coalesce(_limit, 21), 1), 101) OFFSET greatest(coalesce(_offset, 0), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.g12_cell_options(
  _g12_id uuid, _patterns text[] DEFAULT '{}', _limit integer DEFAULT 21, _offset integer DEFAULT 0)
RETURNS TABLE (cell_id uuid, leader_name text, meeting_day text, neighborhood text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _search text[];
BEGIN
  IF public.viewer_member_id() IS NULL THEN
    RETURN;
  END IF;
  _search := private.registration_patterns(_patterns);
  RETURN QUERY
    SELECT c.cell_id, c.leader_name, c.meeting_day, c.neighborhood FROM private.registration_g12_cells(_g12_id) c
     WHERE public.search_normalize(concat_ws(' ', c.leader_name, c.neighborhood)) LIKE ALL (_search)
     ORDER BY public.search_normalize(c.leader_name) COLLATE "C", public.weekday_index(c.meeting_day), c.cell_id
     LIMIT least(greatest(coalesce(_limit, 21), 1), 101) OFFSET greatest(coalesce(_offset, 0), 0);
END;
$$;

-- INS-13, DT-EE-18: em "Outra pessoa", avisa antes de preencher o resto. 20 consultas por hora por pessoa. A
-- resposta vem como resultado, e nunca diz de quem é o CPF.
--   { result: new | registered | own_cpf | unavailable | invalid | locked, message, retry_after_minutes }
CREATE OR REPLACE FUNCTION public.registration_cpf_check(_cpf text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  c_limit constant integer := 20;
  c_window constant interval := interval '1 hour';
  _me constant uuid := public.viewer_member_id();
  _digits constant text := public.normalize_digits(_cpf);
  _row private.sign_in_throttle;
  _found uuid;
BEGIN
  IF _me IS NULL THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF NOT coalesce(public.is_valid_cpf(_cpf), false) THEN
    RETURN jsonb_build_object('result', 'invalid', 'message', 'Informe um CPF válido.');
  END IF;
  _row := private.throttle_lock('registration_cpf_check', _me::text, c_window);
  IF cardinality(_row.failures) >= c_limit THEN
    RETURN private.registration_locked_json(_row.failures[1] + c_window);
  END IF;
  UPDATE private.sign_in_throttle t
     SET failures = t.failures || clock_timestamp(), expires_at = clock_timestamp() + c_window
   WHERE t.kind = _row.kind AND t.key_hash = _row.key_hash;

  SELECT m.id INTO _found FROM public.members m
   WHERE m.deleted_at IS NULL AND public.normalize_digits(m.cpf) = _digits;
  IF _found = _me THEN
    RETURN jsonb_build_object('result', 'own_cpf', 'message', 'Para se inscrever, use Minha inscrição.');
  ELSIF _found IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'registered',
      'message', 'Esta pessoa já tem cadastro na igreja. A inscrição será feita nele.');
  ELSIF EXISTS (SELECT 1 FROM public.members m
                 WHERE m.deleted_at IS NOT NULL AND public.normalize_digits(m.cpf) = _digits) THEN
    RETURN jsonb_build_object('result', 'unavailable',
      'message', 'Não foi possível usar este CPF. Procure a secretaria da igreja.');
  END IF;
  RETURN jsonb_build_object('result', 'new', 'message', NULL);
END;
$$;

-- A recusa como resultado: a contagem dos limites fica gravada.
CREATE OR REPLACE FUNCTION private.registration_refused_json(_detail jsonb, _message text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object('result', 'refused', 'code', _detail -> 'code', 'field', _detail -> 'field',
                            'fields', _detail -> 'fields', 'message', _message)
$$;

CREATE OR REPLACE FUNCTION private.registration_locked_json(_until timestamptz)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT jsonb_build_object('result', 'locked', 'retry_after_minutes', m.n,
           'message', format('Muitas tentativas. Aguarde %s %s e tente de novo.', m.n,
                             CASE WHEN m.n = 1 THEN 'minuto' ELSE 'minutos' END))
    FROM (SELECT greatest(1, ceil(extract(epoch FROM _until - clock_timestamp()) / 60)::int) AS n) m
$$;

-- ===========================================================================
-- 4. Para quem cuida da turma ou do evento
-- ===========================================================================
-- O formulário (INS-01): a configuração gravada, o prefixo do evento e se já dá para cobrar. Sem _id, só
-- payments_ready, para a criação.
CREATE OR REPLACE FUNCTION public.registration_config(_kind public.registration_target, _id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _f jsonb;
BEGIN
  PERFORM private.registration_assert_manager(_kind);
  IF _id IS NULL THEN
    RETURN jsonb_build_object('payments_ready', private.registration_payments_ready(), 'settings', NULL);
  END IF;
  _f := private.registration_target_facts(_kind, _id);
  IF _f IS NULL THEN
    PERFORM private.registration_raise_target_not_found(_kind);
  END IF;
  RETURN jsonb_build_object(
    'payments_ready', private.registration_payments_ready(),
    'settings', private.registration_settings_json(_kind, _id),
    'occupied', coalesce((_f ->> 'occupied')::int, private.registration_occupied(_kind, _id)),
    'active_registrations', (SELECT count(*) FROM public.registrations r
                              WHERE CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
                                AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)))
    || CASE WHEN _kind = 'event' THEN
         (SELECT jsonb_build_object('receipt_prefix', e.receipt_prefix, 'is_cancelled', e.cancelled_at IS NOT NULL,
                                    'has_started', e.starts_at <= now(),
                                    'starts_at_local', public.sp_local(e.starts_at), 'ends_at_local', public.sp_local(e.ends_at))
            FROM public.church_events e WHERE e.id = _id)
       ELSE '{}'::jsonb END;
END;
$$;

-- O topo de Inscritos (T17), o formulário de inscrever pessoa e as contagens dos diálogos. O professor não
-- recebe valor nem devolução.
CREATE OR REPLACE FUNCTION public.registration_target_summary(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _role constant text := private.registration_assert_staff(_kind, _id);
  _f jsonb := private.registration_target_facts(_kind, _id);
  _n record;
BEGIN
  IF _f IS NULL THEN
    PERFORM private.registration_raise_target_not_found(_kind);
  END IF;
  SELECT count(*) FILTER (WHERE r.status = 'pending_payment' AND r.expires_at > now()) AS pending_payment,
         count(*) FILTER (WHERE r.status = 'confirmed') AS confirmed,
         count(*) FILTER (WHERE r.status = 'cancelled') AS cancelled,
         count(*) FILTER (WHERE r.status = 'expired' OR (r.status = 'pending_payment' AND r.expires_at <= now())) AS expired,
         count(*) FILTER (WHERE r.enrollment_step = 'awaiting_approval') AS awaiting_approval,
         count(*) FILTER (WHERE r.enrollment_step = 'pending') AS pending_enrollment,
         count(*) FILTER (WHERE r.status = 'confirmed' AND private.registration_refund_due(r.id)) AS refund_due,
         count(*) FILTER (WHERE r.status = 'confirmed' AND e.status <> 'approved' AND NOT private.registration_refund_due(r.id)) AS students,
         count(*) FILTER (WHERE r.status = 'confirmed' AND e.status = 'approved') AS approved,
         count(*) FILTER (WHERE r.status = 'confirmed' AND e.status IS DISTINCT FROM 'approved'
                            AND NOT private.registration_refund_due(r.id)) AS cancellable
    INTO _n
    FROM public.registrations r
    LEFT JOIN public.school_enrollments e ON e.id = r.enrollment_id AND e.deleted_at IS NULL
   WHERE CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END AND r.deleted_at IS NULL;
  RETURN jsonb_build_object(
      'configured', _f -> 'configured', 'state', _f -> 'state', 'capacity', _f -> 'capacity',
      'occupied', coalesce((_f ->> 'occupied')::int, private.registration_occupied(_kind, _id)),
      'seats_left', _f -> 'seats_left', 'last_day', _f -> 'last_day', 'enrollment_mode', _f -> 'enrollment_mode',
      'accepts_guests', _f -> 'accepts_guests', 'is_paid', coalesce((_f #>> '{price,amount}')::numeric > 0, false),
      'blocked', private.registration_block_rule(_f, NULL, 'staff'),
      'pending_payment', _n.pending_payment, 'confirmed', _n.confirmed, 'cancelled', _n.cancelled, 'expired', _n.expired,
      'awaiting_approval', _n.awaiting_approval, 'pending_enrollment', _n.pending_enrollment)
    || CASE WHEN _role = 'manager' THEN jsonb_build_object(
         'price', _f -> 'price', 'refund_due', _n.refund_due, 'students_to_remove', _n.students,
         'approved_students', _n.approved,
         'to_cancel', _n.pending_payment + _n.cancellable)
       ELSE '{}'::jsonb END;
END;
$$;

-- As inscrições do alvo que passam nos filtros; a mesma conta para a lista, o total e o professor.
CREATE OR REPLACE FUNCTION private.registration_filter_ids(
  _kind public.registration_target, _id uuid, _patterns text[], _statuses public.registration_status[],
  _steps public.registration_enrollment_step[], _cell_ids uuid[])
RETURNS TABLE (id uuid, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, r.created_at
    FROM public.registrations r
    JOIN public.members m ON m.id = r.member_id
   WHERE CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
     AND r.deleted_at IS NULL
     AND public.search_normalize(m.name) LIKE ALL (_patterns)
     AND (coalesce(cardinality(_statuses), 0) = 0 OR private.registration_shown_status(r.status, r.expires_at) = ANY (_statuses))
     AND (coalesce(cardinality(_steps), 0) = 0 OR r.enrollment_step = ANY (_steps))
     AND (coalesce(cardinality(_cell_ids), 0) = 0 OR r.cell_id = ANY (_cell_ids))
$$;

CREATE OR REPLACE FUNCTION public.registrations_list(
  _kind public.registration_target, _id uuid, _patterns text[] DEFAULT '{}',
  _statuses public.registration_status[] DEFAULT '{}', _steps public.registration_enrollment_step[] DEFAULT '{}',
  _cell_ids uuid[] DEFAULT '{}', _limit integer DEFAULT 25, _offset integer DEFAULT 0)
RETURNS TABLE (
  id uuid, member_id uuid, member_name text, member_cpf text, member_in_consolidation boolean, member_deleted boolean,
  is_self boolean, channel public.registration_channel, registered_by_name text, status public.registration_status,
  amount numeric, expires_at timestamptz, enrollment_step public.registration_enrollment_step, step_reason text,
  enrollment_id uuid, enrollment_status public.school_enrollment_status, refund_due boolean, cancel_reason text,
  cancelled_at timestamptz, cancelled_by_name text, ministry_name text, declared_guest boolean, cell_id uuid,
  cell_leader_name text, cell_meeting_day text, cell_neighborhood text, receipt_number text,
  receipt_method public.receipt_method, created_at timestamptz, confirmed_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := private.registration_assert_manager(_kind);
  _sensitive constant boolean := public.viewer_has('view_sensitive_data');
BEGIN
  RETURN QUERY
    WITH page AS MATERIALIZED (
      SELECT f.id FROM private.registration_filter_ids(_kind, _id, private.registration_patterns(_patterns),
                                                       _statuses, _steps, _cell_ids) f
       ORDER BY f.created_at DESC, f.id
       LIMIT least(greatest(coalesce(_limit, 25), 1), 100) OFFSET greatest(coalesce(_offset, 0), 0)
    )
    SELECT r.id, r.member_id, m.name, CASE WHEN _sensitive THEN m.cpf END, m.in_consolidation, m.deleted_at IS NOT NULL,
           r.member_id = _me, r.channel, rb.name, private.registration_shown_status(r.status, r.expires_at), r.amount,
           CASE WHEN r.status = 'pending_payment' THEN r.expires_at END, r.enrollment_step, r.step_reason,
           e.id, e.status, r.status = 'confirmed' AND private.registration_refund_due(r.id), r.cancel_reason,
           r.cancelled_at, cb.name, private.g12_couple_label(coalesce(r.ministry_g12_id, h.g12_id)), r.declared_guest,
           r.cell_id, cl.name, ce.meeting_day, ce.neighborhood, x.number, x.method, r.created_at, r.confirmed_at
      FROM page p
      JOIN public.registrations r ON r.id = p.id
      JOIN public.members m ON m.id = r.member_id
      LEFT JOIN private.member_hierarchy h ON h.member_id = r.member_id
      LEFT JOIN public.members rb ON rb.id = r.registered_by
      LEFT JOIN public.members cb ON cb.id = r.cancelled_by
      LEFT JOIN public.school_enrollments e ON e.id = r.enrollment_id AND e.deleted_at IS NULL
      LEFT JOIN public.cells ce ON ce.id = r.cell_id
      LEFT JOIN public.members cl ON cl.id = ce.leader_id
      LEFT JOIN public.receipts x ON x.registration_id = r.id
     ORDER BY r.created_at DESC, r.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrations_list_count(
  _kind public.registration_target, _id uuid, _patterns text[] DEFAULT '{}',
  _statuses public.registration_status[] DEFAULT '{}', _steps public.registration_enrollment_step[] DEFAULT '{}',
  _cell_ids uuid[] DEFAULT '{}')
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.registration_assert_manager(_kind);
  RETURN (SELECT count(*)::int FROM private.registration_filter_ids(
            _kind, _id, private.registration_patterns(_patterns), _statuses, _steps, _cell_ids));
END;
$$;

-- ESC-16: o que o professor vê das inscrições da própria turma: nome, estado e matrícula.
CREATE OR REPLACE FUNCTION public.class_registrations_teacher_list(
  _class_id uuid, _patterns text[] DEFAULT '{}', _statuses public.registration_status[] DEFAULT '{}',
  _steps public.registration_enrollment_step[] DEFAULT '{}', _limit integer DEFAULT 25, _offset integer DEFAULT 0)
RETURNS TABLE (
  id uuid, member_name text, member_in_consolidation boolean, member_deleted boolean, is_self boolean,
  status public.registration_status, enrollment_step public.registration_enrollment_step, created_at timestamptz,
  total_count integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := public.viewer_member_id();
BEGIN
  PERFORM private.registration_assert_staff('class', _class_id);
  RETURN QUERY
    WITH page AS MATERIALIZED (
      SELECT f.id, count(*) OVER ()::int AS total
        FROM private.registration_filter_ids('class', _class_id, private.registration_patterns(_patterns),
                                             _statuses, _steps, '{}') f
       ORDER BY f.created_at DESC, f.id
       LIMIT least(greatest(coalesce(_limit, 25), 1), 100) OFFSET greatest(coalesce(_offset, 0), 0)
    )
    SELECT r.id, m.name, m.in_consolidation, m.deleted_at IS NOT NULL, r.member_id = _me,
           private.registration_shown_status(r.status, r.expires_at), r.enrollment_step, r.created_at, p.total
      FROM page p
      JOIN public.registrations r ON r.id = p.id
      JOIN public.members m ON m.id = r.member_id
     ORDER BY r.created_at DESC, r.id;
END;
$$;

-- ===========================================================================
-- 5. Catálogo e views de Escolas
-- ===========================================================================
-- ESC-30 a: as turmas com inscrições ligadas de uma escola, só com a divulgação, para quem vê o catálogo.
CREATE OR REPLACE FUNCTION public.school_open_classes(_school_id uuid)
RETURNS TABLE (
  id uuid, name text, start_date date, end_date date, meeting_day text, meeting_time time, location text,
  teacher_names text[], amount numeric, amount_until date, next_amount numeric, seats_left integer, last_day date,
  blocked_code text, blocked_message text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF public.viewer_member_id() IS NULL
     OR NOT (public.viewer_has('view_schools') OR public.viewer_has('manage_schools')
             OR EXISTS (SELECT 1 FROM public.viewer_taught_class_ids())) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT c.id, c.name, c.start_date, c.end_date, c.meeting_day, c.meeting_time, c.location,
           ARRAY(SELECT m.name FROM public.school_class_teachers t
                   JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
                  WHERE t.class_id = c.id ORDER BY m.name, m.id),
           (f.facts #>> '{price,amount}')::numeric, (f.facts #>> '{price,until}')::date,
           (f.facts #>> '{price,next_amount}')::numeric, (f.facts ->> 'seats_left')::int, (f.facts ->> 'last_day')::date,
           b.blocked ->> 'code', b.blocked ->> 'message'
      FROM public.school_classes c
      JOIN public.registration_settings s ON s.class_id = c.id AND s.is_open
     CROSS JOIN LATERAL (SELECT private.registration_target_facts('class', c.id) AS facts) f
     CROSS JOIN LATERAL (SELECT private.registration_block_rule(f.facts, NULL, 'self') AS blocked) b
     WHERE c.school_id = _school_id AND c.deleted_at IS NULL AND c.closed_at IS NULL
     ORDER BY c.start_date, c.name, c.id;
END;
$$;

-- Chamada pela view, com os privilégios de quem consulta.
REVOKE ALL ON FUNCTION private.registration_accepts(public.registration_target, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.registration_accepts(public.registration_target, uuid) TO authenticated;

SET lock_timeout = '5s';

CREATE OR REPLACE VIEW public.schools_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  s.id,
  s.name,
  s.description,
  s.primary_color,
  s.secondary_color,
  s.is_active,
  s.created_at,
  s.updated_at,
  (SELECT count(*)::int FROM public.school_lessons l WHERE l.school_id = s.id) AS lessons_count,
  ARRAY(SELECT l.title FROM public.school_lessons l WHERE l.school_id = s.id ORDER BY l.position) AS lesson_titles,
  ARRAY(SELECT r.id FROM public.school_prerequisites p
          JOIN public.schools r ON r.id = p.required_school_id AND r.deleted_at IS NULL
         WHERE p.school_id = s.id ORDER BY r.name, r.id) AS prerequisite_ids,
  ARRAY(SELECT r.name FROM public.school_prerequisites p
          JOIN public.schools r ON r.id = p.required_school_id AND r.deleted_at IS NULL
         WHERE p.school_id = s.id ORDER BY r.name, r.id) AS prerequisite_names,
  ARRAY(SELECT r.name FROM public.school_prerequisites p
          JOIN public.schools r ON r.id = p.school_id AND r.deleted_at IS NULL
         WHERE p.required_school_id = s.id ORDER BY r.name, r.id) AS required_by_names,
  -- Só o gestor: os números da gestão.
  CASE WHEN x.is_manager THEN (SELECT count(*)::int FROM public.school_classes c
                                WHERE c.school_id = s.id AND c.deleted_at IS NULL AND c.closed_at IS NULL)
  END AS open_classes_count,
  CASE WHEN x.is_manager THEN (SELECT count(*)::int FROM public.school_classes c
                                WHERE c.school_id = s.id AND c.deleted_at IS NULL AND c.closed_at IS NOT NULL)
  END AS closed_classes_count,
  CASE WHEN x.is_manager THEN (SELECT count(*)::int FROM public.member_certifications mc
                                 JOIN public.members m ON m.id = mc.member_id AND m.deleted_at IS NULL
                                WHERE mc.school_id = s.id AND mc.deleted_at IS NULL)
  END AS certifications_count,
  public.search_normalize(concat_ws(' ', s.name, s.description)) AS search_text,
  -- Só o gestor: a autoria (E2.05, AQ-1), sem o id do autor.
  CASE WHEN x.is_manager THEN s.created_by_kind END AS created_by_kind,
  CASE WHEN x.is_manager THEN cby.name END AS created_by_name,
  CASE WHEN x.is_manager THEN s.updated_by_kind END AS updated_by_kind,
  CASE WHEN x.is_manager THEN uby.name END AS updated_by_name,
  -- INS.01 (ESC-40, INS-19, T1)
  s.image_path,
  CASE WHEN x.is_manager THEN s.receipt_prefix END AS receipt_prefix,
  EXISTS (SELECT 1 FROM public.school_classes c
            JOIN public.registration_settings g ON g.class_id = c.id AND g.is_open
           WHERE c.school_id = s.id AND c.deleted_at IS NULL AND c.closed_at IS NULL
             AND private.registration_accepts('class', c.id)) AS has_open_registrations
FROM public.schools s
LEFT JOIN public.members cby ON cby.id = s.created_by
LEFT JOIN public.members uby ON uby.id = s.updated_by
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action)) AS is_manager
) x
WHERE s.deleted_at IS NULL
  AND (   x.is_manager
       OR (SELECT public.viewer_has('view_schools'::public.permission_action))
       OR EXISTS (SELECT 1 FROM public.viewer_taught_class_ids()));

CREATE OR REPLACE VIEW public.school_classes_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  c.id,
  c.school_id,
  s.name AS school_name,
  s.is_active AS school_is_active,
  c.name,
  c.start_date,
  c.end_date,
  c.meeting_day,
  public.weekday_index(c.meeting_day) AS meeting_weekday,
  c.meeting_time,
  c.location,
  c.materials,
  c.closed_at,
  c.closed_at IS NOT NULL AS is_closed,
  CASE WHEN x.is_staff THEN clb.name END AS closed_by_name,
  c.created_at,
  c.updated_at,
  (SELECT count(*)::int FROM public.school_class_lessons l WHERE l.class_id = c.id) AS lessons_count,
  ARRAY(SELECT m.id FROM public.school_class_teachers t
          JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
         WHERE t.class_id = c.id ORDER BY m.name, m.id) AS teacher_ids,
  ARRAY(SELECT m.name FROM public.school_class_teachers t
          JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
         WHERE t.class_id = c.id ORDER BY m.name, m.id) AS teacher_names,
  CASE WHEN x.is_manager THEN 'manager'
       WHEN x.is_teacher THEN 'teacher'
       ELSE 'student' END::public.school_viewer_role AS viewer_role,
  x.is_teacher AS viewer_is_teacher,
  -- A matrícula de quem consulta, se é aluno.
  ve.id AS viewer_enrollment_id,
  ve.status AS viewer_status,
  CASE WHEN ve.id IS NOT NULL THEN
    (SELECT floor(100.0 * (SELECT count(*) FROM public.school_attendance a
                            WHERE a.enrollment_id = ve.id AND a.status IN ('present', 'makeup'))
                  / nullif(count(*), 0))::int
       FROM public.school_class_lessons l WHERE l.class_id = c.id)
  END AS viewer_attendance_rate,
  -- Só a equipe: as contagens, sem os alunos excluídos (ESC-33).
  CASE WHEN x.is_staff THEN n.students END AS students_count,
  CASE WHEN x.is_staff THEN n.in_progress END AS in_progress_count,
  CASE WHEN x.is_staff THEN n.approved END AS approved_count,
  CASE WHEN x.is_staff THEN n.failed END AS failed_count,
  -- ESC-08: a turma tem ou já teve aluno; a escola não pode mais ser trocada.
  CASE WHEN x.is_manager THEN EXISTS (SELECT 1 FROM public.school_enrollments e WHERE e.class_id = c.id)
                                OR coalesce(g.active > 0, false) END AS school_locked,
  EXISTS (SELECT 1 FROM public.school_class_lessons l
           WHERE l.class_id = c.id AND coalesce(l.lesson_date, c.start_date) <= (SELECT public.sp_today())) AS has_open_lesson,
  public.search_normalize(concat_ws(' ', c.name, s.name,
    (SELECT string_agg(m.name, ' ') FROM public.school_class_teachers t
       JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
      WHERE t.class_id = c.id))) AS search_text,
  CASE WHEN x.is_manager THEN c.created_by_kind END AS created_by_kind,
  CASE WHEN x.is_manager THEN cby.name END AS created_by_name,
  CASE WHEN x.is_manager THEN c.updated_by_kind END AS updated_by_kind,
  CASE WHEN x.is_manager THEN uby.name END AS updated_by_name,
  -- INS.01 (ESC-38, ESC-39): só a equipe; is_paid também, para o aviso da matrícula direta (T8).
  CASE WHEN x.is_staff THEN coalesce(rs.is_open, false) END AS registrations_enabled,
  CASE WHEN x.is_staff THEN coalesce(rs.is_open, false) OR coalesce(g.total > 0, false) END AS has_registrations,
  CASE WHEN x.is_staff THEN EXISTS (SELECT 1 FROM public.registration_prices p
                                     WHERE p.settings_id = rs.id AND rs.is_open AND p.amount > 0) END AS is_paid,
  CASE WHEN x.is_staff THEN coalesce(g.pending_payment, 0) END AS registrations_pending_payment_count,
  CASE WHEN x.is_staff THEN coalesce(g.awaiting_approval, 0) END AS registrations_awaiting_approval_count,
  CASE WHEN x.is_staff THEN coalesce(g.pending_enrollment, 0) END AS registrations_pending_enrollment_count
FROM public.school_classes c
JOIN public.schools s ON s.id = c.school_id
LEFT JOIN public.members clb ON clb.id = c.closed_by
LEFT JOIN public.members cby ON cby.id = c.created_by
LEFT JOIN public.members uby ON uby.id = c.updated_by
LEFT JOIN public.school_enrollments ve ON ve.class_id = c.id AND ve.deleted_at IS NULL
                                      AND ve.member_id = (SELECT public.viewer_member_id())
LEFT JOIN LATERAL (
  SELECT count(*)::int AS students,
         count(*) FILTER (WHERE e.status = 'in_progress')::int AS in_progress,
         count(*) FILTER (WHERE e.status = 'approved')::int AS approved,
         count(*) FILTER (WHERE e.status = 'failed')::int AS failed
    FROM public.school_enrollments e
    JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
   WHERE e.class_id = c.id AND e.deleted_at IS NULL
) n ON true
LEFT JOIN public.registration_settings rs ON rs.class_id = c.id
LEFT JOIN LATERAL (
  SELECT count(*)::int AS total,
         count(*) FILTER (WHERE private.registration_is_active(r.status, r.expires_at, r.deleted_at))::int AS active,
         count(*) FILTER (WHERE r.status = 'pending_payment' AND r.expires_at > now())::int AS pending_payment,
         count(*) FILTER (WHERE r.enrollment_step = 'awaiting_approval')::int AS awaiting_approval,
         count(*) FILTER (WHERE r.enrollment_step = 'pending')::int AS pending_enrollment
    FROM public.registrations r
   WHERE r.class_id = c.id AND r.deleted_at IS NULL
) g ON true
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action)) AS is_manager,
         c.id IN (SELECT public.viewer_taught_class_ids()) AS is_teacher,
         (SELECT public.viewer_has('manage_schools'::public.permission_action))
           OR c.id IN (SELECT public.viewer_taught_class_ids()) AS is_staff
) x
WHERE c.deleted_at IS NULL
  AND (x.is_staff OR ve.id IS NOT NULL);

CREATE OR REPLACE VIEW public.school_enrollments_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  e.id,
  e.class_id,
  e.school_id,
  e.member_id,
  e.status,
  e.approved_on,
  e.created_at,
  c.name AS class_name,
  c.start_date AS class_start_date,
  c.end_date AS class_end_date,
  c.closed_at IS NOT NULL AS class_is_closed,
  s.name AS school_name,
  m.name AS member_name,
  -- Fora do escopo de Membros de quem consulta, só o nome (ESC-29).
  CASE WHEN x.is_self OR e.member_id IN (SELECT mv.id FROM public.members_view mv) THEN m.gender END AS member_gender,
  CASE WHEN x.is_self OR e.member_id IN (SELECT mv.id FROM public.members_view mv) THEN m.is_active END AS member_is_active,
  x.is_self,
  -- O motivo nunca aparece na própria linha, nem para o gestor ou o professor (ESC-30 b).
  CASE WHEN x.is_staff AND NOT x.is_self THEN e.status_reason END AS status_reason,
  CASE WHEN x.is_staff THEN e.status_changed_at END AS status_changed_at,
  CASE WHEN x.is_staff THEN sby.name END AS status_changed_by_name,
  lc.total AS lessons_count,
  ac.present AS present_count,                                             -- Presente + Reposição (ESC-18)
  ac.absent AS absent_count,
  lc.total - ac.recorded AS not_recorded_count,
  floor(100.0 * ac.present / nullif(lc.total, 0))::int AS attendance_rate,  -- ESC-20
  -- Na ordem das aulas; nulo = Não lançada. absent_justified revela o estado, e não o texto.
  ARRAY(SELECT CASE WHEN a.status = 'absent' AND a.justification IS NOT NULL THEN 'absent_justified'
                    ELSE a.status::text END::public.school_lesson_state
          FROM public.school_class_lessons l
          LEFT JOIN public.school_attendance a ON a.class_lesson_id = l.id AND a.enrollment_id = e.id
         WHERE l.class_id = e.class_id
         ORDER BY l.position) AS lesson_states,
  -- Só o gestor: a certificação do aluno nesta escola e para onde ela iria se esta aprovação fosse
  -- desfeita (ESC-26), para os avisos da tela.
  CASE WHEN x.is_manager THEN mc.completed_on END AS member_certified_on,
  CASE WHEN x.is_manager THEN mc.source END AS member_certification_source,
  CASE WHEN x.is_manager THEN coalesce(mc.enrollment_id = e.id, false) END AS is_certification_source,
  CASE WHEN x.is_manager THEN fb.class_name END AS fallback_class_name,
  CASE WHEN x.is_manager THEN fb.approved_on END AS fallback_approved_on,
  public.search_normalize(m.name) AS search_text,
  -- CON.01 (ESC-29): quem tem a marca nunca é a própria pessoa (não tem conta); só a equipe o vê aqui.
  m.in_consolidation AS member_in_consolidation,
  -- INS.01 (T8): "Matrícula direta", a que não veio de inscrição.
  CASE WHEN x.is_staff OR x.is_self THEN
    NOT EXISTS (SELECT 1 FROM public.registrations r WHERE r.enrollment_id = e.id) END AS is_direct
FROM public.school_enrollments e
JOIN public.school_classes c ON c.id = e.class_id
JOIN public.schools s ON s.id = e.school_id
JOIN public.members m ON m.id = e.member_id
LEFT JOIN public.members sby ON sby.id = e.status_changed_by
LEFT JOIN public.member_certifications mc ON mc.member_id = e.member_id AND mc.school_id = e.school_id
                                         AND mc.deleted_at IS NULL
LEFT JOIN LATERAL (
  SELECT count(*)::int AS total FROM public.school_class_lessons l WHERE l.class_id = e.class_id
) lc ON true
LEFT JOIN LATERAL (
  SELECT count(*)::int AS recorded,
         count(*) FILTER (WHERE a.status IN ('present', 'makeup'))::int AS present,
         count(*) FILTER (WHERE a.status = 'absent')::int AS absent
    FROM public.school_attendance a WHERE a.enrollment_id = e.id
) ac ON true
LEFT JOIN LATERAL (
  SELECT (array_agg(oc.name ORDER BY o.approved_on, o.status_changed_at, o.id))[1] AS class_name,
         min(o.approved_on) AS approved_on
    FROM public.school_enrollments o
    JOIN public.school_classes oc ON oc.id = o.class_id
   WHERE o.member_id = e.member_id AND o.school_id = e.school_id AND o.id <> e.id
     AND o.status = 'approved' AND o.deleted_at IS NULL
) fb ON true
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action)) AS is_manager,
         (SELECT public.viewer_has('manage_schools'::public.permission_action))
           OR e.class_id IN (SELECT public.viewer_taught_class_ids()) AS is_staff,
         coalesce(e.member_id = (SELECT public.viewer_member_id()), false) AS is_self
) x
WHERE e.deleted_at IS NULL AND c.deleted_at IS NULL AND m.deleted_at IS NULL
  AND (x.is_staff OR x.is_self);

-- ===========================================================================
-- 6. Seletor de pessoas (ESC-29, INS-28)
-- ===========================================================================
-- Novo: _event_id, a finalidade "registration" (com _class_id ou _event_id) e as colunas registration_status
-- e registered_elsewhere, da matrícula direta, e block_code e block_message, da inscrição. O RETURNS TABLE
-- muda: DROP, CREATE e GRANT.
DROP FUNCTION IF EXISTS public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer);
DROP FUNCTION IF EXISTS public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer, uuid);
CREATE OR REPLACE FUNCTION public.person_options(
  _purpose public.person_option_purpose, _patterns text[] DEFAULT '{}', _class_id uuid DEFAULT NULL,
  _school_id uuid DEFAULT NULL, _limit integer DEFAULT 21, _offset integer DEFAULT 0, _event_id uuid DEFAULT NULL)
RETURNS TABLE (
  member_id uuid, name text, already_in_class boolean, teacher_of_class boolean, in_progress_class_name text,
  missing_prerequisites text[], last_failed_class_name text, already_certified boolean,
  in_consolidation boolean, registration_status public.registration_status, registered_elsewhere boolean,
  block_code text, block_message text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me uuid := public.viewer_member_id();                                                     -- o portão
  _registration constant boolean := coalesce(_purpose = 'registration', false);
  _kind constant public.registration_target := CASE WHEN _event_id IS NULL THEN 'class' ELSE 'event' END;
  _target constant uuid := coalesce(_event_id, _class_id);
  _manager boolean := true;
  _facts jsonb;
  _search constant text[] := ARRAY(SELECT p FROM unnest(_patterns) p WHERE coalesce(p, '') <> '');
  _school uuid := CASE WHEN _purpose = 'certification' THEN _school_id END;
BEGIN
  -- INS.01 (INS-28): quem inscreve é o gestor do alvo ou o professor da turma.
  IF _registration THEN
    _manager := private.registration_assert_staff(_kind, _target) = 'manager';
  ELSE
    _me := private.school_assert_manager();
  END IF;
  IF _purpose IS NULL THEN
    PERFORM public._del_raise('invalid_input', 'Informe a finalidade da busca.', '{"field": "purpose"}');
  END IF;
  IF cardinality(_search) > 5 THEN
    PERFORM public._del_raise('invalid_search', 'Busca inválida.', '{"field": "patterns"}');
  END IF;
  IF _purpose = 'student' AND _class_id IS NULL THEN
    PERFORM public._del_raise('class_required', 'Escolha a turma.', '{"field": "class_id"}');
  END IF;
  IF _registration THEN
    _facts := private.registration_target_facts(_kind, _target);
    IF _facts IS NULL THEN
      PERFORM private.registration_raise_target_not_found(_kind);
    END IF;
  END IF;
  IF _purpose IN ('student', 'teacher') AND _class_id IS NOT NULL THEN
    SELECT c.school_id INTO _school FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL;
    IF NOT FOUND THEN
      PERFORM public._del_raise('class_not_found', 'Turma não encontrada.', '{"field": "class_id"}');
    END IF;
  END IF;

  RETURN QUERY
    WITH page AS MATERIALIZED (
      SELECT m.id, m.name, m.in_consolidation AS marked, public.search_normalize(m.name) COLLATE "C" AS sort_name
        FROM public.members m
       WHERE m.deleted_at IS NULL
         AND CASE WHEN _purpose = 'certification' THEN m.id <> _me
                  WHEN _registration AND _kind = 'event' THEN true                           -- INS-23
                  ELSE m.is_active IS TRUE END
         AND NOT (_purpose = 'teacher' AND m.in_consolidation)                               -- CON.01
         AND (_manager OR NOT m.in_consolidation)                                            -- INS-21: o professor, só por CPF
         AND public.search_normalize(m.name) LIKE ALL (_search)
       ORDER BY public.search_normalize(m.name) COLLATE "C", m.id
       LIMIT least(greatest(coalesce(_limit, 21), 1), 51) OFFSET greatest(coalesce(_offset, 0), 0)
    )
    SELECT p.id,
           p.name,
           _purpose IN ('student', 'teacher')
             AND EXISTS (SELECT 1 FROM public.school_enrollments e
                          WHERE e.class_id = _class_id AND e.member_id = p.id AND e.deleted_at IS NULL),
           _purpose IN ('student', 'teacher')
             AND EXISTS (SELECT 1 FROM public.school_class_teachers t WHERE t.class_id = _class_id AND t.member_id = p.id),
           CASE WHEN _purpose = 'student' THEN
             (SELECT c.name FROM public.school_enrollments e
                JOIN public.school_classes c ON c.id = e.class_id
               WHERE e.member_id = p.id AND e.school_id = _school AND e.class_id <> _class_id
                 AND e.status = 'in_progress' AND e.deleted_at IS NULL) END,
           CASE WHEN _purpose = 'student' THEN private.school_missing_prerequisites(p.id, _school)
                ELSE '{}'::text[] END,
           CASE WHEN _purpose = 'student' THEN
             (SELECT c.name FROM public.school_enrollments e
                JOIN public.school_classes c ON c.id = e.class_id
               WHERE e.member_id = p.id AND e.school_id = _school AND e.status = 'failed' AND e.deleted_at IS NULL
               ORDER BY e.status_changed_at DESC NULLS LAST, e.id LIMIT 1) END,
           _purpose IN ('student', 'certification')
             AND EXISTS (SELECT 1 FROM public.member_certifications mc
                          WHERE mc.member_id = p.id AND mc.school_id = _school AND mc.deleted_at IS NULL),
           p.marked,
           CASE WHEN _purpose = 'student' THEN
             (SELECT r.status FROM public.registrations r
               WHERE r.class_id = _class_id AND r.member_id = p.id
                 AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)) END,
           _purpose = 'student' AND private.school_registered_elsewhere(p.id, _school, _class_id),
           b.blocked ->> 'code',
           b.blocked ->> 'message'
      FROM page p
      LEFT JOIN LATERAL (
        SELECT private.registration_block_rule(
                 _facts, private.registration_person_facts(_kind, _target, p.id), 'staff') AS blocked
         WHERE _registration) b ON true
     ORDER BY p.sort_name, p.id;
END;
$$;

RESET lock_timeout;

-- ===========================================================================
-- 7. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_assert_manager(public.registration_target)',
    'private.registration_assert_staff(public.registration_target, uuid)',
    'private.registration_page_json(public.registration_target, uuid)',
    'private.registration_situation_json(public.registrations)',
    'private.registration_current(public.registration_target, uuid, uuid)',
    'private.registration_receipt_json(public.registrations, text)',
    'private.g12_couple_label(uuid)', 'private.registration_g12_couples(text[])',
    'private.registration_patterns(text[])', 'private.my_registration_rows(uuid)',
    'private.registration_locked_json(timestamptz)', 'private.registration_refused_json(jsonb, text)',
    'private.registration_filter_ids(public.registration_target, uuid, text[], public.registration_status[], public.registration_enrollment_step[], uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  FOREACH _f IN ARRAY ARRAY[
    'public.registration_page(public.registration_target, uuid)',
    'public.church_events_list(boolean, integer, integer)',
    'public.my_registrations(public.registration_status[], integer, integer)',
    'public.my_registrations_count(public.registration_status[])',
    'public.registration_receipt(uuid)',
    'public.g12_couple_options(text[], integer, integer)',
    'public.g12_cell_options(uuid, text[], integer, integer)',
    'public.registration_cpf_check(text)',
    'public.registration_config(public.registration_target, uuid)',
    'public.registration_target_summary(public.registration_target, uuid)',
    'public.registrations_list(public.registration_target, uuid, text[], public.registration_status[], public.registration_enrollment_step[], uuid[], integer, integer)',
    'public.registrations_list_count(public.registration_target, uuid, text[], public.registration_status[], public.registration_enrollment_step[], uuid[])',
    'public.class_registrations_teacher_list(uuid, text[], public.registration_status[], public.registration_enrollment_step[], integer, integer)',
    'public.school_open_classes(uuid)',
    'public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
