-- ESC.01 (migration 5 de 6) — Escolas: escrita. Ver docs/specs/escolas-e-eventos.md no repositório
-- apps-mci (ESC-01 a ESC-37; DT-EE-01, DT-EE-02, DT-EE-31, DT-EE-32).
--
-- Conteúdo:
--   1. Funções internas em private (sem EXECUTE pela API).
--   2. Escolas: save_school, set_school_active, delete_school.
--   3. Turmas: save_school_class, save_class_lessons, close_school_class, reopen_school_class,
--      delete_school_class.
--   4. Alunos: enroll_members, remove_enrollment, set_enrollment_status.
--   5. Chamada: save_attendance.
--   6. Certificações: grant_certification, revoke_certification.
--   7. person_options: o seletor de pessoas.
--   8. Privilégios: EXECUTE só para authenticated.
--
-- Em toda RPC, a ordem é: portão e permissão (42501) → forma da entrada → travas → existência →
-- turma encerrada → regras → gravação. Recusas de regra: 22023 com HINT 'app_error' e DETAIL
-- { code, field, … } (public._del_raise); as de lote, code 'batch_refused' com
-- items [{ id, name, code, message }], um item por problema, e nada é gravado.
--
-- ORDEM DAS TRAVAS, igual em todas (nenhuma pega uma "de cima" depois de uma "de baixo"):
--   1. turma (school_classes)
--        FOR UPDATE         save_school_class (edição), save_class_lessons, close_school_class,
--                           reopen_school_class, delete_school_class
--        FOR NO KEY UPDATE  enroll_members, remove_enrollment
--        FOR SHARE          set_enrollment_status, save_attendance
--   2. escola (schools)
--        FOR NO KEY UPDATE  save_school (edição), set_school_active, delete_school
--        FOR SHARE          save_school_class (criação ou troca de escola), grant_certification
--      e, logo depois dela, a trava única dos pré-requisitos (save_school, se o conjunto muda, e
--      delete_school). NO KEY UPDATE, e não UPDATE: a FK de um pré-requisito pega KEY SHARE na linha
--      da escola exigida com a trava única na mão, e com FOR UPDATE as duas poderiam se esperar.
--   3. aula (school_class_lessons) FOR UPDATE: save_attendance
--   4. membros FOR KEY SHARE, por id, com quem grava junto: a exclusão de membro (delete_member, E2.01)
--      trava as linhas FOR UPDATE, também por id. Depois dela, a exclusão é conferida de novo.
--   5. (membro, escola): trava consultiva, por id do membro
--   6. linhas de matrícula e de certificação
--
-- Em READ COMMITTED, cada comando tem o próprio snapshot: o que é lido depois da trava enxerga o que a
-- outra transação gravou. Os índices únicos são a última garantia.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Funções internas
-- ===========================================================================
-- O portão (viewer_member_id) e a permissão. Devolve quem está logado.
CREATE OR REPLACE FUNCTION private.school_assert_manager(_also_create boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me uuid := public.viewer_member_id();
BEGIN
  IF _me IS NULL
     OR NOT coalesce(public.viewer_has('manage_schools'::public.permission_action), false)
     OR (_also_create AND NOT coalesce(public.viewer_has('create_schools'::public.permission_action), false)) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  RETURN _me;
END;
$$;

-- Texto livre: sem espaços nas pontas; vazio vira nulo.
CREATE OR REPLACE FUNCTION private.school_text(_t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$ SELECT nullif(btrim(regexp_replace(_t, '^\s+|\s+$', '', 'g')), '') $$;

-- Limite técnico de tamanho.
CREATE OR REPLACE FUNCTION private.school_assert_length(_value text, _max integer, _label text, _field text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF char_length(_value) > _max THEN
    PERFORM public._del_raise('text_too_long', format('%s pode ter no máximo %s caracteres.', _label, _max),
                              jsonb_build_object('field', _field, 'max', _max));
  END IF;
END;
$$;

-- Cor (ESC-37): '#rrggbb' em minúsculas, ou nulo.
CREATE OR REPLACE FUNCTION private.school_color(_value text, _field text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  _c text := lower(private.school_text(_value));
BEGIN
  IF _c !~ '^#[0-9a-f]{6}$' THEN
    PERFORM public._del_raise('color_invalid', 'Informe a cor no formato #RRGGBB.', jsonb_build_object('field', _field));
  END IF;
  RETURN _c;
END;
$$;

-- Ids sem nulos nem repetição, em ordem.
CREATE OR REPLACE FUNCTION private.school_ids(_ids uuid[])
RETURNS uuid[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$ SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}'::uuid[]) FROM unnest(_ids) x WHERE x IS NOT NULL $$;

-- Recusa de lote: com um pedido só, a mensagem é a do problema; com mais, o cabeçalho e uma linha por
-- problema ("Nome: mensagem").
CREATE OR REPLACE FUNCTION private.school_raise_batch(_field text, _items jsonb, _requested integer, _header text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _message text;
BEGIN
  IF _requested = 1 THEN
    SELECT string_agg(i.item ->> 'message', ' ' ORDER BY i.n) INTO _message
      FROM jsonb_array_elements(_items) WITH ORDINALITY i (item, n);
  ELSE
    SELECT _header || E'\n' || string_agg(
             coalesce(i.item ->> 'name' || ': ', '')
             || lower(left(i.item ->> 'message', 1)) || substr(i.item ->> 'message', 2), E'\n' ORDER BY i.n)
      INTO _message
      FROM jsonb_array_elements(_items) WITH ORDINALITY i (item, n);
  END IF;
  PERFORM public._del_raise('batch_refused', _message, jsonb_build_object('field', _field, 'items', _items));
END;
$$;

-- Trava 2b: uma edição de pré-requisitos por vez (ESC-04).
CREATE OR REPLACE FUNCTION private.school_lock_prerequisites()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$ SELECT pg_advisory_xact_lock(hashtextextended('schools:prerequisites', 0)) $$;

-- Travas 4 e 5: os membros (com quem grava) e depois (membro, escola), sempre por id.
CREATE OR REPLACE FUNCTION private.school_lock_members(_member_ids uuid[], _me uuid, _school_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _id uuid;
BEGIN
  PERFORM 1 FROM public.members m WHERE m.id = ANY (_member_ids || _me) ORDER BY m.id FOR KEY SHARE;
  IF _school_id IS NOT NULL THEN
    FOREACH _id IN ARRAY private.school_ids(_member_ids) LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('schools:member:' || _id::text || ':' || _school_id::text, 0));
    END LOOP;
  END IF;
END;
$$;

-- As escolas exigidas sem certificação do membro, pelo nome (ESC-04).
CREATE OR REPLACE FUNCTION private.school_missing_prerequisites(_member_id uuid, _school_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(r.name ORDER BY r.name, r.id), '{}'::text[])
    FROM public.school_prerequisites p
    JOIN public.schools r ON r.id = p.required_school_id AND r.deleted_at IS NULL
   WHERE p.school_id = _school_id
     AND NOT EXISTS (SELECT 1 FROM public.member_certifications mc
                      WHERE mc.member_id = _member_id AND mc.school_id = p.required_school_id
                        AND mc.deleted_at IS NULL)
$$;

-- A certificação conforme as matrículas aprovadas (ESC-23, ESC-24, ESC-26, ESC-27). Chamada depois de
-- gravar a mudança, com a trava de (membro, escola) na mão. A Auditoria sai dos triggers.
CREATE OR REPLACE FUNCTION private.school_sync_certification(_member_id uuid, _school_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _cert public.member_certifications;
  _best public.school_enrollments;
BEGIN
  SELECT mc.* INTO _cert
    FROM public.member_certifications mc
   WHERE mc.member_id = _member_id AND mc.school_id = _school_id AND mc.deleted_at IS NULL
     FOR UPDATE;

  -- A existente vale enquanto a origem dela valer: a manual sempre; a de turma, com a matrícula aprovada.
  IF _cert.id IS NOT NULL
     AND (_cert.source = 'manual'
          OR EXISTS (SELECT 1 FROM public.school_enrollments e
                      WHERE e.id = _cert.enrollment_id AND e.status = 'approved' AND e.deleted_at IS NULL)) THEN
    RETURN;
  END IF;

  -- A aprovada mais antiga: data da aprovação, hora da marcação, id (ESC-26).
  SELECT e.* INTO _best
    FROM public.school_enrollments e
   WHERE e.member_id = _member_id AND e.school_id = _school_id AND e.status = 'approved' AND e.deleted_at IS NULL
   ORDER BY e.approved_on, e.status_changed_at, e.id
   LIMIT 1;

  IF _cert.id IS NULL THEN
    IF _best.id IS NOT NULL THEN
      INSERT INTO public.member_certifications (member_id, school_id, source, enrollment_id, completed_on)
      VALUES (_member_id, _school_id, 'enrollment', _best.id, _best.approved_on);
    END IF;
  ELSIF _best.id IS NOT NULL THEN
    UPDATE public.member_certifications mc
       SET enrollment_id = _best.id, completed_on = _best.approved_on
     WHERE mc.id = _cert.id;
  ELSE
    UPDATE public.member_certifications mc SET deleted_at = now() WHERE mc.id = _cert.id;
  END IF;
END;
$$;

-- Aulas para a Auditoria: [{ position, title, lesson_date }].
CREATE OR REPLACE FUNCTION private.school_lessons_json(_entity public.event_entity, _id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE _entity
           WHEN 'school' THEN
             (SELECT coalesce(jsonb_agg(jsonb_build_object('position', l.position, 'title', l.title)
                                        ORDER BY l.position), '[]'::jsonb)
                FROM public.school_lessons l WHERE l.school_id = _id)
           ELSE
             (SELECT coalesce(jsonb_agg(jsonb_build_object('position', l.position, 'title', l.title,
                                                           'lesson_date', l.lesson_date)
                                        ORDER BY l.position), '[]'::jsonb)
                FROM public.school_class_lessons l WHERE l.class_id = _id)
         END
$$;

-- { count: { from, to }, changed: [{ position, from, to }] }, ou nulo se nada mudou. Sem "from", a aula
-- entrou; sem "to", saiu.
CREATE OR REPLACE FUNCTION private.school_lessons_diff(_old jsonb, _new jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN count(*) > 0 THEN
           jsonb_build_object(
             'count', jsonb_build_object('from', jsonb_array_length(_old), 'to', jsonb_array_length(_new)),
             'changed', jsonb_agg(jsonb_build_object('position', coalesce(o.item -> 'position', n.item -> 'position'),
                                                     'from', o.item - 'position', 'to', n.item - 'position')
                                  ORDER BY coalesce(o.item ->> 'position', n.item ->> 'position')::int))
         END
    FROM jsonb_array_elements(_old) o (item)
    FULL JOIN jsonb_array_elements(_new) n (item) ON n.item -> 'position' = o.item -> 'position'
   WHERE o.item IS DISTINCT FROM n.item
$$;

-- [{ id, name }] de escolas ou de membros, pelo nome.
CREATE OR REPLACE FUNCTION private.school_ref_items(_entity public.event_entity, _ids uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) ORDER BY r.name, r.id), '[]'::jsonb)
    FROM (SELECT s.id, s.name FROM public.schools s WHERE _entity = 'school' AND s.id = ANY (_ids)
          UNION ALL
          SELECT m.id, m.name FROM public.members m WHERE _entity = 'member' AND m.id = ANY (_ids)) r
$$;

-- { added, removed }, ou nulo se o conjunto é o mesmo.
CREATE OR REPLACE FUNCTION private.school_refs_diff(_entity public.event_entity, _old uuid[], _new uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN NOT (_old @> _new AND _old <@ _new) THEN
           jsonb_build_object(
             'added',   private.school_ref_items(_entity, ARRAY(SELECT unnest(_new) EXCEPT SELECT unnest(_old))),
             'removed', private.school_ref_items(_entity, ARRAY(SELECT unnest(_old) EXCEPT SELECT unnest(_new))))
         END
$$;

-- ===========================================================================
-- 2. Escolas
-- ===========================================================================
-- Cria (_id nulo: também "Criar Escolas") ou edita. Nenhuma turma é tocada (ESC-03).
CREATE OR REPLACE FUNCTION public.save_school(
  _id uuid, _name text, _description text, _primary_color text, _secondary_color text,
  _lesson_titles text[], _prerequisite_ids uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _creating constant boolean := _id IS NULL;
  _sid uuid := _id;
  _lessons constant integer := coalesce(cardinality(_lesson_titles), 0);
  _required constant uuid[] := private.school_ids(_prerequisite_ids);
  _current uuid[] := '{}';
  _before jsonb := '[]';
  _set jsonb := '{}';
  _constraint text;
BEGIN
  PERFORM private.school_assert_manager(_creating);

  -- Forma
  _name := private.school_text(_name);
  _description := private.school_text(_description);
  IF _name IS NULL THEN
    PERFORM public._del_raise('school_name_required', 'Informe o nome da escola.', '{"field": "name"}');
  END IF;
  PERFORM private.school_assert_length(_name, 120, 'O nome da escola', 'name');
  PERFORM private.school_assert_length(_description, 2000, 'A descrição', 'description');
  _primary_color := private.school_color(_primary_color, 'primary_color');
  _secondary_color := private.school_color(_secondary_color, 'secondary_color');
  IF _lessons = 0 THEN
    PERFORM public._del_raise('lesson_required', 'A escola precisa ter pelo menos 1 aula.', '{"field": "lessons"}');
  ELSIF _lessons > 100 THEN
    PERFORM public._del_raise('too_many_lessons', 'A escola pode ter no máximo 100 aulas.', '{"field": "lessons"}');
  END IF;
  _lesson_titles := ARRAY(SELECT private.school_text(t.title) FROM unnest(_lesson_titles) WITH ORDINALITY t (title, n)
                           ORDER BY t.n);
  PERFORM private.school_assert_length(t.title, 200, 'O título da aula', 'lessons') FROM unnest(_lesson_titles) t (title);

  -- Travas: a escola e, se os pré-requisitos mudam, a trava única deles
  IF NOT _creating THEN
    PERFORM 1 FROM public.schools s WHERE s.id = _sid AND s.deleted_at IS NULL FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      PERFORM public._del_raise('school_not_found', 'Escola não encontrada.');
    END IF;
    SELECT private.school_ids(array_agg(p.required_school_id)) INTO _current
      FROM public.school_prerequisites p WHERE p.school_id = _sid;
  END IF;

  -- Pré-requisitos (ESC-04)
  IF _current IS DISTINCT FROM _required THEN
    PERFORM private.school_lock_prerequisites();
    IF _sid = ANY (_required) THEN
      PERFORM public._del_raise('prerequisite_self', 'Uma escola não pode ser pré-requisito dela mesma.',
                                '{"field": "prerequisites"}');
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(_required) r (id)
                WHERE NOT EXISTS (SELECT 1 FROM public.schools s WHERE s.id = r.id AND s.deleted_at IS NULL)) THEN
      PERFORM public._del_raise('prerequisite_not_found', 'Pré-requisito não encontrado.', '{"field": "prerequisites"}');
    END IF;
    IF EXISTS (
      WITH RECURSIVE chain (id) AS (
        SELECT r.id FROM unnest(_required) r (id)
        UNION
        SELECT p.required_school_id
          FROM chain c
          JOIN public.school_prerequisites p ON p.school_id = c.id
          JOIN public.schools s ON s.id = p.school_id AND s.deleted_at IS NULL
      )
      SELECT 1 FROM chain c WHERE c.id = _sid) THEN
      PERFORM public._del_raise('prerequisite_cycle', 'Os pré-requisitos não podem formar um ciclo.',
                                '{"field": "prerequisites"}');
    END IF;
  END IF;

  -- A escola; o nome repetido também pelo índice, se outra gravação chegar junto (ESC-02)
  IF EXISTS (SELECT 1 FROM public.schools s
              WHERE s.deleted_at IS NULL AND s.id IS DISTINCT FROM _sid
                AND public.search_normalize(s.name) = public.search_normalize(_name)) THEN
    PERFORM public._del_raise('school_name_taken', 'Já existe uma escola com este nome.', '{"field": "name"}');
  END IF;
  BEGIN
    IF _creating THEN
      INSERT INTO public.schools (name, description, primary_color, secondary_color)
      VALUES (_name, _description, _primary_color, _secondary_color)
      RETURNING id INTO _sid;
    ELSE
      UPDATE public.schools s
         SET name = _name, description = _description, primary_color = _primary_color, secondary_color = _secondary_color
       WHERE s.id = _sid;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS _constraint = CONSTRAINT_NAME;
    IF _constraint IS DISTINCT FROM 'schools_name_key' THEN
      RAISE;
    END IF;
    PERFORM public._del_raise('school_name_taken', 'Já existe uma escola com este nome.', '{"field": "name"}');
  END;

  -- Aulas: o modelo inteiro, só se mudou (ESC-03)
  IF NOT _creating THEN
    _before := private.school_lessons_json('school', _sid);
  END IF;
  IF _creating OR ARRAY(SELECT l.title FROM public.school_lessons l WHERE l.school_id = _sid ORDER BY l.position)
                  IS DISTINCT FROM _lesson_titles THEN
    DELETE FROM public.school_lessons l WHERE l.school_id = _sid;
    INSERT INTO public.school_lessons (school_id, position, title)
    SELECT _sid, t.n, t.title FROM unnest(_lesson_titles) WITH ORDINALITY t (title, n);
  END IF;

  IF _current IS DISTINCT FROM _required THEN
    DELETE FROM public.school_prerequisites p WHERE p.school_id = _sid AND p.required_school_id <> ALL (_required);
    INSERT INTO public.school_prerequisites (school_id, required_school_id)
    SELECT _sid, r.id FROM unnest(_required) r (id)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Auditoria dos filhos, no evento da escola
  IF _creating THEN
    _set := jsonb_build_object('lessons', jsonb_build_object('all', private.school_lessons_json('school', _sid)),
                               'prerequisites', jsonb_build_object('all', private.school_ref_items('school', _required)));
  ELSE
    _set := jsonb_strip_nulls(jsonb_build_object(
              'prerequisites', private.school_refs_diff('school', _current, _required)));
    IF _before IS DISTINCT FROM private.school_lessons_json('school', _sid) THEN
      _set := _set || jsonb_build_object('lessons',
                        private.school_lessons_diff(_before, private.school_lessons_json('school', _sid)));
    END IF;
  END IF;
  PERFORM private.school_audit_children('school', _sid, _set);
  RETURN _sid;
END;
$$;

-- Ativar e desativar (ESC-05). Sem mudança, nada é gravado.
CREATE OR REPLACE FUNCTION public.set_school_active(_id uuid, _is_active boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.school_assert_manager();
  IF _is_active IS NULL THEN
    PERFORM public._del_raise('invalid_input', 'Informe se a escola está ativa.', '{"field": "is_active"}');
  END IF;
  PERFORM 1 FROM public.schools s WHERE s.id = _id AND s.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('school_not_found', 'Escola não encontrada.');
  END IF;
  UPDATE public.schools s SET is_active = _is_active WHERE s.id = _id AND s.is_active <> _is_active;
END;
$$;

-- Exclusão lógica (ESC-32): "Criar Escolas" e "Gerenciar Escolas".
CREATE OR REPLACE FUNCTION public.delete_school(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager(true);
  _names text;
  _member_ids uuid[];
BEGIN
  PERFORM 1 FROM public.schools s WHERE s.id = _id AND s.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('school_not_found', 'Escola não encontrada.');
  END IF;
  PERFORM private.school_lock_prerequisites();

  IF EXISTS (SELECT 1 FROM public.school_classes c WHERE c.school_id = _id AND c.deleted_at IS NULL) THEN
    PERFORM public._del_raise('school_has_classes', 'Exclua as turmas desta escola antes.');
  END IF;
  SELECT string_agg(s.name, ', ' ORDER BY s.name, s.id) INTO _names
    FROM public.school_prerequisites p
    JOIN public.schools s ON s.id = p.school_id AND s.deleted_at IS NULL
   WHERE p.required_school_id = _id;
  IF _names IS NOT NULL THEN
    PERFORM public._del_raise('school_is_prerequisite',
      format('Esta escola é pré-requisito de: %s. Retire o pré-requisito antes.', _names));
  END IF;

  -- As certificações de membros excluídos não contam na trava e saem junto (ESC-33). As travas vêm
  -- antes da conferência: uma restauração que chegue junto espera ou é vista.
  SELECT private.school_ids(array_agg(mc.member_id)) INTO _member_ids
    FROM public.member_certifications mc WHERE mc.school_id = _id AND mc.deleted_at IS NULL;
  PERFORM private.school_lock_members(_member_ids, _me, _id);
  IF EXISTS (SELECT 1 FROM public.member_certifications mc
               JOIN public.members m ON m.id = mc.member_id AND m.deleted_at IS NULL
              WHERE mc.school_id = _id AND mc.deleted_at IS NULL) THEN
    PERFORM public._del_raise('school_has_certifications',
                              'Esta escola tem certificações. Revogue-as antes ou desative a escola.');
  END IF;

  UPDATE public.member_certifications mc SET deleted_at = now() WHERE mc.school_id = _id AND mc.deleted_at IS NULL;
  UPDATE public.schools s SET deleted_at = now() WHERE s.id = _id;
END;
$$;

-- ===========================================================================
-- 3. Turmas
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.save_school_class(
  _id uuid, _school_id uuid, _name text, _start_date date, _end_date date, _meeting_day text,
  _meeting_time time, _location text, _materials text, _teacher_ids uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _creating constant boolean := _id IS NULL;
  _cid uuid := _id;
  _teachers constant uuid[] := private.school_ids(_teacher_ids);
  _old public.school_classes;
  _school public.schools;
  _new_school boolean := true;                       -- criação ou troca: as aulas são copiadas da escola
  _current uuid[] := '{}';                           -- os professores de antes, sem os excluídos
  _before jsonb := '[]';
  _items jsonb;
  _set jsonb;
  _constraint text;
BEGIN
  -- Forma
  IF _school_id IS NULL THEN
    PERFORM public._del_raise('school_required', 'Escolha a escola da turma.', '{"field": "school_id"}');
  END IF;
  _name := private.school_text(_name);
  _location := private.school_text(_location);
  _materials := private.school_text(_materials);
  _meeting_day := private.school_text(_meeting_day);
  IF _name IS NULL THEN
    PERFORM public._del_raise('class_name_required', 'Informe o nome da turma.', '{"field": "name"}');
  END IF;
  PERFORM private.school_assert_length(_name, 60, 'O nome da turma', 'name');
  IF NOT coalesce(isfinite(_start_date), false) OR NOT coalesce(isfinite(_end_date), false) THEN
    PERFORM public._del_raise('period_required', 'Informe as datas de início e de fim.', jsonb_build_object(
      'field', CASE WHEN coalesce(isfinite(_start_date), false) THEN 'end_date' ELSE 'start_date' END));
  END IF;
  IF _end_date < _start_date THEN
    PERFORM public._del_raise('period_invalid', 'A data de fim não pode ser anterior à data de início.',
                              '{"field": "end_date"}');
  END IF;
  IF _meeting_day <> ALL (public.cell_weekdays()) THEN
    PERFORM public._del_raise('meeting_day_invalid', 'Dia da semana inválido.', '{"field": "meeting_day"}');
  END IF;
  IF _meeting_time >= time '24:00' THEN
    PERFORM public._del_raise('meeting_time_invalid', 'Horário inválido.', '{"field": "meeting_time"}');
  END IF;
  _meeting_time := public.normalize_meeting_time(_meeting_time);
  PERFORM private.school_assert_length(_location, 200, 'O local', 'location');
  PERFORM private.school_assert_length(_materials, 5000, 'O material', 'materials');
  IF cardinality(_teachers) = 0 THEN
    PERFORM public._del_raise('teachers_required', 'Escolha pelo menos um professor.', '{"field": "teacher_ids"}');
  ELSIF cardinality(_teachers) > 100 THEN
    PERFORM public._del_raise('too_many_teachers', 'Escolha no máximo 100 professores.', '{"field": "teacher_ids"}');
  END IF;

  -- Travas: turma → escola → membros
  IF NOT _creating THEN
    SELECT c.* INTO _old FROM public.school_classes c WHERE c.id = _cid AND c.deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
    END IF;
    IF _old.closed_at IS NOT NULL THEN
      PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
    END IF;
    _new_school := _old.school_id <> _school_id;
  END IF;
  IF _new_school THEN
    SELECT s.* INTO _school FROM public.schools s WHERE s.id = _school_id AND s.deleted_at IS NULL FOR SHARE;
    IF NOT FOUND THEN
      PERFORM public._del_raise('school_not_found', 'Escola não encontrada.', '{"field": "school_id"}');
    END IF;
    IF NOT _creating AND EXISTS (SELECT 1 FROM public.school_enrollments e WHERE e.class_id = _cid) THEN   -- o removido conta
      PERFORM public._del_raise('school_locked',
        'Não é possível trocar a escola de uma turma que já tem alunos ou inscrições.', '{"field": "school_id"}');
    END IF;
    IF NOT _school.is_active THEN                                                                          -- ESC-05
      PERFORM public._del_raise('school_inactive', 'Esta escola está inativa.', '{"field": "school_id"}');
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.school_class_lessons l
                WHERE l.class_id = _cid AND l.lesson_date NOT BETWEEN _start_date AND _end_date) THEN      -- ESC-07
      PERFORM public._del_raise('lessons_outside_period',
        'Há aulas com data fora do novo período. Ajuste as datas das aulas antes.', jsonb_build_object(
          'field', CASE WHEN EXISTS (SELECT 1 FROM public.school_class_lessons l
                                      WHERE l.class_id = _cid AND l.lesson_date < _start_date)
                        THEN 'start_date' ELSE 'end_date' END));
    END IF;
    IF _start_date > public.sp_today()                                                                     -- ESC-17
       AND EXISTS (SELECT 1 FROM public.school_class_lessons l
                     JOIN public.school_attendance a ON a.class_lesson_id = l.id
                     JOIN public.school_enrollments e ON e.id = a.enrollment_id AND e.deleted_at IS NULL
                    WHERE l.class_id = _cid AND l.lesson_date IS NULL) THEN
      PERFORM public._del_raise('start_after_today_with_attendance',
        'Há aulas sem data com chamada lançada. O início da turma não pode passar de hoje.', '{"field": "start_date"}');
    END IF;
  END IF;

  -- Professores (ESC-09). Quem já era continua, mesmo inativo.
  PERFORM private.school_lock_members(_teachers, _me);
  SELECT coalesce(array_agg(t.member_id), '{}'::uuid[]) INTO _current
    FROM public.school_class_teachers t
    JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
   WHERE t.class_id = _cid;
  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'code', p.code, 'message', p.message)
                   ORDER BY p.name NULLS LAST, p.id) INTO _items
    FROM (SELECT t.id, m.name, x.code, x.message
            FROM unnest(_teachers) t (id)
            LEFT JOIN public.members m ON m.id = t.id AND m.deleted_at IS NULL
           CROSS JOIN LATERAL (VALUES
             ('member_not_found', 'Membro não encontrado.', m.id IS NULL),
             ('member_inactive', 'Este membro está inativo.',
              m.id IS NOT NULL AND m.is_active IS NOT TRUE AND t.id <> ALL (_current)),
             ('student_of_class', 'Esta pessoa é aluno(a) desta turma e não pode ser professor(a) dela.',
              m.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.school_enrollments e
                                            WHERE e.class_id = _cid AND e.member_id = t.id AND e.deleted_at IS NULL))
           ) x (code, message, applies)
           WHERE x.applies) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('teacher_ids', _items, cardinality(_teachers), 'A turma não foi salva.');
  END IF;

  -- A turma (ESC-06)
  IF EXISTS (SELECT 1 FROM public.school_classes c
              WHERE c.school_id = _school_id AND c.deleted_at IS NULL AND c.id IS DISTINCT FROM _cid
                AND public.search_normalize(c.name) = public.search_normalize(_name)) THEN
    PERFORM public._del_raise('class_name_taken', 'Já existe uma turma com este nome nesta escola.', '{"field": "name"}');
  END IF;
  BEGIN
    IF _creating THEN
      INSERT INTO public.school_classes (school_id, name, start_date, end_date, meeting_day, meeting_time, location, materials)
      VALUES (_school_id, _name, _start_date, _end_date, _meeting_day, _meeting_time, _location, _materials)
      RETURNING id INTO _cid;
    ELSE
      UPDATE public.school_classes c
         SET school_id = _school_id, name = _name, start_date = _start_date, end_date = _end_date,
             meeting_day = _meeting_day, meeting_time = _meeting_time, location = _location, materials = _materials
       WHERE c.id = _cid;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS _constraint = CONSTRAINT_NAME;
    IF _constraint IS DISTINCT FROM 'school_classes_name_key' THEN
      RAISE;
    END IF;
    PERFORM public._del_raise('class_name_taken', 'Já existe uma turma com este nome nesta escola.', '{"field": "name"}');
  END;

  -- A cópia das aulas, sem datas (ESC-08)
  IF _new_school THEN
    _before := private.school_lessons_json('school_class', _cid);
    DELETE FROM public.school_class_lessons l WHERE l.class_id = _cid;
    INSERT INTO public.school_class_lessons (class_id, position, title)
    SELECT _cid, l.position, l.title FROM public.school_lessons l WHERE l.school_id = _school_id;
  END IF;

  -- Os professores; a ligação do excluído fica, para voltar com ele (ESC-33)
  DELETE FROM public.school_class_teachers t WHERE t.class_id = _cid AND t.member_id = ANY (_current)
                                               AND t.member_id <> ALL (_teachers);
  INSERT INTO public.school_class_teachers (class_id, member_id)
  SELECT _cid, t.id FROM unnest(_teachers) t (id)
  ON CONFLICT DO NOTHING;

  IF _creating THEN
    _set := jsonb_build_object('lessons', jsonb_build_object('all', private.school_lessons_json('school_class', _cid)),
                               'teachers', jsonb_build_object('all', private.school_ref_items('member', _teachers)));
  ELSE
    _set := '{}'::jsonb;
    IF NOT (_current @> _teachers AND _current <@ _teachers) THEN
      _set := _set || jsonb_build_object('teachers', private.school_refs_diff('member', _current, _teachers));
    END IF;
    IF _new_school AND _before IS DISTINCT FROM private.school_lessons_json('school_class', _cid) THEN
      _set := _set || jsonb_build_object('lessons',
                        private.school_lessons_diff(_before, private.school_lessons_json('school_class', _cid)));
    END IF;
  END IF;
  PERFORM private.school_audit_children('school_class', _cid, _set);
  RETURN _cid;
END;
$$;

-- Título e data de todas as aulas: [{ id, title, lesson_date }]. A quantidade é fixa (ESC-08).
CREATE OR REPLACE FUNCTION public.save_class_lessons(_class_id uuid, _lessons jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _class public.school_classes;
  _today constant date := public.sp_today();
  _before jsonb;
  _after jsonb;
  _items jsonb;
BEGIN
  PERFORM private.school_assert_manager();
  IF jsonb_typeof(_lessons) IS DISTINCT FROM 'array'
     OR jsonb_array_length(_lessons) > 100
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_lessons) x (item)
                 WHERE jsonb_typeof(x.item) <> 'object'
                    OR coalesce(jsonb_typeof(x.item -> 'id'), '') <> 'string'
                    OR NOT pg_input_is_valid(x.item ->> 'id', 'uuid')
                    OR coalesce(jsonb_typeof(x.item -> 'title'), 'null') NOT IN ('string', 'null')
                    OR coalesce(jsonb_typeof(x.item -> 'lesson_date'), 'null') NOT IN ('string', 'null')) THEN
    PERFORM public._del_raise('invalid_input', 'Lista de aulas inválida.', '{"field": "lessons"}');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_lessons) x (item)
              WHERE x.item ->> 'lesson_date' !~ '^\d{4}-\d{2}-\d{2}$'
                 OR NOT pg_input_is_valid(x.item ->> 'lesson_date', 'date')) THEN
    PERFORM public._del_raise('lesson_date_invalid', 'Data da aula inválida.', '{"field": "lessons"}');
  END IF;
  PERFORM private.school_assert_length(private.school_text(x.item ->> 'title'), 200, 'O título da aula', 'lessons')
     FROM jsonb_array_elements(_lessons) x (item);

  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  IF ARRAY(SELECT (x.item ->> 'id')::uuid AS id FROM jsonb_array_elements(_lessons) x (item) ORDER BY id)
     IS DISTINCT FROM ARRAY(SELECT l.id FROM public.school_class_lessons l WHERE l.class_id = _class_id ORDER BY l.id) THEN
    PERFORM public._del_raise('lessons_count_changed', 'A quantidade de aulas da turma não pode ser alterada.',
                              '{"field": "lessons"}');
  END IF;

  -- Datas: no período (ESC-08) e, com chamada lançada, não futuras (ESC-17)
  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', 'Aula ' || p.position, 'code', p.code, 'message', p.message)
                   ORDER BY p.position) INTO _items
    FROM (SELECT l.id, l.position, v.code, v.message
            FROM jsonb_array_elements(_lessons) x (item)
            JOIN public.school_class_lessons l ON l.id = (x.item ->> 'id')::uuid
           CROSS JOIN LATERAL (SELECT (x.item ->> 'lesson_date')::date AS day) d
           CROSS JOIN LATERAL (VALUES
             ('lesson_outside_period', 'A data da aula precisa estar dentro do período da turma.',
              d.day NOT BETWEEN _class.start_date AND _class.end_date),
             ('future_date_with_attendance', 'Uma aula com chamada lançada não pode ter data futura.',
              coalesce(d.day, _class.start_date) > _today
              AND EXISTS (SELECT 1 FROM public.school_attendance a
                            JOIN public.school_enrollments e ON e.id = a.enrollment_id AND e.deleted_at IS NULL
                           WHERE a.class_lesson_id = l.id))
           ) v (code, message, applies)
           WHERE v.applies) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('lessons', _items, jsonb_array_length(_lessons), 'As aulas não foram salvas.');
  END IF;

  _before := private.school_lessons_json('school_class', _class_id);
  UPDATE public.school_class_lessons l
     SET title = n.title, lesson_date = n.lesson_date
    FROM (SELECT (x.item ->> 'id')::uuid AS id, private.school_text(x.item ->> 'title') AS title,
                 (x.item ->> 'lesson_date')::date AS lesson_date
            FROM jsonb_array_elements(_lessons) x (item)) n
   WHERE l.id = n.id AND (l.title, l.lesson_date) IS DISTINCT FROM (n.title, n.lesson_date);
  _after := private.school_lessons_json('school_class', _class_id);
  IF _before IS DISTINCT FROM _after THEN
    PERFORM private.school_audit_children('school_class', _class_id,
              jsonb_build_object('lessons', private.school_lessons_diff(_before, _after)));
  END IF;
END;
$$;

-- Encerrar (ESC-10): todos com a situação definida. Uma turma sem alunos também encerra.
CREATE OR REPLACE FUNCTION public.close_school_class(_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _class public.school_classes;
BEGIN
  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.school_enrollments e
               JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
              WHERE e.class_id = _class_id AND e.deleted_at IS NULL AND e.status = 'in_progress') THEN
    PERFORM public._del_raise('students_in_progress',
                              'Defina a situação de todos os alunos antes de encerrar a turma.');
  END IF;
  UPDATE public.school_classes c SET closed_at = now(), closed_by = _me WHERE c.id = _class_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_school_class(_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _class public.school_classes;
BEGIN
  PERFORM private.school_assert_manager();
  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NULL THEN
    PERFORM public._del_raise('class_not_closed', 'Esta turma não está encerrada.');
  END IF;
  UPDATE public.school_classes c SET closed_at = NULL, closed_by = NULL WHERE c.id = _class_id;
END;
$$;

-- Exclusão lógica da turma e das matrículas dela (ESC-31, ESC-32).
CREATE OR REPLACE FUNCTION public.delete_school_class(_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _class public.school_classes;
  _member_ids uuid[];
  _id uuid;
BEGIN
  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;

  SELECT private.school_ids(array_agg(e.member_id)) INTO _member_ids
    FROM public.school_enrollments e WHERE e.class_id = _class_id AND e.deleted_at IS NULL;
  PERFORM private.school_lock_members(_member_ids, _me, _class.school_id);
  -- O aprovado que está excluído não conta (ESC-33).
  IF EXISTS (SELECT 1 FROM public.school_enrollments e
               JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
              WHERE e.class_id = _class_id AND e.deleted_at IS NULL AND e.status = 'approved') THEN
    PERFORM public._del_raise('class_has_approved',
                              'Esta turma tem alunos aprovados. Desfaça as aprovações antes de excluí-la.');
  END IF;

  UPDATE public.school_classes c SET deleted_at = now() WHERE c.id = _class_id;
  UPDATE public.school_enrollments e SET deleted_at = now() WHERE e.class_id = _class_id AND e.deleted_at IS NULL;
  FOREACH _id IN ARRAY _member_ids LOOP
    PERFORM private.school_sync_certification(_id, _class.school_id);
  END LOOP;
END;
$$;

-- ===========================================================================
-- 4. Alunos
-- ===========================================================================
-- Matrícula direta, tudo ou nada (ESC-11). Devolve quantos entraram.
CREATE OR REPLACE FUNCTION public.enroll_members(_class_id uuid, _member_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _ids constant uuid[] := private.school_ids(_member_ids);
  _class public.school_classes;
  _items jsonb;
  _count integer;
BEGIN
  IF cardinality(_ids) = 0 THEN
    PERFORM public._del_raise('members_required', 'Escolha pelo menos um membro.', '{"field": "member_ids"}');
  ELSIF cardinality(_ids) > 1000 THEN
    PERFORM public._del_raise('too_many_members', 'Matricule no máximo 1000 membros por vez.', '{"field": "member_ids"}');
  END IF;

  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  PERFORM private.school_lock_members(_ids, _me, _class.school_id);

  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'code', p.code, 'message', p.message)
                   ORDER BY p.name NULLS LAST, p.id, p.n) INTO _items
    FROM (SELECT t.id, m.name, x.n, x.code, x.message
            FROM unnest(_ids) t (id)
            LEFT JOIN public.members m ON m.id = t.id AND m.deleted_at IS NULL
           CROSS JOIN LATERAL (
             SELECT EXISTS (SELECT 1 FROM public.school_enrollments e
                             WHERE e.class_id = _class_id AND e.member_id = t.id AND e.deleted_at IS NULL) AS here,
                    EXISTS (SELECT 1 FROM public.school_class_teachers ct
                             WHERE ct.class_id = _class_id AND ct.member_id = t.id) AS teaches,
                    (SELECT c.name FROM public.school_enrollments e
                       JOIN public.school_classes c ON c.id = e.class_id
                      WHERE e.member_id = t.id AND e.school_id = _class.school_id AND e.class_id <> _class_id
                        AND e.status = 'in_progress' AND e.deleted_at IS NULL) AS elsewhere,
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
              m.id IS NOT NULL AND NOT s.here AND cardinality(s.missing) > 0)
           ) x (n, code, message, applies)
           WHERE x.applies) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('member_ids', _items, cardinality(_ids), 'Nenhum membro foi matriculado.');
  END IF;

  INSERT INTO public.school_enrollments (class_id, school_id, member_id)
  SELECT _class_id, _class.school_id, t.id FROM unnest(_ids) t (id) ORDER BY t.id;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

-- Remover da turma (ESC-31, ESC-32). As presenças ficam gravadas e somem com a matrícula.
CREATE OR REPLACE FUNCTION public.remove_enrollment(_enrollment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _class public.school_classes;
  _enrollment public.school_enrollments;
BEGIN
  SELECT c.* INTO _class
    FROM public.school_classes c
   WHERE c.id = (SELECT e.class_id FROM public.school_enrollments e WHERE e.id = _enrollment_id)
     AND c.deleted_at IS NULL
     FOR NO KEY UPDATE;
  IF FOUND THEN
    SELECT e.* INTO _enrollment FROM public.school_enrollments e WHERE e.id = _enrollment_id;
    PERFORM private.school_lock_members(ARRAY[_enrollment.member_id], _me, _class.school_id);
    SELECT e.* INTO _enrollment
      FROM public.school_enrollments e
     WHERE e.id = _enrollment_id AND e.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM public.members m WHERE m.id = e.member_id AND m.deleted_at IS NULL)
       FOR UPDATE;
  END IF;
  IF _enrollment.id IS NULL THEN
    PERFORM public._del_raise('enrollment_not_found', 'Matrícula não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  IF _enrollment.status = 'approved' THEN
    PERFORM public._del_raise('enrollment_approved',
                              'Este aluno está aprovado. Desfaça a aprovação antes de removê-lo da turma.');
  END IF;
  UPDATE public.school_enrollments e SET deleted_at = now() WHERE e.id = _enrollment_id;
END;
$$;

-- A situação de um ou vários alunos da turma, tudo ou nada, com o mesmo motivo (ESC-19, ESC-20), e a
-- certificação na mesma transação (ESC-23). Devolve quantas mudaram.
CREATE OR REPLACE FUNCTION public.set_enrollment_status(
  _class_id uuid, _enrollment_ids uuid[], _status public.school_enrollment_status, _reason text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _ids constant uuid[] := private.school_ids(_enrollment_ids);
  _class public.school_classes;
  _items jsonb;
  _member_ids uuid[];
  _e record;
  _count integer := 0;
BEGIN
  IF cardinality(_ids) = 0 THEN
    PERFORM public._del_raise('enrollments_required', 'Escolha pelo menos um aluno.', '{"field": "enrollment_ids"}');
  ELSIF cardinality(_ids) > 1000 THEN
    PERFORM public._del_raise('too_many_enrollments', 'Altere no máximo 1000 matrículas por vez.',
                              '{"field": "enrollment_ids"}');
  END IF;
  IF _status IS NULL THEN
    PERFORM public._del_raise('status_required', 'Escolha a situação.', '{"field": "status"}');
  END IF;
  _reason := private.school_text(_reason);
  PERFORM private.school_assert_length(_reason, 500, 'O motivo', 'reason');

  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('class_not_found', 'Turma não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  SELECT private.school_ids(array_agg(e.member_id)) INTO _member_ids
    FROM public.school_enrollments e WHERE e.id = ANY (_ids) AND e.class_id = _class_id;
  PERFORM private.school_lock_members(_member_ids, _me, _class.school_id);
  PERFORM 1 FROM public.school_enrollments e WHERE e.id = ANY (_ids) AND e.class_id = _class_id ORDER BY e.id FOR UPDATE;

  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'code', p.code, 'message', p.message)
                   ORDER BY p.name NULLS LAST, p.id, p.n) INTO _items
    FROM (SELECT t.id, m.name, x.n, x.code, x.message
            FROM unnest(_ids) t (id)
            LEFT JOIN (public.school_enrollments e
                       JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL)
              ON e.id = t.id AND e.class_id = _class_id AND e.deleted_at IS NULL
           CROSS JOIN LATERAL (
             SELECT (SELECT c.name FROM public.school_enrollments o
                       JOIN public.school_classes c ON c.id = o.class_id
                      WHERE _status = 'in_progress' AND o.member_id = e.member_id AND o.school_id = _class.school_id
                        AND o.class_id <> _class_id AND o.status = 'in_progress' AND o.deleted_at IS NULL) AS elsewhere
           ) s
           CROSS JOIN LATERAL (VALUES
             (1, 'enrollment_not_found', 'Matrícula não encontrada nesta turma.', e.id IS NULL),
             (2, 'self', 'Você não pode definir a sua própria situação.', e.member_id = _me),
             (3, 'in_progress_elsewhere', format('Este membro já está cursando esta escola (turma %s).', s.elsewhere),
              s.elsewhere IS NOT NULL)
           ) x (n, code, message, applies)
           WHERE x.applies) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('enrollment_ids', _items, cardinality(_ids), 'Nenhuma situação foi alterada.');
  END IF;

  FOR _e IN
    SELECT e.id, e.member_id, e.status
      FROM public.school_enrollments e
     WHERE e.id = ANY (_ids) AND (e.status, e.status_reason) IS DISTINCT FROM (_status, _reason)
     ORDER BY e.member_id
  LOOP
    UPDATE public.school_enrollments e
       SET status = _status, status_reason = _reason, status_changed_at = now(), status_changed_by = _me,
           approved_on = CASE WHEN _status = 'approved' THEN coalesce(e.approved_on, public.sp_today()) END
     WHERE e.id = _e.id;
    IF (_e.status = 'approved') <> (_status = 'approved') THEN
      PERFORM private.school_sync_certification(_e.member_id, _class.school_id);
    END IF;
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;

-- ===========================================================================
-- 5. Chamada
-- ===========================================================================
-- Só os alunos alterados: [{ enrollment_id, status, justification }] (ESC-14 a ESC-18). O gestor e os
-- professores da turma. Um evento por aula. Devolve quantos registros mudaram.
CREATE OR REPLACE FUNCTION public.save_attendance(_class_lesson_id uuid, _entries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := public.viewer_member_id();
  _is_manager constant boolean := coalesce(public.viewer_has('manage_schools'::public.permission_action), false);
  _class public.school_classes;
  _lesson public.school_class_lessons;
  _changes jsonb;
BEGIN
  SELECT l.* INTO _lesson
    FROM public.school_class_lessons l
    JOIN public.school_classes c ON c.id = l.class_id AND c.deleted_at IS NULL
   WHERE l.id = _class_lesson_id;
  -- Sem permissão e aula que não existe são a mesma resposta para quem não é gestor.
  IF _me IS NULL OR NOT (_is_manager
       OR EXISTS (SELECT 1 FROM public.school_class_teachers t WHERE t.class_id = _lesson.class_id AND t.member_id = _me)) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;

  -- Forma
  IF jsonb_typeof(_entries) IS DISTINCT FROM 'array'
     OR jsonb_array_length(_entries) > 1000
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x (item)
                 WHERE jsonb_typeof(x.item) <> 'object'
                    OR coalesce(jsonb_typeof(x.item -> 'enrollment_id'), '') <> 'string'
                    OR NOT pg_input_is_valid(x.item ->> 'enrollment_id', 'uuid')
                    OR coalesce(jsonb_typeof(x.item -> 'justification'), 'null') NOT IN ('string', 'null')) THEN
    PERFORM public._del_raise('invalid_input', 'Chamada inválida.', '{"field": "entries"}');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x (item)
              WHERE coalesce(x.item ->> 'status', '') NOT IN ('present', 'absent', 'makeup')) THEN
    PERFORM public._del_raise('attendance_invalid', 'Presença inválida.', '{"field": "entries"}');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x (item)
              GROUP BY (x.item ->> 'enrollment_id')::uuid HAVING count(*) > 1) THEN
    PERFORM public._del_raise('duplicate_student', 'Aluno repetido na chamada.', '{"field": "entries"}');
  END IF;
  PERFORM private.school_assert_length(private.school_text(x.item ->> 'justification'), 500, 'A justificativa', 'entries')
     FROM jsonb_array_elements(_entries) x (item) WHERE x.item ->> 'status' = 'absent';

  -- Travas: turma → aula. O vínculo de professor é conferido de novo depois delas.
  SELECT c.* INTO _class FROM public.school_classes c WHERE c.id = _lesson.class_id AND c.deleted_at IS NULL FOR SHARE;
  IF FOUND THEN
    SELECT l.* INTO _lesson FROM public.school_class_lessons l WHERE l.id = _class_lesson_id FOR UPDATE;
  END IF;
  IF NOT (_is_manager
          OR EXISTS (SELECT 1 FROM public.school_class_teachers t WHERE t.class_id = _class.id AND t.member_id = _me)) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF _class.id IS NULL OR _lesson.id IS NULL THEN
    PERFORM public._del_raise('lesson_not_found', 'Aula não encontrada.');
  END IF;
  IF _class.closed_at IS NOT NULL THEN
    PERFORM public._del_raise('class_closed', 'Esta turma está encerrada.');
  END IF;
  IF coalesce(_lesson.lesson_date, _class.start_date) > public.sp_today() THEN                             -- ESC-17
    PERFORM public._del_raise('lesson_in_future',
                              'Não é possível lançar a chamada de uma aula que ainda não aconteceu.');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x (item)
              WHERE NOT EXISTS (SELECT 1 FROM public.school_enrollments e
                                  JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
                                 WHERE e.id = (x.item ->> 'enrollment_id')::uuid
                                   AND e.class_id = _class.id AND e.deleted_at IS NULL)) THEN
    PERFORM public._del_raise('student_not_found', 'Aluno não encontrado nesta turma.', '{"field": "entries"}');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_entries) x (item)
               JOIN public.school_enrollments e ON e.id = (x.item ->> 'enrollment_id')::uuid
              WHERE e.member_id = _me) THEN                                                                -- ESC-15
    PERFORM public._del_raise('own_attendance', 'Você não pode lançar a sua própria presença.', '{"field": "entries"}');
  END IF;

  -- Só o que muda. A justificativa só existe na falta. "before" lê o snapshot do comando: o valor antigo.
  WITH entries AS (
    SELECT (x.item ->> 'enrollment_id')::uuid AS enrollment_id,
           (x.item ->> 'status')::public.school_attendance_status AS status,
           CASE WHEN x.item ->> 'status' = 'absent' THEN private.school_text(x.item ->> 'justification') END AS justification
      FROM jsonb_array_elements(_entries) x (item)
  ), changed AS (
    SELECT n.enrollment_id, n.status, n.justification, a.status AS old_status, a.justification AS old_justification
      FROM entries n
      LEFT JOIN public.school_attendance a ON a.enrollment_id = n.enrollment_id AND a.class_lesson_id = _class_lesson_id
     WHERE a.enrollment_id IS NULL OR (a.status, a.justification) IS DISTINCT FROM (n.status, n.justification)
  ), saved AS (
    INSERT INTO public.school_attendance (enrollment_id, class_lesson_id, class_id, status, justification, recorded_at, recorded_by)
    SELECT c.enrollment_id, _class_lesson_id, _class.id, c.status, c.justification, now(), _me FROM changed c
    ON CONFLICT (enrollment_id, class_lesson_id) DO UPDATE
      SET status = excluded.status, justification = excluded.justification,
          recorded_at = excluded.recorded_at, recorded_by = excluded.recorded_by
    RETURNING enrollment_id
  )
  SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'from', c.old_status, 'to', c.status,
                                      'justification_changed', c.justification IS DISTINCT FROM c.old_justification)
                   ORDER BY m.name, m.id) INTO _changes
    FROM saved s
    JOIN changed c USING (enrollment_id)
    JOIN public.school_enrollments e ON e.id = c.enrollment_id
    JOIN public.members m ON m.id = e.member_id;

  IF _changes IS NULL THEN
    RETURN 0;
  END IF;
  PERFORM private.audit_write('school_attendance', _class_lesson_id, 'update', clock_timestamp(), 'member', _me,
                              jsonb_build_object('class_id', _class.id, 'position', _lesson.position),
                              jsonb_build_object('set', jsonb_build_object('attendance', _changes)));
  RETURN jsonb_array_length(_changes);
END;
$$;

-- ===========================================================================
-- 6. Certificações
-- ===========================================================================
-- Concessão manual (ESC-27), inclusive a membro inativo e de escola inativa.
CREATE OR REPLACE FUNCTION public.grant_certification(
  _member_id uuid, _school_id uuid, _completed_on date, _notes text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _id uuid;
BEGIN
  IF _member_id IS NULL THEN
    PERFORM public._del_raise('member_required', 'Escolha o membro.', '{"field": "member_id"}');
  END IF;
  IF _school_id IS NULL THEN
    PERFORM public._del_raise('school_required', 'Escolha a escola.', '{"field": "school_id"}');
  END IF;
  IF _member_id = _me THEN
    PERFORM public._del_raise('own_certification', 'Você não pode conceder nem revogar a sua própria certificação.',
                              '{"field": "member_id"}');
  END IF;
  IF _completed_on IS NULL THEN
    PERFORM public._del_raise('completion_date_required', 'Informe a data de conclusão.', '{"field": "completed_on"}');
  ELSIF _completed_on > public.sp_today() THEN
    PERFORM public._del_raise('completion_date_future', 'A data de conclusão não pode ser futura.',
                              '{"field": "completed_on"}');
  ELSIF _completed_on < DATE '1900-01-01' THEN
    PERFORM public._del_raise('completion_date_invalid', 'Data de conclusão inválida.', '{"field": "completed_on"}');
  END IF;
  _notes := private.school_text(_notes);
  PERFORM private.school_assert_length(_notes, 1000, 'A observação', 'notes');

  PERFORM 1 FROM public.schools s WHERE s.id = _school_id AND s.deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('school_not_found', 'Escola não encontrada.', '{"field": "school_id"}');
  END IF;
  PERFORM private.school_lock_members(ARRAY[_member_id], _me, _school_id);
  IF NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.deleted_at IS NULL) THEN
    PERFORM public._del_raise('member_not_found', 'Membro não encontrado.', '{"field": "member_id"}');
  END IF;
  IF EXISTS (SELECT 1 FROM public.member_certifications mc
              WHERE mc.member_id = _member_id AND mc.school_id = _school_id AND mc.deleted_at IS NULL) THEN
    PERFORM public._del_raise('already_certified', 'Este membro já tem a certificação desta escola.',
                              '{"field": "school_id"}');
  END IF;
  INSERT INTO public.member_certifications (member_id, school_id, source, completed_on, notes)
  VALUES (_member_id, _school_id, 'manual', _completed_on, _notes)
  RETURNING id INTO _id;
  RETURN _id;
END;
$$;

-- Só a manual. Havendo matrícula aprovada, nasce a certificação dela (ESC-27).
CREATE OR REPLACE FUNCTION public.revoke_certification(_certification_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.school_assert_manager();
  _cert public.member_certifications;
BEGIN
  SELECT mc.* INTO _cert FROM public.member_certifications mc WHERE mc.id = _certification_id;
  IF FOUND THEN
    PERFORM private.school_lock_members(ARRAY[_cert.member_id], _me, _cert.school_id);
    SELECT mc.* INTO _cert
      FROM public.member_certifications mc
     WHERE mc.id = _certification_id AND mc.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM public.members m WHERE m.id = mc.member_id AND m.deleted_at IS NULL)
       FOR UPDATE;
  END IF;
  IF _cert.id IS NULL THEN
    PERFORM public._del_raise('certification_not_found', 'Certificação não encontrada.');
  END IF;
  IF _cert.member_id = _me THEN
    PERFORM public._del_raise('own_certification', 'Você não pode conceder nem revogar a sua própria certificação.');
  END IF;
  IF _cert.source <> 'manual' THEN
    PERFORM public._del_raise('certification_from_class',
      'Esta certificação veio de uma turma. Para retirá-la, mude a situação do aluno na turma.');
  END IF;
  UPDATE public.member_certifications mc SET deleted_at = now() WHERE mc.id = _certification_id;
  PERFORM private.school_sync_certification(_cert.member_id, _cert.school_id);
END;
$$;

-- ===========================================================================
-- 7. Seletor de pessoas (ESC-29)
-- ===========================================================================
-- Só o gestor; a igreja toda, só com id, nome e os indicadores, calculados só para a página.
--   student        membros ativos; _class_id obrigatório: os impedimentos da matrícula naquela turma.
--   teacher        membros ativos; com _class_id, quem é aluno ou já é professor dela.
--   certification  ativos e inativos, sem quem consulta (ESC-27); com _school_id, quem já tem a dela.
-- _patterns: os padrões de toSearchPatterns (LIKE sobre o nome normalizado), todos precisam casar.
CREATE OR REPLACE FUNCTION public.person_options(
  _purpose public.person_option_purpose, _patterns text[] DEFAULT '{}', _class_id uuid DEFAULT NULL,
  _school_id uuid DEFAULT NULL, _limit integer DEFAULT 21, _offset integer DEFAULT 0)
RETURNS TABLE (
  member_id uuid, name text, already_in_class boolean, teacher_of_class boolean, in_progress_class_name text,
  missing_prerequisites text[], last_failed_class_name text, already_certified boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := private.school_assert_manager();
  _search constant text[] := ARRAY(SELECT p FROM unnest(_patterns) p WHERE coalesce(p, '') <> '');
  _school uuid := CASE WHEN _purpose = 'certification' THEN _school_id END;
BEGIN
  IF _purpose IS NULL THEN
    PERFORM public._del_raise('invalid_input', 'Informe a finalidade da busca.', '{"field": "purpose"}');
  END IF;
  IF cardinality(_search) > 5 THEN
    PERFORM public._del_raise('invalid_search', 'Busca inválida.', '{"field": "patterns"}');
  END IF;
  IF _purpose = 'student' AND _class_id IS NULL THEN
    PERFORM public._del_raise('class_required', 'Escolha a turma.', '{"field": "class_id"}');
  END IF;
  IF _purpose IN ('student', 'teacher') AND _class_id IS NOT NULL THEN
    SELECT c.school_id INTO _school FROM public.school_classes c WHERE c.id = _class_id AND c.deleted_at IS NULL;
    IF NOT FOUND THEN
      PERFORM public._del_raise('class_not_found', 'Turma não encontrada.', '{"field": "class_id"}');
    END IF;
  END IF;

  RETURN QUERY
    WITH page AS MATERIALIZED (
      SELECT m.id, m.name, public.search_normalize(m.name) COLLATE "C" AS sort_name
        FROM public.members m
       WHERE m.deleted_at IS NULL
         AND CASE WHEN _purpose = 'certification' THEN m.id <> _me ELSE m.is_active IS TRUE END
         AND public.search_normalize(m.name) LIKE ALL (_search)
       ORDER BY public.search_normalize(m.name) COLLATE "C", m.id
       LIMIT least(greatest(coalesce(_limit, 21), 1), 51) OFFSET greatest(coalesce(_offset, 0), 0)
    )
    SELECT p.id,
           p.name,
           _purpose <> 'certification'
             AND EXISTS (SELECT 1 FROM public.school_enrollments e
                          WHERE e.class_id = _class_id AND e.member_id = p.id AND e.deleted_at IS NULL),
           _purpose <> 'certification'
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
           _purpose <> 'teacher'
             AND EXISTS (SELECT 1 FROM public.member_certifications mc
                          WHERE mc.member_id = p.id AND mc.school_id = _school AND mc.deleted_at IS NULL)
      FROM page p
     ORDER BY p.sort_name, p.id;
END;
$$;

-- ===========================================================================
-- 8. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.school_assert_manager(boolean)', 'private.school_text(text)',
    'private.school_assert_length(text, integer, text, text)', 'private.school_color(text, text)',
    'private.school_ids(uuid[])', 'private.school_raise_batch(text, jsonb, integer, text)',
    'private.school_lock_prerequisites()', 'private.school_lock_members(uuid[], uuid, uuid)',
    'private.school_missing_prerequisites(uuid, uuid)', 'private.school_sync_certification(uuid, uuid)',
    'private.school_lessons_json(public.event_entity, uuid)', 'private.school_lessons_diff(jsonb, jsonb)',
    'private.school_ref_items(public.event_entity, uuid[])',
    'private.school_refs_diff(public.event_entity, uuid[], uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;

  FOREACH _f IN ARRAY ARRAY[
    'public.save_school(uuid, text, text, text, text, text[], uuid[])',
    'public.set_school_active(uuid, boolean)',
    'public.delete_school(uuid)',
    'public.save_school_class(uuid, uuid, text, date, date, text, time, text, text, uuid[])',
    'public.save_class_lessons(uuid, jsonb)',
    'public.close_school_class(uuid)',
    'public.reopen_school_class(uuid)',
    'public.delete_school_class(uuid)',
    'public.enroll_members(uuid, uuid[])',
    'public.remove_enrollment(uuid)',
    'public.set_enrollment_status(uuid, uuid[], public.school_enrollment_status, text)',
    'public.save_attendance(uuid, jsonb)',
    'public.grant_certification(uuid, uuid, date, text)',
    'public.revoke_certification(uuid)',
    'public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
