-- INS.02 (tarefa 12): private.uploaded_images, a conferência da imagem ao salvar e as RPCs da entity-image.
-- Spec: docs/specs/escolas-e-eventos.md (apps-mci). ESC-40, EVT-04; DT-EE-29.
-- Rodar com: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(45);

-- m = membros (e contas e sessões, com o mesmo id) e funções; p = caminho de uma imagem.
CREATE FUNCTION pg_temp.m(_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('15021000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.p(_folder text, _n int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT _folder || '/' || pg_temp.m(_n) || '.jpg' $$;
-- Executa _sql (um SELECT de um valor) como o membro _n (0 = service_role): o valor, ou o código da recusa.
CREATE FUNCTION pg_temp.api(_n int, _sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _out text; _state text; _detail text; _role text := CASE WHEN _n = 0 THEN 'service_role' ELSE 'authenticated' END;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN _n = 0 THEN '{"role": "service_role"}' ELSE
    json_build_object('sub', pg_temp.m(_n), 'role', 'authenticated', 'session_id', pg_temp.m(_n))::text END, true);
  EXECUTE 'SET LOCAL ROLE ' || _role;
  BEGIN
    EXECUTE _sql INTO _out;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN _out;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _state = RETURNED_SQLSTATE, _detail = PG_EXCEPTION_DETAIL;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN CASE WHEN _detail LIKE '{%' THEN (_detail::jsonb ->> 'code') || coalesce('/' || (_detail::jsonb ->> 'field'), '') ELSE _state END;
  END;
END $$;
CREATE FUNCTION pg_temp.save_school(_by int, _image text, _id uuid DEFAULT NULL, _name text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.api(_by, format('SELECT public.save_school(%L, %L, NULL, ''#112233'', ''#445566'', ARRAY[''Um''], ''{}'', NULL, %L)', _id,
                                 coalesce(_name, 'Ins02 Escola ' || gen_random_uuid()), _image)) $$;
CREATE FUNCTION pg_temp.save_event(_by int, _image text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.api(_by, format('SELECT public.save_church_event(NULL, ''Ins02 Evento'', ''x'', %L, NULL, NULL, %L, NULL, %L)',
                                 (public.sp_today() + 20)::timestamp + time '19:00', _image, '{"accepts_guests": false, "prices": [{"amount": 0, "until": null}]}')) $$;
CREATE FUNCTION pg_temp.is_id(_r text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT coalesce(_r ~ '^[0-9a-f-]{36}$', false) $$;

-- ---------------------------------------------------------------------------
-- Massa: 1 Saulo (pastor)  2 Adão (Administrador)  3 Davi (só escolas)  4 Gil (só eventos)  5 Bruno (Membro)
-- ---------------------------------------------------------------------------
INSERT INTO public.roles (id, name) VALUES (pg_temp.m(903), 'Ins02 escolas'), (pg_temp.m(904), 'Ins02 eventos');
INSERT INTO public.role_permissions (role_id, permission) VALUES
  (pg_temp.m(903), 'manage_schools'), (pg_temp.m(903), 'create_schools'), (pg_temp.m(904), 'manage_events'), (pg_temp.m(904), 'create_events');
INSERT INTO public.members (id, name, gender, is_pastor, leader_id, has_leadership, mobile_whatsapp, role_id)
SELECT pg_temp.m(n), name, 'M', n = 1, CASE WHEN n > 1 THEN pg_temp.m(1) END, n > 1, '5198' || lpad((6000000 + n)::text, 7, '0'), role_id
  FROM (VALUES (1, 'Saulo Imagem', NULL::uuid), (2, 'Adão Imagem', (SELECT id FROM public.roles WHERE is_system)), (3, 'Davi Imagem', pg_temp.m(903)),
               (4, 'Gil Imagem', pg_temp.m(904)), (5, 'Bruno Imagem', public.default_role_id())) v (n, name, role_id) ORDER BY n;
INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.m(n), 'ins021-' || n || '@teste.invalid', now() FROM generate_series(1, 5) n;
INSERT INTO auth.sessions (id, user_id) SELECT pg_temp.m(n), pg_temp.m(n) FROM generate_series(1, 5) n;
UPDATE public.members SET auth_user_id = id WHERE id IN (SELECT pg_temp.m(n) FROM generate_series(1, 5) n);

-- ===========================================================================
-- 1. Estrutura e privilégios
-- ===========================================================================
SELECT is((SELECT relrowsecurity FROM pg_class WHERE oid = 'private.uploaded_images'::regclass), true, 'RLS ligado');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'private' AND tablename = 'uploaded_images'), 0, 'sem política');
SELECT is((SELECT string_agg(r || ' ' || p, ', ') FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
            WHERE has_table_privilege(r, 'private.uploaded_images', p)), NULL, 'nenhum privilégio para a API');
SELECT is((SELECT string_agg(r || ' ' || f::regprocedure, ', ' ORDER BY f::regprocedure::text, r) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r,
                  unnest(ARRAY['public.entity_image_authorize(text)', 'public.entity_image_register(text,text,uuid)', 'public.entity_image_orphans_claim(integer)',
                               'public.entity_image_orphans_done(text[])', 'private.image_in_use(text)', 'private.image_path_assert(text,text)']::regprocedure[]) f
            WHERE has_function_privilege(r, f, 'EXECUTE')),
  'authenticated entity_image_authorize(text), service_role entity_image_authorize(text), service_role entity_image_orphans_claim(integer), service_role entity_image_orphans_done(text[]), service_role entity_image_register(text,text,uuid)',
  'só a conferência de permissão é de quem está logado');
SELECT is((SELECT provolatile::text || prosecdef::text FROM pg_proc WHERE oid = 'private.image_path_assert(text,text)'::regprocedure), 'vtrue', 'a conferência trava a linha');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'), 0, 'nenhuma política no Storage: ninguém lista nem grava');

-- ===========================================================================
-- 2. Permissão e registro
-- ===========================================================================
SELECT is(pg_temp.api(3, 'SELECT public.entity_image_authorize(''school'')'), pg_temp.m(3)::text, 'quem gerencia escolas: o próprio cadastro');
SELECT is(pg_temp.api(4, 'SELECT public.entity_image_authorize(''event'')'), pg_temp.m(4)::text, 'quem gerencia eventos');
SELECT is((SELECT string_agg(pg_temp.api(n, format('SELECT public.entity_image_authorize(%L)', k)), ' ') FROM (VALUES (3, 'event'), (4, 'school'), (5, 'school'), (5, 'event'), (2, NULL), (2, 'class')) v (n, k)),
  '42501 42501 42501 42501 42501 42501', 'o outro tipo, sem permissão, tipo nulo e desconhecido');
DELETE FROM auth.sessions WHERE id = pg_temp.m(5);
SELECT is(pg_temp.api(5, 'SELECT public.entity_image_authorize(''school'')'), 'session_ended', 'o portão vem antes');
SELECT is(pg_temp.api(3, format('SELECT public.entity_image_register(''school'', ''jpeg'', %L)', pg_temp.m(3))), '42501', 'ninguém registra pela API');
SELECT matches(pg_temp.api(0, format('SELECT public.entity_image_register(''school'', ''jpeg'', %L)', pg_temp.m(3))), '^schools/[0-9a-f-]{36}\.jpg$', 'o caminho de escola');
SELECT matches(pg_temp.api(0, format('SELECT public.entity_image_register(''event'', ''webp'', %L)', pg_temp.m(4))), '^events/[0-9a-f-]{36}\.webp$', 'e de evento');
SELECT is((SELECT count(DISTINCT path)::int FROM private.uploaded_images WHERE uploaded_by IN (pg_temp.m(3), pg_temp.m(4))), 2, 'registrados com quem enviou');
SELECT is((SELECT string_agg(pg_temp.api(0, format('SELECT public.entity_image_register(%L, %L, %L)', k, f, m)), ' ') FROM (VALUES ('class', 'jpeg', pg_temp.m(3)), ('school', 'gif', pg_temp.m(3)), (NULL, 'png', pg_temp.m(3)), ('school', 'png', NULL), ('school', 'png', pg_temp.m(99))) v (k, f, m)),
  '23502 23502 23502 23502 23503', 'tipo, formato e pessoa desconhecidos');

-- ===========================================================================
-- 3. Salvar com a imagem
-- ===========================================================================
INSERT INTO private.uploaded_images (path, uploaded_by) VALUES
  (pg_temp.p('schools', 1), pg_temp.m(3)), (pg_temp.p('schools', 2), pg_temp.m(3)), (pg_temp.p('schools', 3), pg_temp.m(2)), (pg_temp.p('schools', 4), pg_temp.m(3)),
  (pg_temp.p('events', 1), pg_temp.m(4)), (pg_temp.p('events', 2), pg_temp.m(4)), (pg_temp.p('events', 3), pg_temp.m(2));
SELECT is(pg_temp.save_school(3, 'schools/x.jpg'), 'image_not_found/image_path', 'a que não foi enviada');
SELECT is(pg_temp.save_school(3, pg_temp.p('schools', 3)), 'image_not_found/image_path', 'a de outra pessoa, que ninguém usa');
SELECT is(pg_temp.is_id(pg_temp.save_school(3, pg_temp.p('schools', 1), _name => 'Ins02 Escola A')), true, 'a própria');
SELECT is((SELECT image_path FROM public.schools WHERE name = 'Ins02 Escola A'), pg_temp.p('schools', 1), 'fica gravada');
SELECT is(pg_temp.is_id(pg_temp.save_school(2, pg_temp.p('schools', 1))), true, 'a que já está em uso serve para outra pessoa');
SELECT is(pg_temp.save_school(2, pg_temp.p('events', 3)), '23514', 'a de evento não serve para escola');
SELECT is(pg_temp.save_event(2, pg_temp.p('schools', 3)), '23514', 'nem a de escola para evento');
SELECT is(pg_temp.is_id(pg_temp.save_event(4, pg_temp.p('events', 1))), true, 'evento com a própria');
SELECT is(pg_temp.is_id(pg_temp.save_event(2, pg_temp.p('events', 1))), true, 'GER-04: o duplicado leva a mesma, enviada por outra pessoa');
SELECT is(pg_temp.is_id(pg_temp.save_event(4, NULL)), true, 'sem imagem');
-- Editar
CREATE FUNCTION pg_temp.a() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.schools WHERE name = 'Ins02 Escola A' $$;
DELETE FROM private.uploaded_images WHERE path = pg_temp.p('schools', 1);
SELECT is(pg_temp.is_id(pg_temp.save_school(3, pg_temp.p('schools', 1), pg_temp.a(), 'Ins02 Escola A')), true, 'a que já estava não é conferida de novo');
SELECT is(pg_temp.is_id(pg_temp.save_school(3, NULL, pg_temp.a(), 'Ins02 Escola A')) AND (SELECT image_path FROM public.schools WHERE id = pg_temp.a()) IS NOT NULL, true, 'nula, na escola, fica como está');
SELECT is(pg_temp.is_id(pg_temp.save_school(3, '', pg_temp.a(), 'Ins02 Escola A')), true, 'vazia');
SELECT is((SELECT image_path FROM public.schools WHERE id = pg_temp.a()), NULL, 'remove');
SELECT is(pg_temp.save_school(3, pg_temp.p('schools', 3), pg_temp.a(), 'Ins02 Escola A'), 'image_not_found/image_path', 'e a troca é conferida');
SELECT is(pg_temp.is_id(pg_temp.save_school(3, pg_temp.p('schools', 2), pg_temp.a(), 'Ins02 Escola A')), true, 'trocada pela própria');

-- ===========================================================================
-- 4. As órfãs
-- ===========================================================================
CREATE FUNCTION pg_temp.claim(_limit int DEFAULT 100) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.api(0, format('SELECT array_to_string(public.entity_image_orphans_claim(%s), '' '')', _limit)) $$;
SELECT is(pg_temp.claim(), '', 'nada com menos de 24 horas');
UPDATE private.uploaded_images SET created_at = now() - interval '24 hours 1 minute' WHERE path <> pg_temp.p('schools', 4) AND path LIKE '%15021000%';
SELECT is(pg_temp.claim(1), pg_temp.p('events', 2), 'o lote');
SELECT is(pg_temp.claim(), concat_ws(' ', pg_temp.p('events', 2), pg_temp.p('events', 3), pg_temp.p('schools', 3)), 'só as que nenhuma escola nem evento usa; a já marcada volta');
SELECT is((SELECT count(*)::int FROM private.uploaded_images WHERE discarded_at IS NOT NULL), 3, 'marcadas');
SELECT is(pg_temp.save_event(4, pg_temp.p('events', 2)), 'image_not_found/image_path', 'a marcada não serve mais');
SELECT is(pg_temp.api(0, format('SELECT 1 FROM public.entity_image_orphans_done(ARRAY[%L, %L])', pg_temp.p('events', 2), pg_temp.p('schools', 4))), '1', 'confirmar');
SELECT is((SELECT string_agg(path, ' ' ORDER BY path) FROM private.uploaded_images WHERE path IN (pg_temp.p('events', 2), pg_temp.p('schools', 4))), pg_temp.p('schools', 4), 'só apaga o registro da marcada');
-- O evento duplicado: tirar a imagem de um não a tira do outro; excluídos também contam
UPDATE public.church_events SET image_path = NULL WHERE id = (SELECT id FROM public.church_events WHERE image_path = pg_temp.p('events', 1) LIMIT 1);
UPDATE public.church_events SET deleted_at = now() WHERE image_path = pg_temp.p('events', 1);
SELECT is(pg_temp.claim() LIKE '%' || pg_temp.p('events', 1) || '%', false, 'a usada só por um evento excluído fica');
UPDATE public.church_events SET image_path = NULL WHERE image_path = pg_temp.p('events', 1);
SELECT is(pg_temp.claim() LIKE '%' || pg_temp.p('events', 1) || '%', true, 'sem uso nenhum, sai');

-- ===========================================================================
-- 5. O formato do caminho nas tabelas
-- ===========================================================================
SELECT throws_ok(format('INSERT INTO private.uploaded_images (path, uploaded_by) VALUES (%L, %L)', x, pg_temp.m(3)), '23514', NULL, 'caminho recusado: ' || x)
  FROM (VALUES ('schools/../x.jpg'), ('schools/' || pg_temp.m(1) || '.html'), ('outros/' || pg_temp.m(1) || '.jpg')) v (x);
SELECT throws_ok(format('UPDATE public.schools SET image_path = %L WHERE id = pg_temp.a()', pg_temp.p('events', 1)), '23514', NULL, 'escola, só schools/');
SELECT throws_ok(format('UPDATE public.church_events SET image_path = %L WHERE title = ''Ins02 Evento''', pg_temp.p('schools', 2)), '23514', NULL, 'evento, só events/');

SELECT * FROM finish();
ROLLBACK;
