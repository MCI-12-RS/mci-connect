-- INS.01 (migration 3 de 10) — Eventos e inscrições: Auditoria e autoria. Ver docs/specs/escolas-e-eventos.md
-- no repositório apps-mci (GER-05; DT-EE-09, DT-EE-31) e docs/specs/e2-05-auditoria-autor.md.
--
-- Conteúdo:
--   1. O autor "Página de inscrição": a current_actor() o reconhece pela marca mci.actor_kind, posta com
--      set_config local pelas RPCs da página pública e lida só quando não há pessoa logada. A mesma marca com
--      'system' faz a expiração das vencidas sair como Sistema, seja quem for que a provocou (migration 5).
--   2. As funções da Auditoria com as entidades novas (evento e inscrição), a partir da última definição de
--      cada uma (E2.05, ESC.01 e CON.01); nada muda nas entidades antigas.
--   3. Os campos novos em private.audit_fields, com os de escola (imagem e prefixo), e os triggers.
--   4. school_audit_children() também para o evento. A configuração da inscrição não tem trigger: as RPCs
--      põem a mudança no evento do pai, em changes.registration (migration 4, registration_settings_save).
--
-- CPF, contatos e a identificação informada na página nunca entram nos campos da inscrição.
--
-- Pode rodar de novo sem erro.

SET lock_timeout = '5s';

-- ===========================================================================
-- 1. O autor
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.current_actor(OUT kind public.author_kind, OUT member_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF current_setting('mci.actor_kind', true) = 'system' THEN            -- INS.01: só na registration_expire_target
    kind := 'system';
  ELSIF _uid IS NOT NULL THEN
    SELECT m.id INTO member_id
      FROM public.members m
     WHERE m.auth_user_id = _uid AND m.deleted_at IS NULL
     ORDER BY m.created_at NULLS LAST, m.id
     LIMIT 1;
    IF member_id IS NULL THEN                                  -- DA-1: sessão sem cadastro ou excluída
      RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
    END IF;
    kind := 'member';
  ELSIF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN   -- DA-1: nada grava sem pessoa pela API
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  ELSE
    -- INS.01 (DT-EE-09): a página pública grava pela chave secreta e se identifica só na transação dela.
    kind := CASE WHEN current_setting('mci.actor_kind', true) = 'registration_page'
                 THEN 'registration_page' ELSE 'system' END::public.author_kind;      -- migration, pg_cron, SQL Editor, chave secreta
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.audit_write(
  _entity public.event_entity,
  _id uuid,
  _action public.event_action,
  _moment timestamptz,
  _actor_kind public.author_kind,
  _actor_member uuid,
  _row jsonb,
  _patch jsonb,
  _metadata jsonb DEFAULT NULL,
  _description text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _ev public.events;
  _merge boolean := false;
  _act public.event_action := _action;
  _ch jsonb;
  _p jsonb := coalesce(_patch, '{}'::jsonb);
  _label text;
  _desc text;
  _new_id uuid;
BEGIN
  IF _action IN ('create', 'update') THEN
    _ev := private.audit_tx_event(_entity, _id);
    _merge := _ev.id IS NOT NULL AND _ev.action IN ('create', 'update');
  END IF;

  IF _merge THEN
    _act := _ev.action;
    _ch := coalesce(_ev.changes, private.audit_base_changes(_entity, _act));
  ELSE
    _ch := private.audit_base_changes(_entity, _action);
  END IF;

  IF _p ? 'fields' AND _act <> 'create' THEN
    _ch := _ch || jsonb_build_object('fields', private.audit_merge_fields(_entity, _ch -> 'fields', _p -> 'fields'));
  END IF;
  IF _p ? 'toggle' THEN
    _ch := private.audit_toggle(_ch, _p #>> '{toggle,group}', _act, _p #> '{toggle,item}', (_p #>> '{toggle,add}')::boolean);
  END IF;
  IF _p ? 'set' THEN
    _ch := _ch || (_p -> 'set');
  END IF;

  SELECT t.label, t.description INTO _label, _desc FROM private.audit_text(_entity, _act, _row, _ch) t;

  IF _merge THEN
    UPDATE public.events e
       SET changes = _ch,
           changed_fields = private.audit_field_keys(_ch),
           entity_label = _label,
           description = coalesce(_description,
                                  CASE WHEN e.metadata ->> 'reason' = 'spouse_deleted' THEN e.description END,
                                  _desc),
           occurred_at = CASE WHEN _act = 'update' AND _moment IS NOT NULL THEN _moment ELSE e.occurred_at END,
           metadata = nullif(coalesce(e.metadata, '{}'::jsonb) || coalesce(_metadata, '{}'::jsonb), '{}'::jsonb)
     WHERE e.id = _ev.id;
    RETURN _ev.id;
  END IF;

  INSERT INTO public.events (occurred_at, actor_user_id, actor_label, actor_kind, action, entity, entity_id,
                             entity_label, description, changed_fields, changes, metadata, success)
  VALUES (coalesce(_moment, clock_timestamp()),
          CASE WHEN _actor_kind = 'member' THEN auth.uid() END,
          CASE _actor_kind WHEN 'member' THEN (SELECT m.name FROM public.members m WHERE m.id = _actor_member)
                           WHEN 'registration_page' THEN 'Página de inscrição' END,                  -- INS.01
          CASE WHEN _actor_kind IN ('member', 'registration_page') THEN _actor_kind::text
               ELSE 'system' END::public.event_actor_kind,
          _act, _entity, _id, _label, coalesce(_description, _desc), private.audit_field_keys(_ch), _ch,
          _metadata, true)
  RETURNING id INTO _new_id;
  RETURN _new_id;
END;
$$;

-- ===========================================================================
-- 2. Funções da Auditoria com as entidades novas
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.audit_entity(_table name)
RETURNS public.event_entity
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE _table
           WHEN 'members' THEN 'member'::public.event_entity
           WHEN 'cells' THEN 'cell'::public.event_entity
           WHEN 'cell_reports' THEN 'cell_report'::public.event_entity
           WHEN 'roles' THEN 'role'::public.event_entity
           WHEN 'schools' THEN 'school'::public.event_entity
           WHEN 'school_classes' THEN 'school_class'::public.event_entity
           WHEN 'school_enrollments' THEN 'school_enrollment'::public.event_entity
           WHEN 'member_certifications' THEN 'member_certification'::public.event_entity
           WHEN 'church_events' THEN 'church_event'::public.event_entity
           WHEN 'registrations' THEN 'registration'::public.event_entity
         END
$$;

CREATE OR REPLACE FUNCTION private.audit_ref_name(_value_type text, _id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
           WHEN _id IS NULL THEN NULL
           WHEN _value_type = 'member' THEN (SELECT m.name FROM public.members m WHERE m.id = _id)
           -- A função excluída nesta gravação (DA-5: a cascata roda depois do DELETE): o nome do
           -- evento da exclusão.
           WHEN _value_type = 'role'   THEN coalesce((SELECT r.name FROM public.roles r WHERE r.id = _id),
                                                     (SELECT e.entity_label FROM public.events e
                                                       WHERE e.entity = 'role' AND e.entity_id = _id AND e.action = 'delete'
                                                       ORDER BY e.seq DESC LIMIT 1))
           WHEN _value_type = 'cell'   THEN
             'célula de ' || coalesce((SELECT l.name FROM public.cells c JOIN public.members l ON l.id = c.leader_id
                                        WHERE c.id = _id), 'líder não informado')
           WHEN _value_type = 'school' THEN (SELECT s.name FROM public.schools s WHERE s.id = _id)
           WHEN _value_type = 'school_class' THEN private.school_class_label(_id)
           WHEN _value_type = 'school_enrollment' THEN                 -- a turma de origem da certificação
             (SELECT private.school_class_label(e.class_id) FROM public.school_enrollments e WHERE e.id = _id)
           WHEN _value_type = 'church_event' THEN (SELECT e.title FROM public.church_events e WHERE e.id = _id)
         END
$$;

CREATE OR REPLACE FUNCTION private.audit_changes(_entity public.event_entity, _old jsonb, _new jsonb)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_agg(
           CASE
             WHEN NOT f.show_values THEN jsonb_build_object('field', f.field)
             WHEN f.value_type IN ('member', 'role', 'cell', 'school', 'school_class', 'school_enrollment',
                                   'church_event') THEN
               jsonb_build_object(
                 'field', f.field,
                 'from', private.audit_ref_name(f.value_type, (_old ->> f.field)::uuid),
                 'to', private.audit_ref_name(f.value_type, (_new ->> f.field)::uuid),
                 'from_id', _old -> f.field,
                 'to_id', _new -> f.field)
             ELSE jsonb_build_object('field', f.field, 'from', _old -> f.field, 'to', _new -> f.field)
           END
           ORDER BY f.position)
    FROM private.audit_fields f
   WHERE f.entity = _entity
     AND (_old -> f.field) IS DISTINCT FROM (_new -> f.field)
$$;

CREATE OR REPLACE FUNCTION private.audit_text(_entity public.event_entity, _action public.event_action,
                                              _row jsonb, _changes jsonb,
                                              OUT label text, OUT description text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _who text;
  _date text;
  _name text := coalesce(_row ->> 'name', '');
  _prev text;
  _where text;
BEGIN
  IF _entity = 'member' THEN
    label := _row ->> 'name';
    _who := CASE WHEN (_row ->> 'in_consolidation')::boolean THEN 'o cadastro em consolidação de '        -- CON.01
                 ELSE 'o membro ' END;
    description := CASE
                     WHEN _action = 'create'  THEN 'Cadastrou ' || _who
                     WHEN _action = 'delete'  THEN 'Excluiu ' || _who
                     WHEN _action = 'restore' THEN 'Restaurou ' || _who
                     WHEN _changes -> 'fields' @> '[{"field": "in_consolidation"}]'::jsonb THEN
                       'Concluiu a consolidação de '
                     ELSE 'Alterou ' || _who
                   END || _name;
  ELSIF _entity = 'cell' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'leader_id')::uuid),
                     'líder não informado');
    label := 'Célula de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN 'Cadastrou a célula de '
                     WHEN 'delete'  THEN 'Excluiu a célula de '
                     WHEN 'restore' THEN 'Restaurou a célula de '
                     ELSE 'Alterou a célula de '
                   END || _who;
  ELSIF _entity = 'cell_report' THEN
    _who := coalesce((SELECT m.name FROM public.cells c JOIN public.members m ON m.id = c.leader_id
                       WHERE c.id = (_row ->> 'cell_id')::uuid), 'líder não informado');
    _date := coalesce(to_char((_row ->> 'date')::date, 'DD/MM/YYYY'), '');
    label := 'Relatório de ' || _date || ' da célula de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN 'Enviou o relatório de '
                     WHEN 'delete'  THEN 'Excluiu o relatório de '
                     WHEN 'restore' THEN 'Restaurou o relatório de '
                     ELSE 'Alterou o relatório de '
                   END || _date || ' da célula de ' || _who;
  ELSIF _entity = 'role' THEN
    label := _row ->> 'name';
    IF _action = 'create' THEN
      description := 'Criou a função ' || _name;
    ELSIF _action = 'delete' THEN
      description := 'Excluiu a função ' || _name;
    ELSIF _changes ? 'default_role'
          AND coalesce(jsonb_array_length(_changes -> 'fields'), 0) = 0
          AND coalesce(jsonb_array_length(_changes #> '{permissions,added}'), 0) = 0
          AND coalesce(jsonb_array_length(_changes #> '{permissions,removed}'), 0) = 0 THEN
      _prev := _changes #>> '{default_role,previous,name}';             -- DA-10: só a troca da padrão
      description := _name || ' passou a ser a função padrão'
                     || CASE WHEN _prev IS NOT NULL THEN ' (antes: ' || _prev || ')' ELSE '' END;
    ELSE
      description := 'Alterou a função ' || _name;
    END IF;
  -- ESC.01 (GER-05): Escolas.
  ELSIF _entity = 'school' THEN
    label := _row ->> 'name';
    description := CASE _action
                     WHEN 'create'  THEN 'Cadastrou a escola '
                     WHEN 'delete'  THEN 'Excluiu a escola '
                     WHEN 'restore' THEN 'Restaurou a escola '
                     ELSE 'Alterou a escola '
                   END || _name;
  ELSIF _entity = 'school_class' THEN
    label := _name || coalesce(' (' || (SELECT s.name FROM public.schools s
                                         WHERE s.id = (_row ->> 'school_id')::uuid) || ')', '');
    description := CASE
                     WHEN _action = 'create'  THEN 'Abriu a turma '
                     WHEN _action = 'delete'  THEN 'Excluiu a turma '
                     WHEN _action = 'restore' THEN 'Restaurou a turma '
                     WHEN _changes -> 'fields' @> '[{"field": "closed_at"}]'::jsonb THEN
                       CASE WHEN _row ->> 'closed_at' IS NULL THEN 'Reabriu a turma ' ELSE 'Encerrou a turma ' END
                     ELSE 'Alterou a turma '
                   END || label;
  ELSIF _entity = 'school_enrollment' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'member_id')::uuid), '');
    _where := coalesce(private.school_class_label((_row ->> 'class_id')::uuid), '');
    label := _who || ' na turma ' || _where;
    description := CASE _action
                     WHEN 'create'  THEN 'Matriculou ' || _who || ' na turma '
                     WHEN 'delete'  THEN 'Removeu ' || _who || ' da turma '
                     WHEN 'restore' THEN 'Restaurou a matrícula de ' || _who || ' na turma '
                     ELSE 'Alterou a situação de ' || _who || ' na turma '
                   END || _where;
  ELSIF _entity = 'school_attendance' THEN                             -- _row: class_id e position
    _where := coalesce(private.school_class_label((_row ->> 'class_id')::uuid), '');
    label := 'Aula ' || (_row ->> 'position') || ' da turma ' || _where;
    description := 'Lançou a chamada da aula ' || (_row ->> 'position') || ' da turma ' || _where;
  ELSIF _entity = 'member_certification' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'member_id')::uuid), '');
    _where := coalesce((SELECT s.name FROM public.schools s WHERE s.id = (_row ->> 'school_id')::uuid), '');
    label := _where || ' de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN CASE WHEN _row ->> 'source' = 'manual' THEN 'Concedeu a certificação de '
                                              ELSE 'Registrou a certificação de ' END
                     WHEN 'delete'  THEN 'Retirou a certificação de '
                     WHEN 'restore' THEN 'Restaurou a certificação de '
                     ELSE 'Alterou a certificação de '
                   END || _where || ' de ' || _who;
  -- INS.01 (GER-05): eventos e inscrições.
  ELSIF _entity = 'church_event' THEN
    label := _row ->> 'title';
    description := CASE
                     WHEN _action = 'create'  THEN 'Criou o evento '
                     WHEN _action = 'delete'  THEN 'Excluiu o evento '
                     WHEN _action = 'restore' THEN 'Restaurou o evento '
                     WHEN _changes -> 'fields' @> '[{"field": "cancelled_at"}]'::jsonb THEN 'Cancelou o evento '
                     ELSE 'Alterou o evento '
                   END || label;
  ELSIF _entity = 'registration' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'member_id')::uuid), '');
    _where := coalesce(CASE WHEN _row ->> 'class_id' IS NOT NULL
                            THEN 'na turma ' || private.school_class_label((_row ->> 'class_id')::uuid)
                            ELSE 'no evento ' || private.audit_ref_name('church_event', (_row ->> 'event_id')::uuid) END, '');
    label := _who || ' ' || _where;
    description := CASE
                     WHEN _action = 'create'  THEN 'Inscreveu '
                     WHEN _action = 'delete'  THEN 'Excluiu a inscrição de '
                     WHEN _action = 'restore' THEN 'Restaurou a inscrição de '
                     WHEN _changes -> 'fields' @> '[{"field": "status"}]'::jsonb THEN
                       CASE _row ->> 'status' WHEN 'confirmed' THEN 'Confirmou a inscrição de '
                                              WHEN 'cancelled' THEN 'Cancelou a inscrição de '
                                              WHEN 'expired'   THEN 'Expirou a inscrição de '
                                              ELSE 'Alterou a inscrição de ' END
                     WHEN _row ->> 'enrollment_step' = 'enrolled'
                          AND _changes -> 'fields' @> '[{"field": "enrollment_step"}]'::jsonb THEN
                       'Aprovou a matrícula de '
                     ELSE 'Alterou a inscrição de '
                   END || label;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_record_label(_record_type public.event_entity, _record_id uuid)
RETURNS TABLE (name text, leader_name text, report_date date, deleted boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.viewer_has('view_audit_log'::public.permission_action) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF _record_type = 'member' THEN
    RETURN QUERY SELECT m.name, NULL::text, NULL::date, m.deleted_at IS NOT NULL
                   FROM public.members m WHERE m.id = _record_id;
  ELSIF _record_type = 'cell' THEN
    RETURN QUERY SELECT NULL::text, l.name, NULL::date, c.deleted_at IS NOT NULL
                   FROM public.cells c LEFT JOIN public.members l ON l.id = c.leader_id
                  WHERE c.id = _record_id;
  ELSIF _record_type = 'cell_report' THEN
    RETURN QUERY SELECT NULL::text, l.name, r.date, r.deleted_at IS NOT NULL
                   FROM public.cell_reports r
                   JOIN public.cells c ON c.id = r.cell_id
                   LEFT JOIN public.members l ON l.id = c.leader_id
                  WHERE r.id = _record_id;
  -- ESC.01: o nome do registro, pronto, em name.
  ELSIF _record_type = 'school' THEN
    RETURN QUERY SELECT s.name, NULL::text, NULL::date, s.deleted_at IS NOT NULL
                   FROM public.schools s WHERE s.id = _record_id;
  ELSIF _record_type = 'school_class' THEN
    RETURN QUERY SELECT private.school_class_label(c.id), NULL::text, NULL::date, c.deleted_at IS NOT NULL
                   FROM public.school_classes c WHERE c.id = _record_id;
  ELSIF _record_type = 'school_enrollment' THEN
    RETURN QUERY SELECT m.name || ' na turma ' || private.school_class_label(e.class_id), NULL::text, NULL::date,
                        e.deleted_at IS NOT NULL
                   FROM public.school_enrollments e JOIN public.members m ON m.id = e.member_id
                  WHERE e.id = _record_id;
  ELSIF _record_type = 'school_attendance' THEN                        -- o registro é a aula da turma
    RETURN QUERY SELECT 'Aula ' || l.position || ' da turma ' || private.school_class_label(l.class_id), NULL::text,
                        NULL::date, c.deleted_at IS NOT NULL
                   FROM public.school_class_lessons l JOIN public.school_classes c ON c.id = l.class_id
                  WHERE l.id = _record_id;
  ELSIF _record_type = 'member_certification' THEN
    RETURN QUERY SELECT s.name || ' de ' || m.name, NULL::text, NULL::date, mc.deleted_at IS NOT NULL
                   FROM public.member_certifications mc
                   JOIN public.schools s ON s.id = mc.school_id
                   JOIN public.members m ON m.id = mc.member_id
                  WHERE mc.id = _record_id;
  -- INS.01
  ELSIF _record_type = 'church_event' THEN
    RETURN QUERY SELECT e.title, NULL::text, NULL::date, e.deleted_at IS NOT NULL
                   FROM public.church_events e WHERE e.id = _record_id;
  ELSIF _record_type = 'registration' THEN
    RETURN QUERY SELECT (private.audit_text('registration', 'update', to_jsonb(r), '{}'::jsonb)).label, NULL::text,
                        NULL::date, r.deleted_at IS NOT NULL
                   FROM public.registrations r WHERE r.id = _record_id;
  END IF;
END;
$$;

-- ===========================================================================
-- 3. Lista única de campos e triggers
-- ===========================================================================
ALTER TABLE private.audit_fields DROP CONSTRAINT IF EXISTS audit_fields_value_type_check;
ALTER TABLE private.audit_fields ADD CONSTRAINT audit_fields_value_type_check CHECK (value_type IN
  ('text', 'text_list', 'boolean', 'date', 'datetime', 'time', 'number', 'member', 'role', 'cell',
   'school', 'school_class', 'school_enrollment', 'church_event'));

DELETE FROM private.audit_fields WHERE entity IN ('school', 'church_event', 'registration');
INSERT INTO private.audit_fields (entity, field, show_values, value_type, position)
SELECT x.entity::public.event_entity, x.field, x.show_values, x.value_type, x.position
  FROM (VALUES
    ('school', 'name',                        true,  'text',          1),
    ('school', 'description',                 false, 'text',          2),
    ('school', 'image_path',                  false, 'text',          3),
    ('school', 'primary_color',               true,  'text',          4),
    ('school', 'secondary_color',             true,  'text',          5),
    ('school', 'receipt_prefix',              true,  'text',          6),
    ('school', 'is_active',                   true,  'boolean',       7),
    ('church_event', 'title',                 true,  'text',          1),
    ('church_event', 'description',           false, 'text',          2),
    ('church_event', 'starts_at',             true,  'datetime',      3),
    ('church_event', 'ends_at',               true,  'datetime',      4),
    ('church_event', 'location',              true,  'text',          5),
    ('church_event', 'image_path',            false, 'text',          6),
    ('church_event', 'receipt_prefix',        true,  'text',          7),
    ('church_event', 'cancelled_at',          false, 'datetime',      8),
    ('registration', 'class_id',              true,  'school_class',  1),
    ('registration', 'event_id',              true,  'church_event',  2),
    ('registration', 'member_id',             true,  'member',        3),
    ('registration', 'status',                true,  'text',          4),
    ('registration', 'amount',                true,  'number',        5),
    ('registration', 'enrollment_step',       true,  'text',          6),
    ('registration', 'step_reason',           true,  'text',          7),
    ('registration', 'cancel_reason',         true,  'text',          8)
  ) AS x (entity, field, show_values, value_type, position);

DO $$
DECLARE
  _t record;
  _fields text;
  _authorship constant text :=
    'deleted_at, deleted_by, created_at, created_by, created_by_kind, created_by_legacy, '
    'updated_at, updated_by, updated_by_kind, updated_by_legacy, deleted_by_kind, deleted_by_legacy';
BEGIN
  FOR _t IN SELECT * FROM (VALUES ('schools', 'school'), ('church_events', 'church_event'),
                                  ('registrations', 'registration')) v (tbl, entity) LOOP
    SELECT string_agg(quote_ident(f.field), ', ' ORDER BY f.position) INTO _fields
      FROM private.audit_fields f
     WHERE f.entity = _t.entity::public.event_entity;
    EXECUTE format('DROP TRIGGER IF EXISTS zz_stamp_authorship ON public.%I', _t.tbl);
    EXECUTE format('CREATE TRIGGER zz_stamp_authorship BEFORE INSERT OR UPDATE OF %s, %s ON public.%I '
                   'FOR EACH ROW EXECUTE FUNCTION private.stamp_authorship()', _fields, _authorship, _t.tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS aa_audit_record ON public.%I', _t.tbl);
    EXECUTE format('CREATE TRIGGER aa_audit_record AFTER INSERT OR DELETE OR UPDATE OF %s, deleted_at ON public.%I '
                   'FOR EACH ROW EXECUTE FUNCTION private.audit_record_change()', _fields, _t.tbl);
  END LOOP;
END;
$$;

-- ===========================================================================
-- 4. Aulas, pré-requisitos, professores e configuração no evento do pai
-- ===========================================================================
-- _set: as chaves de changes ("lessons", "prerequisites", "teachers", "registration"). Nulo ou vazio: nada.
CREATE OR REPLACE FUNCTION private.school_audit_children(_entity public.event_entity, _id uuid, _set jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _action public.event_action;
  _row jsonb;
BEGIN
  IF coalesce(_set, '{}'::jsonb) = '{}'::jsonb THEN
    RETURN;
  END IF;
  _action := private.audit_tx_event_action(_entity, _id);

  IF _action IS NULL OR _action NOT IN ('create', 'update') THEN
    -- Só os filhos mudaram: o carimbo do pai (mci.audit_touch só vale para este id, nesta transação).
    PERFORM set_config('mci.audit_touch', _id::text, true);
    IF _entity = 'school' THEN
      UPDATE public.schools s SET updated_at = s.updated_at WHERE s.id = _id RETURNING to_jsonb(s) INTO _row;
    ELSIF _entity = 'church_event' THEN
      UPDATE public.church_events e SET updated_at = e.updated_at WHERE e.id = _id RETURNING to_jsonb(e) INTO _row;
    ELSE
      UPDATE public.school_classes c SET updated_at = c.updated_at WHERE c.id = _id RETURNING to_jsonb(c) INTO _row;
    END IF;
    PERFORM set_config('mci.audit_touch', '', true);
    PERFORM private.audit_write(_entity, _id, 'update', (_row ->> 'updated_at')::timestamptz,
                                (_row ->> 'updated_by_kind')::public.author_kind, (_row ->> 'updated_by')::uuid,
                                _row, jsonb_build_object('set', _set));
  ELSE
    IF _entity = 'school' THEN
      SELECT to_jsonb(s) INTO _row FROM public.schools s WHERE s.id = _id;
    ELSIF _entity = 'church_event' THEN
      SELECT to_jsonb(e) INTO _row FROM public.church_events e WHERE e.id = _id;
    ELSE
      SELECT to_jsonb(c) INTO _row FROM public.school_classes c WHERE c.id = _id;
    END IF;
    PERFORM private.audit_write(_entity, _id, _action, NULL, NULL, NULL, _row, jsonb_build_object('set', _set));
  END IF;
END;
$$;

RESET lock_timeout;
