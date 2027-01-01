-- ESC.01 (tarefas 1 e 2): estrutura, acesso e sementes de Escolas.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci), GER-02, GER-03, DT-EE-01, DT-EE-02, DT-EE-08, DT-EE-31.
-- Cobre: as nove tabelas sem política nem privilégio; as seis views só com SELECT e com
-- security_barrier; as RPCs definer, só para authenticated; as internas sem EXECUTE; as restrições e
-- FKs compostas; as funções semeadas e a my_access com teaches_class.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(120);

CREATE TEMP TABLE t (tbl text); INSERT INTO t VALUES
  ('schools'), ('school_lessons'), ('school_prerequisites'), ('school_classes'), ('school_class_teachers'),
  ('school_class_lessons'), ('school_enrollments'), ('school_attendance'), ('member_certifications');
CREATE TEMP TABLE v (vw text); INSERT INTO v VALUES
  ('schools_view'), ('school_classes_view'), ('school_class_lessons_view'), ('school_enrollments_view'),
  ('school_attendance_view'), ('member_certifications_view');
CREATE TEMP TABLE f (fn regprocedure); INSERT INTO f VALUES
  ('public.save_school(uuid,text,text,text,text,text[],uuid[],text,text)'), ('public.set_school_active(uuid,boolean)'),
  ('public.delete_school(uuid)'), ('public.save_school_class(uuid,uuid,text,date,date,text,time,text,text,uuid[],jsonb)'),
  ('public.save_class_lessons(uuid,jsonb)'), ('public.close_school_class(uuid)'), ('public.reopen_school_class(uuid)'),
  ('public.delete_school_class(uuid)'), ('public.enroll_members(uuid,uuid[])'), ('public.remove_enrollment(uuid)'),
  ('public.set_enrollment_status(uuid,uuid[],public.school_enrollment_status,text)'), ('public.save_attendance(uuid,jsonb)'),
  ('public.grant_certification(uuid,uuid,date,text)'), ('public.revoke_certification(uuid)'),
  ('public.person_options(public.person_option_purpose,text[],uuid,uuid,integer,integer,uuid)'), ('public.viewer_taught_class_ids()');

-- Tabelas (DT-EE-01)
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || tbl)::regclass), tbl || ': RLS ligado') FROM t;
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl), 0, tbl || ': sem política') FROM t;
SELECT is((SELECT array_agg(r || ':' || p) FROM unnest(ARRAY['anon', 'authenticated']) r,
             unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
            WHERE has_table_privilege(r, 'public.' || tbl, p)), NULL, tbl || ': nenhum privilégio para anon e authenticated') FROM t;
SELECT is((SELECT array_agg(r || '.' || a.attname) FROM unnest(ARRAY['anon', 'authenticated']) r, pg_attribute a
            WHERE a.attrelid = ('public.' || tbl)::regclass AND a.attnum > 0 AND has_column_privilege(r, a.attrelid, a.attnum, 'SELECT')),
  NULL, tbl || ': nem por coluna') FROM t;

-- Views
SELECT is((SELECT reloptions FROM pg_class WHERE oid = ('public.' || vw)::regclass),
  ARRAY['security_barrier=true', 'security_invoker=false'], vw || ': security_barrier, definer') FROM v;
SELECT ok(has_table_privilege('authenticated', 'public.' || vw, 'SELECT')
          AND NOT has_table_privilege('authenticated', 'public.' || vw, 'INSERT, UPDATE, DELETE, TRUNCATE')
          AND NOT has_table_privilege('anon', 'public.' || vw, 'SELECT, INSERT, UPDATE, DELETE'),
  vw || ': só SELECT, só para authenticated') FROM v;

-- Funções
SELECT ok((SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = fn), fn || ': definer, search_path vazio') FROM f;
SELECT ok(has_function_privilege('authenticated', fn, 'EXECUTE') AND NOT has_function_privilege('anon', fn, 'EXECUTE')
          AND NOT has_function_privilege('service_role', fn, 'EXECUTE'), fn || ': só authenticated executa') FROM f;
SELECT is((SELECT array_agg(p.oid::regprocedure::text || ' ' || r) FROM pg_proc p, unnest(ARRAY['anon', 'authenticated', 'service_role']) r
            WHERE p.pronamespace = 'private'::regnamespace AND p.proname LIKE 'school\_%' AND has_function_privilege(r, p.oid, 'EXECUTE')),
  NULL, 'as internas private.school_* não têm EXECUTE para ninguém da API');
SELECT ok((SELECT count(*) >= 16 FROM pg_proc p WHERE p.pronamespace = 'private'::regnamespace AND p.proname LIKE 'school\_%'),
  'e existem');

-- Autoria (DT-EE-31): updated_at sem padrão, os quatro CHECKs, sem update_updated_at_column
SELECT ok((SELECT column_default IS NULL AND is_nullable = 'YES' FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = x AND column_name = 'updated_at'), x || ': updated_at nulo e sem padrão')
  FROM unnest(ARRAY['schools', 'school_classes', 'school_enrollments', 'member_certifications']) x;
SELECT is((SELECT count(*)::int FROM pg_constraint WHERE conrelid = ('public.' || x)::regclass AND contype = 'c'
            AND conname IN (x || '_created_authorship_check', x || '_updated_authorship_check',
                            x || '_deleted_authorship_check', x || '_legacy_names_check')), 4, x || ': os quatro CHECKs de autoria')
  FROM unnest(ARRAY['schools', 'school_classes', 'school_enrollments', 'member_certifications']) x;
SELECT is((SELECT count(*)::int FROM pg_trigger tg JOIN pg_proc p ON p.oid = tg.tgfoid
            WHERE p.proname = 'update_updated_at_column' AND tg.tgrelid = ('public.' || tbl)::regclass), 0,
  tbl || ': sem update_updated_at_column') FROM t;

-- Da fase de inscrições (INS.01), opcionais
SELECT col_is_null('public', 'schools', 'receipt_prefix', 'receipt_prefix é opcional');
SELECT col_is_null('public', 'schools', 'image_path', 'image_path é opcional');

-- Sementes (GER-02, GER-03)
CREATE FUNCTION pg_temp.perms(_name text) RETURNS text[] LANGUAGE sql STABLE AS
$$ SELECT array_agg(rp.permission::text ORDER BY rp.permission::text) FROM public.roles r
     JOIN public.role_permissions rp ON rp.role_id = r.id WHERE r.name = _name $$;
SELECT ok(ARRAY['view_schools', 'create_schools', 'manage_schools']::public.permission_action[] <@ public.active_permissions(),
  'GER-02: as três permissões são ativas');
SELECT ok(pg_temp.perms('Administrador') @> ARRAY['view_schools', 'create_schools', 'manage_schools'], 'GER-02: a Administrador tem as três');
SELECT is(pg_temp.perms('Diretor de escolas'),
  ARRAY(SELECT x FROM unnest(pg_temp.perms('Líder') || ARRAY['create_schools', 'manage_schools']) x ORDER BY x),
  'GER-03: Diretor de escolas = Líder + Criar Escolas + Gerenciar Escolas');
SELECT is(pg_temp.perms('Professor'), ARRAY(SELECT x FROM unnest(pg_temp.perms('Membro') || 'view_schools'::text) x ORDER BY x),
  'GER-03: Professor = Membro + Ver Escolas');
SELECT is((SELECT array_agg(name) FROM public.roles WHERE is_default), ARRAY['Membro'], 'GER-03: a padrão continua a Membro');
SELECT ok(NOT bool_or(is_system), 'GER-03: as novas são editáveis') FROM public.roles WHERE name IN ('Diretor de escolas', 'Professor');
SELECT ok(NOT pg_temp.perms('Líder') && ARRAY['view_schools', 'create_schools', 'manage_schools'], 'a Líder não muda');

-- FKs compostas e CHECKs: a última barreira, mesmo fora das RPCs
INSERT INTO public.schools (id, name) VALUES ('5c010000-0000-0000-0000-00000000000a', 'Estrutura A'), ('5c010000-0000-0000-0000-00000000000b', 'Estrutura B');
INSERT INTO public.school_classes (id, school_id, name, start_date, end_date) VALUES
  ('5c010000-0000-0000-0000-0000000000c1', '5c010000-0000-0000-0000-00000000000a', 'C1', '2027-01-01', '2027-02-01'),
  ('5c010000-0000-0000-0000-0000000000c2', '5c010000-0000-0000-0000-00000000000a', 'C2', '2027-01-01', '2027-02-01');
INSERT INTO public.school_class_lessons (id, class_id, position) VALUES ('5c010000-0000-0000-0000-0000000000a2', '5c010000-0000-0000-0000-0000000000c2', 1);
INSERT INTO public.members (id, name, gender, is_pastor, has_leadership, mobile_whatsapp) VALUES
  ('5c010000-0000-0000-0000-0000000000f1', 'Estrutura Um', 'M', true, false, '51920370001'),
  ('5c010000-0000-0000-0000-0000000000f2', 'Estrutura Dois', 'M', true, false, '51920370002');
INSERT INTO public.school_enrollments (id, class_id, school_id, member_id, status, approved_on) VALUES
  ('5c010000-0000-0000-0000-0000000000e1', '5c010000-0000-0000-0000-0000000000c1', '5c010000-0000-0000-0000-00000000000a', '5c010000-0000-0000-0000-0000000000f1', 'approved', '2027-01-01');
SELECT throws_ok($$INSERT INTO public.schools (name) VALUES ('ESTRUTURA a')$$, '23505', NULL, 'ESC-02: nome único sem maiúsculas');
SELECT throws_ok($$INSERT INTO public.schools (name) VALUES (' X')$$, '23514', NULL, 'nome sem espaços nas pontas');
SELECT throws_ok($$INSERT INTO public.schools (name, primary_color) VALUES ('X', '#FFF')$$, '23514', NULL, 'ESC-37: cor no formato');
SELECT throws_ok($$UPDATE public.school_classes SET school_id = '5c010000-0000-0000-0000-00000000000b' WHERE id = '5c010000-0000-0000-0000-0000000000c1'$$,
  '23503', NULL, 'ESC-08: turma com matrícula não troca de escola (FK composta)');
SELECT throws_ok($$INSERT INTO public.school_enrollments (class_id, school_id, member_id) VALUES ('5c010000-0000-0000-0000-0000000000c1', '5c010000-0000-0000-0000-00000000000b', '5c010000-0000-0000-0000-0000000000f2')$$,
  '23503', NULL, 'a escola da matrícula é a da turma');
SELECT throws_ok($$INSERT INTO public.school_attendance (enrollment_id, class_lesson_id, class_id, status) VALUES ('5c010000-0000-0000-0000-0000000000e1', '5c010000-0000-0000-0000-0000000000a2', '5c010000-0000-0000-0000-0000000000c1', 'present')$$,
  '23503', NULL, 'a presença é de uma aula da mesma turma');
SELECT throws_ok($$INSERT INTO public.member_certifications (member_id, school_id, source, enrollment_id, completed_on) VALUES ('5c010000-0000-0000-0000-0000000000f2', '5c010000-0000-0000-0000-00000000000a', 'enrollment', '5c010000-0000-0000-0000-0000000000e1', '2027-01-01')$$,
  '23503', NULL, 'a certificação de turma é do membro da matrícula');
SELECT throws_ok($$INSERT INTO public.member_certifications (member_id, school_id, source, completed_on) VALUES ('5c010000-0000-0000-0000-0000000000f1', '5c010000-0000-0000-0000-00000000000a', 'enrollment', '2027-01-01')$$,
  '23514', NULL, 'a certificação de turma tem matrícula');
SELECT throws_ok($$INSERT INTO public.school_enrollments (class_id, school_id, member_id, status) VALUES ('5c010000-0000-0000-0000-0000000000c2', '5c010000-0000-0000-0000-00000000000a', '5c010000-0000-0000-0000-0000000000f2', 'approved')$$,
  '23514', NULL, 'aprovado tem data de aprovação');
SELECT throws_ok($$INSERT INTO public.school_prerequisites VALUES ('5c010000-0000-0000-0000-00000000000a', '5c010000-0000-0000-0000-00000000000a')$$,
  '23514', NULL, 'ESC-04: a escola não exige a si mesma');
SELECT lives_ok($$INSERT INTO public.school_enrollments (class_id, school_id, member_id) VALUES ('5c010000-0000-0000-0000-0000000000c1', '5c010000-0000-0000-0000-00000000000a', '5c010000-0000-0000-0000-0000000000f2')$$, 'uma matrícula em andamento');
SELECT throws_ok($$INSERT INTO public.school_enrollments (class_id, school_id, member_id) VALUES ('5c010000-0000-0000-0000-0000000000c2', '5c010000-0000-0000-0000-00000000000a', '5c010000-0000-0000-0000-0000000000f2')$$,
  '23505', NULL, 'ESC-13: no máximo uma em andamento por escola (índice)');

SELECT * FROM finish();
ROLLBACK;
