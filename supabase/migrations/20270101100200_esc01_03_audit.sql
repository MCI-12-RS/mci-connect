-- ESC.01 (migration 3 de 6) — Escolas: Auditoria e autoria. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (GER-05; DT-EE-31) e docs/specs/e2-05-auditoria-autor.md (DT-05 a DT-08).
--
-- Conteúdo:
--   1. private.school_class_label(): "2027.1 (Universidade da Vida)", o nome da turma nos eventos.
--   2. As funções da Auditoria do E2.05 com as entidades novas: audit_entity, audit_ref_name,
--      audit_changes, audit_base_changes, audit_text e audit_record_label. O corpo é o do E2.05
--      (20261127200200 e 20261127200300) mais os ramos de Escolas; nada muda nas entidades antigas.
--   3. Os campos das quatro entidades em private.audit_fields (a mesma lista de
--      supabase/tests/fixtures/audit-fields.json) e os tipos de valor novos no CHECK.
--   4. zz_stamp_authorship e aa_audit_record em schools, school_classes, school_enrollments e
--      member_certifications.
--   5. private.school_audit_children(): aulas, pré-requisitos e professores não têm trigger; a RPC
--      põe a mudança deles no evento do pai e, quando só eles mudam, carimba o pai com
--      mci.audit_touch (como os participantes do relatório).
--
-- A chamada é gravada pela save_attendance (migration 5), um evento school_attendance por aula.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. O nome da turma nos eventos
-- ===========================================================================
-- Inclusive a excluída: a Auditoria mostra o nome de então.
CREATE OR REPLACE FUNCTION private.school_class_label(_class_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.name || ' (' || s.name || ')'
    FROM public.school_classes c
    JOIN public.schools s ON s.id = c.school_id
   WHERE c.id = _class_id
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
         END
$$;

-- O nome de agora de uma referência (o "nome de então", no momento da gravação).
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
         END
$$;

-- O array "fields" de changes, na ordem da lista, ou nulo se nada mudou (RN-20 b e c).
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
             WHEN f.value_type IN ('member', 'role', 'cell', 'school', 'school_class', 'school_enrollment') THEN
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

-- O changes inicial de um evento novo.
CREATE OR REPLACE FUNCTION private.audit_base_changes(_entity public.event_entity, _action public.event_action)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
           WHEN _action = 'create' AND _entity = 'cell_report' THEN '{"fields": [], "participants": {"sent": []}}'::jsonb
           WHEN _action = 'create' AND _entity = 'role'        THEN '{"fields": [], "permissions": {"all": []}}'::jsonb
           WHEN _action = 'create' AND _entity = 'school' THEN
             '{"fields": [], "lessons": {"all": []}, "prerequisites": {"all": []}}'::jsonb
           WHEN _action = 'create' AND _entity = 'school_class' THEN
             '{"fields": [], "lessons": {"all": []}, "teachers": {"all": []}}'::jsonb
           ELSE '{"fields": []}'::jsonb
         END
$$;

-- O registro (entity_label) e a descrição, no vocabulário do spec.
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
    description := CASE _action
                     WHEN 'create'  THEN 'Cadastrou o membro '
                     WHEN 'delete'  THEN 'Excluiu o membro '
                     WHEN 'restore' THEN 'Restaurou o membro '
                     ELSE 'Alterou o membro '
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
  END IF;
END;
$$;

-- O título do histórico de um registro (AQ-3, RN-19). Os privilégios do E2.05 continuam.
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
  END IF;
END;
$$;

-- ===========================================================================
-- 3. Lista única de campos (E2.05, DT-06; DT-EE-31)
-- ===========================================================================
ALTER TABLE private.audit_fields DROP CONSTRAINT IF EXISTS audit_fields_value_type_check;
ALTER TABLE private.audit_fields ADD CONSTRAINT audit_fields_value_type_check CHECK (value_type IN
  ('text', 'text_list', 'boolean', 'date', 'time', 'number', 'member', 'role', 'cell',
   'school', 'school_class', 'school_enrollment'));

DELETE FROM private.audit_fields
 WHERE entity IN ('school', 'school_class', 'school_enrollment', 'member_certification');
INSERT INTO private.audit_fields (entity, field, show_values, value_type, position)
SELECT x.entity::public.event_entity, x.field, x.show_values, x.value_type, x.position
  FROM (VALUES
    ('school', 'name',                        true,  'text',    1),
    ('school', 'description',                 false, 'text',    2),
    ('school', 'primary_color',               true,  'text',    3),
    ('school', 'secondary_color',             true,  'text',    4),
    ('school', 'is_active',                   true,  'boolean', 5),
    ('school_class', 'school_id',             true,  'school',  1),
    ('school_class', 'name',                  true,  'text',    2),
    ('school_class', 'start_date',            true,  'date',    3),
    ('school_class', 'end_date',              true,  'date',    4),
    ('school_class', 'meeting_day',           true,  'text',    5),
    ('school_class', 'meeting_time',          true,  'time',    6),
    ('school_class', 'location',              true,  'text',    7),
    ('school_class', 'materials',             false, 'text',    8),
    ('school_class', 'closed_at',             false, 'date',    9),
    ('school_enrollment', 'class_id',         true,  'school_class', 1),
    ('school_enrollment', 'member_id',        true,  'member',  2),
    ('school_enrollment', 'status',           true,  'text',    3),
    ('school_enrollment', 'status_reason',    true,  'text',    4),
    ('member_certification', 'member_id',     true,  'member',  1),
    ('member_certification', 'school_id',     true,  'school',  2),
    ('member_certification', 'source',        true,  'text',    3),
    ('member_certification', 'enrollment_id', true,  'school_enrollment', 4),
    ('member_certification', 'completed_on',  true,  'date',    5),
    ('member_certification', 'notes',         false, 'text',    6)
  ) AS x (entity, field, show_values, value_type, position);

-- ===========================================================================
-- 4. Triggers (as listas vêm de private.audit_fields, como no E2.05)
-- ===========================================================================
DO $$
DECLARE
  _t record;
  _fields text;
  _authorship constant text :=
    'deleted_at, deleted_by, created_at, created_by, created_by_kind, created_by_legacy, '
    'updated_at, updated_by, updated_by_kind, updated_by_legacy, deleted_by_kind, deleted_by_legacy';
BEGIN
  FOR _t IN SELECT * FROM (VALUES ('schools', 'school'), ('school_classes', 'school_class'),
                                  ('school_enrollments', 'school_enrollment'),
                                  ('member_certifications', 'member_certification')) v (tbl, entity) LOOP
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
-- 5. Aulas, pré-requisitos e professores no evento do pai
-- ===========================================================================
-- _set: as chaves de changes ("lessons", "prerequisites", "teachers"). Nulo ou vazio: nada.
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
    ELSE
      SELECT to_jsonb(c) INTO _row FROM public.school_classes c WHERE c.id = _id;
    END IF;
    PERFORM private.audit_write(_entity, _id, _action, NULL, NULL, NULL, _row, jsonb_build_object('set', _set));
  END IF;
END;
$$;

-- ===========================================================================
-- 6. Privilégios: as internas sem grant nenhum
-- ===========================================================================
REVOKE ALL ON FUNCTION private.school_class_label(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.school_audit_children(public.event_entity, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
