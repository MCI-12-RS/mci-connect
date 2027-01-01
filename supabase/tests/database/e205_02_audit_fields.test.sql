-- GERADO por supabase/tests/fixtures/generate-audit-fields.mjs a partir de
-- supabase/tests/fixtures/audit-fields.json. NÃO EDITE À MÃO: mude o JSON e rode
--   node supabase/tests/fixtures/generate-audit-fields.mjs
-- (um teste do Vitest falha se este arquivo ficar desatualizado).
--
-- E2.05 (PR 1), DT-06: a lista única de campos (private.audit_fields) igual ao JSON; o teste de
-- classificação (toda coluna das tabelas auditadas é dado ou está na lista de "não é dado"); o UPDATE OF
-- dos triggers igual à lista (risco 2). Spec: docs/specs/e2-05-auditoria-autor.md, RN-04, RN-13 c,
-- RN-20 b. Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(60);

SELECT results_eq(
  $$ SELECT entity::text, field, show_values, value_type, position::int FROM private.audit_fields ORDER BY entity::text, position $$,
  $$ SELECT * FROM (VALUES
    ('member', 'name', true, 'text', 1),
    ('member', 'gender', true, 'text', 2),
    ('member', 'birth_date', false, 'date', 3),
    ('member', 'cpf', false, 'text', 4),
    ('member', 'email', false, 'text', 5),
    ('member', 'mobile_whatsapp', false, 'text', 6),
    ('member', 'phone', false, 'text', 7),
    ('member', 'instagram', false, 'text', 8),
    ('member', 'avatar_url', false, 'text', 9),
    ('member', 'notes', false, 'text', 10),
    ('member', 'zip_code', false, 'text', 11),
    ('member', 'street', false, 'text', 12),
    ('member', 'number', false, 'text', 13),
    ('member', 'complement', false, 'text', 14),
    ('member', 'neighborhood', false, 'text', 15),
    ('member', 'city', false, 'text', 16),
    ('member', 'state', false, 'text', 17),
    ('member', 'leader_id', true, 'member', 18),
    ('member', 'has_leadership', true, 'boolean', 19),
    ('member', 'is_pastor', true, 'boolean', 20),
    ('member', 'spouse_id', true, 'member', 21),
    ('member', 'is_baptized', true, 'boolean', 22),
    ('member', 'baptism_date', false, 'date', 23),
    ('member', 'is_active', true, 'boolean', 24),
    ('member', 'role_id', true, 'role', 25),
    ('member', 'in_consolidation', true, 'boolean', 26),
    ('cell', 'leader_id', true, 'member', 1),
    ('cell', 'timothy_id', true, 'member', 2),
    ('cell', 'host_id', true, 'member', 3),
    ('cell', 'type', true, 'text', 4),
    ('cell', 'meeting_day', true, 'text', 5),
    ('cell', 'meeting_time', true, 'time', 6),
    ('cell', 'neighborhood', true, 'text', 7),
    ('cell', 'city', true, 'text', 8),
    ('cell', 'zip_code', false, 'text', 9),
    ('cell', 'street', false, 'text', 10),
    ('cell', 'number', false, 'text', 11),
    ('cell', 'complement', false, 'text', 12),
    ('cell', 'state', false, 'text', 13),
    ('cell', 'is_active', true, 'boolean', 14),
    ('cell_report', 'cell_id', true, 'cell', 1),
    ('cell_report', 'date', true, 'date', 2),
    ('cell_report', 'time', true, 'time', 3),
    ('cell_report', 'was_held', true, 'boolean', 4),
    ('cell_report', 'theme', true, 'text', 5),
    ('cell_report', 'reason_not_held', true, 'text', 6),
    ('cell_report', 'offering', true, 'number', 7),
    ('cell_report', 'observations', false, 'text', 8),
    ('cell_report', 'visitors', false, 'text_list', 9),
    ('role', 'name', true, 'text', 1),
    ('role', 'description', false, 'text', 2),
    ('school', 'name', true, 'text', 1),
    ('school', 'description', false, 'text', 2),
    ('school', 'image_path', false, 'text', 3),
    ('school', 'primary_color', true, 'text', 4),
    ('school', 'secondary_color', true, 'text', 5),
    ('school', 'receipt_prefix', true, 'text', 6),
    ('school', 'is_active', true, 'boolean', 7),
    ('school_class', 'school_id', true, 'school', 1),
    ('school_class', 'name', true, 'text', 2),
    ('school_class', 'start_date', true, 'date', 3),
    ('school_class', 'end_date', true, 'date', 4),
    ('school_class', 'meeting_day', true, 'text', 5),
    ('school_class', 'meeting_time', true, 'time', 6),
    ('school_class', 'location', true, 'text', 7),
    ('school_class', 'materials', false, 'text', 8),
    ('school_class', 'closed_at', false, 'date', 9),
    ('school_enrollment', 'class_id', true, 'school_class', 1),
    ('school_enrollment', 'member_id', true, 'member', 2),
    ('school_enrollment', 'status', true, 'text', 3),
    ('school_enrollment', 'status_reason', true, 'text', 4),
    ('member_certification', 'member_id', true, 'member', 1),
    ('member_certification', 'school_id', true, 'school', 2),
    ('member_certification', 'source', true, 'text', 3),
    ('member_certification', 'enrollment_id', true, 'school_enrollment', 4),
    ('member_certification', 'completed_on', true, 'date', 5),
    ('member_certification', 'notes', false, 'text', 6),
    ('church_event', 'title', true, 'text', 1),
    ('church_event', 'description', false, 'text', 2),
    ('church_event', 'starts_at', true, 'datetime', 3),
    ('church_event', 'ends_at', true, 'datetime', 4),
    ('church_event', 'location', true, 'text', 5),
    ('church_event', 'image_path', false, 'text', 6),
    ('church_event', 'receipt_prefix', true, 'text', 7),
    ('church_event', 'cancelled_at', false, 'datetime', 8),
    ('registration', 'class_id', true, 'school_class', 1),
    ('registration', 'event_id', true, 'church_event', 2),
    ('registration', 'member_id', true, 'member', 3),
    ('registration', 'status', true, 'text', 4),
    ('registration', 'amount', true, 'number', 5),
    ('registration', 'enrollment_step', true, 'text', 6),
    ('registration', 'step_reason', true, 'text', 7),
    ('registration', 'cancel_reason', true, 'text', 8)
  ) v (entity, field, show_values, value_type, position) ORDER BY entity, position $$,
  'DT-06: private.audit_fields é igual ao JSON (campo, valor, tipo e ordem)');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.members'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['name', 'gender', 'birth_date', 'cpf', 'email', 'mobile_whatsapp', 'phone', 'instagram', 'avatar_url', 'notes', 'zip_code', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'leader_id', 'has_leadership', 'is_pastor', 'spouse_id', 'is_baptized', 'baptism_date', 'is_active', 'role_id', 'in_consolidation', 'id', 'auth_user_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'legacy_id', 'registration_source', 'registration_source_id']::text[])),
  NULL,
  'classificação: toda coluna de members está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['name', 'gender', 'birth_date', 'cpf', 'email', 'mobile_whatsapp', 'phone', 'instagram', 'avatar_url', 'notes', 'zip_code', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'leader_id', 'has_leadership', 'is_pastor', 'spouse_id', 'is_baptized', 'baptism_date', 'is_active', 'role_id', 'in_consolidation', 'id', 'auth_user_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'legacy_id', 'registration_source', 'registration_source_id']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.members'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de members só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.members'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['avatar_url', 'baptism_date', 'birth_date', 'city', 'complement', 'cpf', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'email', 'gender', 'has_leadership', 'in_consolidation', 'instagram', 'is_active', 'is_baptized', 'is_pastor', 'leader_id', 'mobile_whatsapp', 'name', 'neighborhood', 'notes', 'number', 'phone', 'role_id', 'spouse_id', 'state', 'street', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'zip_code']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de members é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.members'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['avatar_url', 'baptism_date', 'birth_date', 'city', 'complement', 'cpf', 'deleted_at', 'email', 'gender', 'has_leadership', 'in_consolidation', 'instagram', 'is_active', 'is_baptized', 'is_pastor', 'leader_id', 'mobile_whatsapp', 'name', 'neighborhood', 'notes', 'number', 'phone', 'role_id', 'spouse_id', 'state', 'street', 'zip_code']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de members é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.cells'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['leader_id', 'timothy_id', 'host_id', 'type', 'meeting_day', 'meeting_time', 'neighborhood', 'city', 'zip_code', 'street', 'number', 'complement', 'state', 'is_active', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'legacy_id', 'issued_code', 'code']::text[])),
  NULL,
  'classificação: toda coluna de cells está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['leader_id', 'timothy_id', 'host_id', 'type', 'meeting_day', 'meeting_time', 'neighborhood', 'city', 'zip_code', 'street', 'number', 'complement', 'state', 'is_active', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'legacy_id', 'issued_code', 'code']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.cells'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de cells só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.cells'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['city', 'complement', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'host_id', 'is_active', 'leader_id', 'meeting_day', 'meeting_time', 'neighborhood', 'number', 'state', 'street', 'timothy_id', 'type', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'zip_code']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de cells é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.cells'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['city', 'complement', 'deleted_at', 'host_id', 'is_active', 'leader_id', 'meeting_day', 'meeting_time', 'neighborhood', 'number', 'state', 'street', 'timothy_id', 'type', 'zip_code']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de cells é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.cell_reports'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['cell_id', 'date', 'time', 'was_held', 'theme', 'reason_not_held', 'offering', 'observations', 'visitors', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'snapshot_leader_id', 'snapshot_timothy_id', 'snapshot_host_id', 'snapshot_cell_type', 'legacy_id']::text[])),
  NULL,
  'classificação: toda coluna de cell_reports está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['cell_id', 'date', 'time', 'was_held', 'theme', 'reason_not_held', 'offering', 'observations', 'visitors', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'snapshot_leader_id', 'snapshot_timothy_id', 'snapshot_host_id', 'snapshot_cell_type', 'legacy_id']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.cell_reports'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de cell_reports só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.cell_reports'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['cell_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'date', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'observations', 'offering', 'reason_not_held', 'theme', 'time', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'visitors', 'was_held']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de cell_reports é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.cell_reports'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['cell_id', 'date', 'deleted_at', 'observations', 'offering', 'reason_not_held', 'theme', 'time', 'visitors', 'was_held']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de cell_reports é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.roles'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['name', 'description', 'id', 'is_system', 'is_default', 'created_at', 'updated_at']::text[])),
  NULL,
  'classificação: toda coluna de roles está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['name', 'description', 'id', 'is_system', 'is_default', 'created_at', 'updated_at']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.roles'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de roles só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.cell_report_participants'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['report_id', 'member_id']::text[])),
  NULL,
  'classificação: toda coluna de cell_report_participants está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['report_id', 'member_id']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.cell_report_participants'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de cell_report_participants só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.role_permissions'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['id', 'role_id', 'permission']::text[])),
  NULL,
  'classificação: toda coluna de role_permissions está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['id', 'role_id', 'permission']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.role_permissions'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de role_permissions só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.schools'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['name', 'description', 'image_path', 'primary_color', 'secondary_color', 'receipt_prefix', 'is_active', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de schools está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['name', 'description', 'image_path', 'primary_color', 'secondary_color', 'receipt_prefix', 'is_active', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.schools'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de schools só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.schools'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'description', 'image_path', 'is_active', 'name', 'primary_color', 'receipt_prefix', 'secondary_color', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de schools é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.schools'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['deleted_at', 'description', 'image_path', 'is_active', 'name', 'primary_color', 'receipt_prefix', 'secondary_color']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de schools é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_classes'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['school_id', 'name', 'start_date', 'end_date', 'meeting_day', 'meeting_time', 'location', 'materials', 'closed_at', 'id', 'closed_by', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de school_classes está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['school_id', 'name', 'start_date', 'end_date', 'meeting_day', 'meeting_time', 'location', 'materials', 'closed_at', 'id', 'closed_by', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_classes'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_classes só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.school_classes'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['closed_at', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'end_date', 'location', 'materials', 'meeting_day', 'meeting_time', 'name', 'school_id', 'start_date', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de school_classes é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.school_classes'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['closed_at', 'deleted_at', 'end_date', 'location', 'materials', 'meeting_day', 'meeting_time', 'name', 'school_id', 'start_date']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de school_classes é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_enrollments'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['class_id', 'member_id', 'status', 'status_reason', 'id', 'school_id', 'status_changed_at', 'status_changed_by', 'approved_on', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de school_enrollments está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['class_id', 'member_id', 'status', 'status_reason', 'id', 'school_id', 'status_changed_at', 'status_changed_by', 'approved_on', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_enrollments'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_enrollments só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.school_enrollments'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['class_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'member_id', 'status', 'status_reason', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de school_enrollments é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.school_enrollments'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['class_id', 'deleted_at', 'member_id', 'status', 'status_reason']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de school_enrollments é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.member_certifications'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['member_id', 'school_id', 'source', 'enrollment_id', 'completed_on', 'notes', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de member_certifications está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['member_id', 'school_id', 'source', 'enrollment_id', 'completed_on', 'notes', 'id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.member_certifications'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de member_certifications só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.member_certifications'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['completed_on', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'enrollment_id', 'member_id', 'notes', 'school_id', 'source', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de member_certifications é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.member_certifications'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['completed_on', 'deleted_at', 'enrollment_id', 'member_id', 'notes', 'school_id', 'source']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de member_certifications é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_lessons'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['school_id', 'position', 'title']::text[])),
  NULL,
  'classificação: toda coluna de school_lessons está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['school_id', 'position', 'title']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_lessons'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_lessons só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_prerequisites'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['school_id', 'required_school_id', 'created_at']::text[])),
  NULL,
  'classificação: toda coluna de school_prerequisites está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['school_id', 'required_school_id', 'created_at']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_prerequisites'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_prerequisites só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_class_teachers'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['class_id', 'member_id', 'created_at']::text[])),
  NULL,
  'classificação: toda coluna de school_class_teachers está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['class_id', 'member_id', 'created_at']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_class_teachers'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_class_teachers só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_class_lessons'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['id', 'class_id', 'position', 'title', 'lesson_date']::text[])),
  NULL,
  'classificação: toda coluna de school_class_lessons está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['id', 'class_id', 'position', 'title', 'lesson_date']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_class_lessons'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_class_lessons só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.school_attendance'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['enrollment_id', 'class_lesson_id', 'class_id', 'status', 'justification', 'recorded_at', 'recorded_by']::text[])),
  NULL,
  'classificação: toda coluna de school_attendance está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['enrollment_id', 'class_lesson_id', 'class_id', 'status', 'justification', 'recorded_at', 'recorded_by']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.school_attendance'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de school_attendance só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.church_events'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['title', 'description', 'starts_at', 'ends_at', 'location', 'image_path', 'receipt_prefix', 'cancelled_at', 'id', 'cancelled_by', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de church_events está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['title', 'description', 'starts_at', 'ends_at', 'location', 'image_path', 'receipt_prefix', 'cancelled_at', 'id', 'cancelled_by', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.church_events'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de church_events só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.church_events'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['cancelled_at', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'description', 'ends_at', 'image_path', 'location', 'receipt_prefix', 'starts_at', 'title', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de church_events é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.church_events'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['cancelled_at', 'deleted_at', 'description', 'ends_at', 'image_path', 'location', 'receipt_prefix', 'starts_at', 'title']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de church_events é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.registrations'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['class_id', 'event_id', 'member_id', 'status', 'amount', 'enrollment_step', 'step_reason', 'cancel_reason', 'id', 'channel', 'registered_by', 'informed_name', 'ministry_g12_id', 'declared_guest', 'cell_id', 'consent_version', 'consent_at', 'expires_at', 'confirmed_at', 'cancelled_at', 'cancelled_by', 'enrollment_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[])),
  NULL,
  'classificação: toda coluna de registrations está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['class_id', 'event_id', 'member_id', 'status', 'amount', 'enrollment_step', 'step_reason', 'cancel_reason', 'id', 'channel', 'registered_by', 'informed_name', 'ministry_g12_id', 'declared_guest', 'cell_id', 'consent_version', 'consent_at', 'expires_at', 'confirmed_at', 'cancelled_at', 'cancelled_by', 'enrollment_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.registrations'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de registrations só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.registrations'::regclass AND t.tgname = 'zz_stamp_authorship'),
  ARRAY['amount', 'cancel_reason', 'class_id', 'created_at', 'created_by', 'created_by_kind', 'created_by_legacy', 'deleted_at', 'deleted_by', 'deleted_by_kind', 'deleted_by_legacy', 'enrollment_step', 'event_id', 'member_id', 'status', 'step_reason', 'updated_at', 'updated_by', 'updated_by_kind', 'updated_by_legacy']::text[],
  'DT-05: o UPDATE OF do zz_stamp_authorship de registrations é a lista mais as colunas de autoria e de exclusão');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.registrations'::regclass AND t.tgname = 'aa_audit_record'),
  ARRAY['amount', 'cancel_reason', 'class_id', 'deleted_at', 'enrollment_step', 'event_id', 'member_id', 'status', 'step_reason']::text[],
  'DT-06: o UPDATE OF do aa_audit_record de registrations é a lista mais deleted_at');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.registration_settings'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['id', 'class_id', 'event_id', 'is_open', 'enrollment_mode', 'gender', 'min_age', 'max_age', 'accepts_guests', 'capacity', 'deadline', 'methods', 'max_installments', 'installments_above', 'fee_mode']::text[])),
  NULL,
  'classificação: toda coluna de registration_settings está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['id', 'class_id', 'event_id', 'is_open', 'enrollment_mode', 'gender', 'min_age', 'max_age', 'accepts_guests', 'capacity', 'deadline', 'methods', 'max_installments', 'installments_above', 'fee_mode']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.registration_settings'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de registration_settings só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.registration_prices'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['settings_id', 'position', 'amount', 'until']::text[])),
  NULL,
  'classificação: toda coluna de registration_prices está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['settings_id', 'position', 'amount', 'until']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.registration_prices'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de registration_prices só citam colunas que existem');

SELECT is(
  (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_attribute a
    WHERE a.attrelid = 'public.receipts'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::text <> ALL (ARRAY['registration_id', 'number', 'amount', 'method', 'issued_at']::text[])),
  NULL,
  'classificação: toda coluna de receipts está na lista de campos ou na de "não é dado"');

SELECT is(
  (SELECT array_agg(c ORDER BY c) FROM unnest(ARRAY['registration_id', 'number', 'amount', 'method', 'issued_at']::text[]) c
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.receipts'::regclass
                       AND a.attname::text = c AND a.attnum > 0 AND NOT a.attisdropped)),
  NULL,
  'classificação: as duas listas de receipts só citam colunas que existem');

SELECT is((SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]) WHERE t.tgrelid = 'public.roles'::regclass AND t.tgname = 'aa_audit_role'),
  ARRAY['description', 'is_default', 'name']::text[],
  'RN-15: o UPDATE OF do aa_audit_role é a lista da função mais is_default (a troca da padrão)');

SELECT * FROM finish();
ROLLBACK;
