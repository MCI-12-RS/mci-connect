-- CON.01 (migration 4 de 5) — Em Consolidação: escrita, lista e conclusão. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-07, GER-08, INS-21; DT-EE-11, DT-EE-12,
-- DT-EE-13).
--
-- Conteúdo:
--   1. restore_member e save_school_class com a marca (DT-EE-11).
--   2. Apoio interno: a permissão, as travas e o que impede excluir.
--   3. consolidation_list, consolidation_list_count, consolidation_person, consolidation_leader_options,
--      save_consolidation_person e delete_consolidation_person (DT-EE-12).
--   4. A conclusão (DT-EE-13), chamada pela Edge Function consolidation-conclude, nesta ordem:
--        consolidation_conclude_check  (sessão de quem chama)  confere antes de existir qualquer conta
--        conta no Auth, com o id do membro, e set_initial_password (chave secreta)
--        conclude_consolidation        (sessão de quem chama)  liga a conta e desliga a marca
--        consolidation_discard_account (chave secreta)         desfaz a conta, se a conclusão falhou
--   5. private.consolidation_problems(): precisa voltar vazia.
--
-- Tudo exige "Gerenciar Consolidação" e vale para a igreja toda. Nunca por PATCH: a política e a
-- members_view escondem quem tem a marca. Recusas de regra no formato app_error (public._del_raise).
--
-- Travas: as pessoas, por id (a da consolidação FOR UPDATE; o líder e quem grava FOR KEY SHARE), e depois
-- a trava da árvore do E2.06, pelos triggers. A exclusão e a matrícula de alunos usam a mesma ordem.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. O que muda no que já existia
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.restore_member(_member_id uuid)
RETURNS TABLE(restored_without_leader boolean, previous_leader_name text, role_reset_to_default boolean, role_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  _m public.members%ROWTYPE;
  _leader record;
  _new_leader uuid;
  _new_has_leadership boolean;
  _new_role uuid;
  _without_leader boolean := false;
  _previous_leader_name text;
  _role_reset boolean := false;
  _fields text[];
  _constraint text;
BEGIN
  IF NOT public.viewer_has('manage_roles'::public.permission_action) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  IF _member_id IS NULL THEN
    PERFORM public._del_raise('not_found', 'Este cadastro não foi encontrado.', '{"entity": "member"}'::jsonb);
  END IF;
  SELECT * INTO _m FROM public.members m WHERE m.id = _member_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._del_raise('not_found', 'Este cadastro não foi encontrado.', '{"entity": "member"}'::jsonb);
  END IF;
  IF _m.deleted_at IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.members_view v WHERE v.id = _member_id)
       OR (    _m.in_consolidation                                                              -- CON.01
           AND public.viewer_has('manage_consolidation'::public.permission_action)) THEN
      PERFORM public._del_raise('not_deleted', 'Este cadastro não está excluído.', '{"entity": "member"}'::jsonb);
    END IF;
    PERFORM public._del_raise('not_found', 'Este cadastro não foi encontrado.', '{"entity": "member"}'::jsonb);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.members_deleted_view v WHERE v.id = _member_id) THEN
    PERFORM public._del_raise('not_found', 'Este cadastro não foi encontrado.', '{"entity": "member"}'::jsonb);
  END IF;
  -- (b) Quem restaura precisa cobrir a função dele (regra da RN-03). Voltar com
  -- a função padrão (função apagada) é livre, como no cadastro (E1.03).
  IF NOT public.viewer_covers_role(_m.role_id) THEN
    PERFORM public._del_raise('restore_role_above', 'Você não tem permissão para restaurar este membro.');
  END IF;
  -- (d) Líder guardado: travado com FOR KEY SHARE. Se ele foi excluído, o
  -- cadastro volta sem líder e com "Tem Liderança?" desligado (DA-3).
  _new_leader := _m.leader_id;
  _new_has_leadership := _m.has_leadership;
  IF _m.leader_id IS NOT NULL THEN
    SELECT l.id, l.name, l.deleted_at
      INTO _leader
      FROM public.members l
     WHERE l.id = _m.leader_id
     FOR KEY SHARE;
    IF NOT FOUND OR _leader.deleted_at IS NOT NULL THEN
      _new_leader := NULL;
      _new_has_leadership := false;
      _without_leader := true;
      _previous_leader_name := _leader.name;
    END IF;
  END IF;
  -- Trava da árvore (E2.06), antes das travas por valor de (e): o trigger
  -- ac_lock_member_tree só reentra.
  IF _new_leader IS DISTINCT FROM _m.leader_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('members:leader-tree', 0));
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('members:leader-tree', 0));
  END IF;
  -- (a) Função apagada: quem tem conta e está sem função volta com a padrão (DA-2).
  _new_role := _m.role_id;
  IF _m.role_id IS NULL AND _m.auth_user_id IS NOT NULL THEN
    _new_role := public.default_role_id();
    _role_reset := _new_role IS NOT NULL;
  END IF;
  -- (e) Outro cadastro não excluído com o mesmo e-mail, celular (com a
  -- equivalência do 9º dígito) ou CPF, sob as travas por valor (DT-07). A
  -- mensagem cita o primeiro, na ordem e-mail, celular, CPF (DA-6 do E2.01).
  _fields := public._member_values_in_use(_member_id, _m.email, _m.mobile_whatsapp, _m.cpf, true);
  IF cardinality(_fields) > 0 THEN
    PERFORM public._del_raise('restore_value_in_use',
      'Não é possível restaurar: outro cadastro já usa este '
        || CASE _fields[1] WHEN 'email' THEN 'e-mail' WHEN 'mobile' THEN 'celular' ELSE 'CPF' END || '.',
      jsonb_build_object('fields', to_jsonb(_fields)));
  END IF;
  -- leader_id sempre no SET: os triggers de hierarquia (E2.06) recalculam a
  -- cadeia, o nível e os totais do restaurado.
  -- O cônjuge não volta (RN-05, RN-16 c): a exclusão já o deixou nulo.
  -- Reserva: um caminho sem as travas que grave o mesmo valor antes do commit
  -- esbarra nos índices members_{email,mobile,cpf}_key.
  BEGIN
    UPDATE public.members
       SET deleted_at = NULL,
           deleted_by = NULL,
           leader_id = _new_leader,
           has_leadership = _new_has_leadership,
           role_id = _new_role
     WHERE id = _member_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS _constraint = CONSTRAINT_NAME;
    _fields := array_remove(ARRAY[
      CASE WHEN _constraint ILIKE '%email%' THEN 'email' END,
      CASE WHEN _constraint ILIKE '%mobile%' THEN 'mobile' END,
      CASE WHEN _constraint ILIKE '%cpf%' THEN 'cpf' END
    ], NULL);
    IF cardinality(_fields) = 0 THEN
      RAISE;
    END IF;
    PERFORM public._del_raise('restore_value_in_use',
      'Não é possível restaurar: outro cadastro já usa este '
        || CASE _fields[1] WHEN 'email' THEN 'e-mail' WHEN 'mobile' THEN 'celular' ELSE 'CPF' END || '.',
      jsonb_build_object('fields', to_jsonb(_fields)));
  END;
  -- DA-7 (RN-09 c, RN-10): o restaurado precisa continuar visível. Na prática,
  -- só falha para quem não vê a igreja toda quando o líder foi excluído.
  -- CON.01: quem tem a marca fica fora de todo escopo, e volta para a lista Em Consolidação; a
  -- members_deleted_view já exigiu "Gerenciar Consolidação" acima.
  IF NOT _m.in_consolidation AND NOT public.viewer_sees_member(_member_id) THEN
    PERFORM public._del_raise('pastor_or_no_leadership_requires_church',
      'Só quem vê a igreja toda pode marcar um membro como pastor ou como sem liderança.',
      '{"field": "leader_id"}'::jsonb);
  END IF;
  -- (f) A conta volta a funcionar, com a mesma senha.
  IF _m.auth_user_id IS NOT NULL THEN
    PERFORM public._del_resume_access(_member_id);
  END IF;
  restored_without_leader := _without_leader;
  previous_leader_name := _previous_leader_name;
  role_reset_to_default := _role_reset;
  role_name := (SELECT r.name FROM public.roles r WHERE r.id = _new_role);
  RETURN NEXT;
END;
$function$;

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
             ('student_of_class', 'Este membro é aluno desta turma e não pode ser professor dela.',
              m.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.school_enrollments e
                                            WHERE e.class_id = _cid AND e.member_id = t.id AND e.deleted_at IS NULL)),
             ('person_in_consolidation', 'Esta pessoa está em consolidação e não pode ser professor(a).',   -- CON.01
              coalesce(m.in_consolidation, false))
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

-- ===========================================================================
-- 2. Apoio interno
-- ===========================================================================
-- O portão (E2.03) e a permissão. Devolve quem chama.
CREATE OR REPLACE FUNCTION private.consolidation_assert_manager()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me uuid := public.viewer_member_id();
BEGIN
  IF _me IS NULL OR NOT coalesce(public.viewer_has('manage_consolidation'::public.permission_action), false) THEN
    RAISE EXCEPTION 'Você não tem permissão para esta ação.' USING ERRCODE = '42501';
  END IF;
  RETURN _me;
END;
$$;

-- A mesma recusa para quem não existe, foi excluído ou já é membro.
CREATE OR REPLACE FUNCTION private.consolidation_raise_not_found()
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM public._del_raise('consolidation_person_not_found', 'Esta pessoa não está mais em consolidação.',
                            '{"entity": "member"}'::jsonb);
END;
$$;

-- Trava as pessoas em ordem de id e devolve a linha da pessoa, lida depois das travas.
CREATE OR REPLACE FUNCTION private.consolidation_lock(_member_id uuid, _me uuid, _leader_id uuid DEFAULT NULL)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _id uuid;
  _row public.members;
BEGIN
  FOR _id IN SELECT DISTINCT x FROM unnest(ARRAY[_member_id, _me, _leader_id]) x WHERE x IS NOT NULL ORDER BY x LOOP
    IF _id = _member_id THEN
      PERFORM 1 FROM public.members m WHERE m.id = _id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.members m WHERE m.id = _id FOR KEY SHARE;
    END IF;
  END LOOP;
  SELECT m.* INTO _row FROM public.members m WHERE m.id = _member_id;
  RETURN _row;
END;
$$;

-- GER-07: as turmas em que a pessoa tem matrícula em andamento. A inscrição ativa em turma aberta ou em
-- evento que não terminou entra aqui com a tabela de inscrições.
CREATE OR REPLACE FUNCTION private.consolidation_active_enrollments(_member_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ARRAY(SELECT s.name || ' · ' || c.name
                 FROM public.school_enrollments e
                 JOIN public.school_classes c ON c.id = e.class_id AND c.deleted_at IS NULL
                 JOIN public.schools s ON s.id = c.school_id
                WHERE e.member_id = _member_id AND e.status = 'in_progress' AND e.deleted_at IS NULL
                ORDER BY 1)
$$;

-- ===========================================================================
-- 3. Lista, edição e exclusão (GER-07; DT-EE-12)
-- ===========================================================================
-- Os padrões de toSearchPatterns (LIKE sobre o nome normalizado), como na person_options.
CREATE OR REPLACE FUNCTION private.consolidation_patterns(_search text[])
RETURNS text[]
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _patterns constant text[] := ARRAY(SELECT p FROM unnest(_search) p WHERE coalesce(p, '') <> '');
BEGIN
  IF cardinality(_patterns) > 5 THEN
    PERFORM public._del_raise('invalid_search', 'Busca inválida.', '{"field": "search"}'::jsonb);
  END IF;
  RETURN _patterns;
END;
$$;

-- Nome, contato, origem e data. Os mais recentes primeiro; o front não chama .order().
-- O contato faz parte da permissão (GER-07); os outros dados sensíveis seguem a máscara, em
-- consolidation_person.
CREATE OR REPLACE FUNCTION public.consolidation_list(
  _search text[] DEFAULT NULL, _registration_sources public.member_registration_source[] DEFAULT NULL,
  _limit integer DEFAULT 25, _offset integer DEFAULT 0)
RETURNS TABLE (
  member_id uuid, name text, mobile_whatsapp text, email text,
  registration_source public.member_registration_source, registration_source_id uuid,
  registration_source_name text, created_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _patterns constant text[] := private.consolidation_patterns(_search);
  _sources constant public.member_registration_source[] := nullif(array_remove(_registration_sources, NULL), '{}');
BEGIN
  RETURN QUERY
    SELECT p.id, p.name, p.mobile_whatsapp, p.email, p.registration_source, p.registration_source_id,
           private.registration_source_label(p.registration_source, p.registration_source_id), p.created_at
      FROM (SELECT m.id, m.name, m.mobile_whatsapp, m.email, m.registration_source, m.registration_source_id,
                   m.created_at
              FROM public.members m
             WHERE m.in_consolidation AND m.deleted_at IS NULL
               AND public.search_normalize(m.name) LIKE ALL (_patterns)
               AND (_sources IS NULL OR m.registration_source = ANY (_sources))
             ORDER BY m.created_at DESC NULLS LAST, m.id
             LIMIT least(greatest(coalesce(_limit, 25), 1), 100) OFFSET greatest(coalesce(_offset, 0), 0)) p
     ORDER BY p.created_at DESC NULLS LAST, p.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.consolidation_list_count(
  _search text[] DEFAULT NULL, _registration_sources public.member_registration_source[] DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _patterns constant text[] := private.consolidation_patterns(_search);
  _sources constant public.member_registration_source[] := nullif(array_remove(_registration_sources, NULL), '{}');
BEGIN
  RETURN (SELECT count(*)
            FROM public.members m
           WHERE m.in_consolidation AND m.deleted_at IS NULL
             AND public.search_normalize(m.name) LIKE ALL (_patterns)
             AND (_sources IS NULL OR m.registration_source = ANY (_sources)));
END;
$$;

-- Os dados do formulário "Editar dados". Sem "Ver Dados Sensíveis", CPF, telefone e endereço vêm nulos, e
-- sensitive_visible diz isso à tela.
CREATE OR REPLACE FUNCTION public.consolidation_person(_member_id uuid)
RETURNS TABLE (
  member_id uuid, name text, gender text, birth_date date, mobile_whatsapp text, email text,
  sensitive_visible boolean, cpf text, phone text, street text, number text, complement text, zip_code text,
  neighborhood text, city text, state text, instagram text, notes text,
  registration_source public.member_registration_source, registration_source_id uuid,
  registration_source_name text, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _sensitive constant boolean := coalesce(public.viewer_has('view_sensitive_data'::public.permission_action), false);
BEGIN
  RETURN QUERY
    SELECT m.id, m.name, m.gender, m.birth_date, m.mobile_whatsapp, m.email, _sensitive,
           CASE WHEN _sensitive THEN m.cpf END, CASE WHEN _sensitive THEN m.phone END,
           CASE WHEN _sensitive THEN m.street END, CASE WHEN _sensitive THEN m.number END,
           CASE WHEN _sensitive THEN m.complement END, CASE WHEN _sensitive THEN m.zip_code END,
           m.neighborhood, m.city, m.state, m.instagram, m.notes, m.registration_source, m.registration_source_id,
           private.registration_source_label(m.registration_source, m.registration_source_id),
           m.created_at, m.updated_at
      FROM public.members m
     WHERE m.id = _member_id AND m.in_consolidation AND m.deleted_at IS NULL;
  IF NOT FOUND THEN
    PERFORM private.consolidation_raise_not_found();
  END IF;
END;
$$;

-- "Líder*" ao concluir: os membros ativos da igreja toda, só com o nome (GER-07).
CREATE OR REPLACE FUNCTION public.consolidation_leader_options(
  _search text[] DEFAULT NULL, _limit integer DEFAULT 21, _offset integer DEFAULT 0)
RETURNS TABLE (member_id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _patterns constant text[] := private.consolidation_patterns(_search);
BEGIN
  RETURN QUERY
    SELECT m.id, m.name
      FROM public.members m
     WHERE m.deleted_at IS NULL AND m.is_active IS TRUE AND NOT m.in_consolidation
       AND public.search_normalize(m.name) LIKE ALL (_patterns)
     ORDER BY public.search_normalize(m.name) COLLATE "C", m.id
     LIMIT least(greatest(coalesce(_limit, 21), 1), 51) OFFSET greatest(coalesce(_offset, 0), 0);
END;
$$;

-- Corrige os dados: _person traz só o que mudou. Valem as regras do E2.04 (os triggers de members). O dado
-- que quem chama não vê é ignorado, como na edição de um membro. Devolve se algo mudou.
CREATE OR REPLACE FUNCTION public.save_consolidation_person(_member_id uuid, _person jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _old public.members;
  _new public.members;
  _stamp timestamptz;
  _unknown text;
BEGIN
  IF jsonb_typeof(_person) IS DISTINCT FROM 'object' THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados enviados.');
  END IF;
  SELECT k INTO _unknown
    FROM jsonb_object_keys(_person) k
   WHERE k <> ALL (ARRAY['name', 'gender', 'birth_date', 'mobile_whatsapp', 'email', 'cpf', 'phone', 'street',
                         'number', 'complement', 'zip_code', 'neighborhood', 'city', 'state', 'instagram', 'notes'])
   ORDER BY k LIMIT 1;
  IF FOUND THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados enviados.',
                              jsonb_build_object('field', _unknown));
  END IF;
  IF NOT coalesce(public.viewer_has('view_sensitive_data'::public.permission_action), false) THEN
    _person := _person - ARRAY['cpf', 'phone', 'street', 'number', 'complement', 'zip_code'];
  END IF;

  _old := private.consolidation_lock(_member_id, _me);
  IF _old.id IS NULL OR _old.deleted_at IS NOT NULL OR NOT _old.in_consolidation THEN
    PERFORM private.consolidation_raise_not_found();
  END IF;
  _new := jsonb_populate_record(_old, _person);

  UPDATE public.members m
     SET name = _new.name, gender = _new.gender, birth_date = _new.birth_date,
         mobile_whatsapp = _new.mobile_whatsapp, email = _new.email, cpf = _new.cpf, phone = _new.phone,
         street = _new.street, number = _new.number, complement = _new.complement, zip_code = _new.zip_code,
         neighborhood = _new.neighborhood, city = _new.city, state = _new.state,
         instagram = _new.instagram, notes = _new.notes
   WHERE m.id = _member_id
  RETURNING m.updated_at INTO _stamp;
  RETURN _stamp IS DISTINCT FROM _old.updated_at;            -- o carimbo do E2.05 só muda se um dado mudou
END;
$$;

-- Exclusão lógica, como a de um membro: a pessoa não tem conta, discípulos nem células.
CREATE OR REPLACE FUNCTION public.delete_consolidation_person(_member_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _row public.members := private.consolidation_lock(_member_id, _me);
  _classes text[];
BEGIN
  -- Quem exclui pode ter sido excluído durante a espera (E2.01).
  PERFORM private.consolidation_assert_manager();
  IF _row.id IS NULL OR _row.deleted_at IS NOT NULL OR NOT _row.in_consolidation THEN
    PERFORM private.consolidation_raise_not_found();
  END IF;
  _classes := private.consolidation_active_enrollments(_member_id);      -- a matrícula trava o aluno antes
  IF cardinality(_classes) > 0 THEN
    PERFORM public._del_raise('person_has_active_enrollment',
      format('Não é possível excluir %s: há matrícula em andamento em %s. Defina a situação ou remova da turma antes.',
             _row.name, array_to_string(_classes, ', ')),
      jsonb_build_object('classes', to_jsonb(_classes)));
  END IF;
  UPDATE public.members m SET deleted_at = now(), deleted_by = _me WHERE m.id = _member_id;
END;
$$;

-- ===========================================================================
-- 4. Conclusão (GER-07; DT-EE-13)
-- ===========================================================================
-- As regras, num lugar só: a conferência e a gravação chamam esta função. Devolve true se a pessoa já foi
-- concluída com o mesmo líder (repetição); senão, recusa ou devolve false (pode concluir).
CREATE OR REPLACE FUNCTION private.consolidation_assert_can_conclude(_row public.members, _leader_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _leader_id IS NULL THEN
    PERFORM public._del_raise('leader_required', 'Escolha o líder para concluir a consolidação.',
                              '{"field": "leader_id"}'::jsonb);
  END IF;
  IF _row.id IS NULL OR _row.deleted_at IS NOT NULL THEN
    PERFORM private.consolidation_raise_not_found();
  END IF;
  IF NOT _row.in_consolidation THEN
    -- Só quem nasceu de uma inscrição passou pela consolidação; dos outros membros, nada é dito.
    IF _row.registration_source_id IS NULL OR _row.auth_user_id IS DISTINCT FROM _row.id THEN
      PERFORM private.consolidation_raise_not_found();
    END IF;
    IF _row.leader_id IS DISTINCT FROM _leader_id THEN
      PERFORM public._del_raise('consolidation_already_concluded', 'Esta consolidação já foi concluída.');
    END IF;
    RETURN true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.members l
                  WHERE l.id = _leader_id AND l.deleted_at IS NULL AND l.is_active IS TRUE AND NOT l.in_consolidation) THEN
    PERFORM public._del_raise('leader_not_available', 'Este líder não está mais disponível. Escolha outro.',
                              '{"field": "leader_id"}'::jsonb);
  END IF;
  IF NOT public.viewer_covers_role(public.default_role_id()) THEN                          -- RN-19 do E2.02
    PERFORM public._del_raise('default_role_not_covered',
      'A função padrão tem permissões que você não tem. Peça a um administrador para concluir a consolidação.');
  END IF;
  RETURN false;
END;
$$;

-- Passo 1: confere tudo antes de existir qualquer conta. { "status": "ready" | "concluded", "name" }.
CREATE OR REPLACE FUNCTION public.consolidation_conclude_check(_member_id uuid, _leader_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _row public.members;
BEGIN
  SELECT m.* INTO _row FROM public.members m WHERE m.id = _member_id;
  RETURN jsonb_build_object(
    'status', CASE WHEN private.consolidation_assert_can_conclude(_row, _leader_id) THEN 'concluded' ELSE 'ready' END,
    'name', _row.name);
END;
$$;

-- Passo 4: numa transação, liga a conta, a função padrão e o líder e desliga a marca. É o mesmo cadastro:
-- matrículas, certificações e origem não mudam. Os triggers recalculam a hierarquia e gravam a Auditoria.
-- Devolve true se a pessoa já estava concluída com o mesmo líder.
CREATE OR REPLACE FUNCTION public.conclude_consolidation(_member_id uuid, _leader_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me constant uuid := private.consolidation_assert_manager();
  _row public.members := private.consolidation_lock(_member_id, _me, _leader_id);
BEGIN
  PERFORM private.consolidation_assert_manager();            -- pode ter mudado durante a espera
  IF private.consolidation_assert_can_conclude(_row, _leader_id) THEN
    RETURN true;
  END IF;
  -- A conta é a da pessoa (o id e o e-mail técnico) e já tem a senha inicial: sem isso, o membro ficaria
  -- sem como entrar.
  IF NOT EXISTS (SELECT 1 FROM auth.users u
                   JOIN private.account_passwords p ON p.auth_user_id = u.id AND p.password_hash IS NOT NULL
                  WHERE u.id = _member_id AND lower(u.email) = lower(public.member_account_email(_member_id))) THEN
    PERFORM public._del_raise('account_not_ready', 'Não foi possível concluir a consolidação. Tente de novo.');
  END IF;

  UPDATE public.members m
     SET in_consolidation = false,
         auth_user_id = _member_id,
         role_id = public.default_role_id(),
         leader_id = _leader_id,
         has_leadership = true
   WHERE m.id = _member_id;
  RETURN false;
END;
$$;

-- Desfaz a conta criada por uma conclusão que falhou. Com a linha da pessoa travada: espera a conclusão em
-- curso e só apaga se a marca continua. Apagar a conta leva junto a senha no cofre (ON DELETE CASCADE).
CREATE OR REPLACE FUNCTION public.consolidation_discard_account(_member_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.members m WHERE m.id = _member_id AND m.in_consolidation FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM auth.users u
   WHERE u.id = _member_id AND lower(u.email) = lower(public.member_account_email(_member_id));
  RETURN FOUND;
END;
$$;

-- ===========================================================================
-- 5. Conferência (DT-EE-11)
-- ===========================================================================
-- Vazia = coerente. Os CHECKs já garantem a própria linha de quem tem a marca; aqui, o que aponta para ela e
-- a origem de todos.
CREATE OR REPLACE FUNCTION private.consolidation_problems()
RETURNS TABLE (problem text, member_id uuid, record_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH marked AS (SELECT m.id FROM public.members m WHERE m.in_consolidation)
  SELECT 'leader', k.id, m.id FROM marked k JOIN public.members m ON m.leader_id = k.id
  UNION ALL
  SELECT 'spouse', k.id, m.id FROM marked k JOIN public.members m ON m.spouse_id = k.id
  UNION ALL
  SELECT 'cell_person', k.id, c.id FROM marked k JOIN public.cells c ON k.id IN (c.leader_id, c.timothy_id, c.host_id)
  UNION ALL
  SELECT 'report_person', k.id, r.id FROM marked k
    JOIN public.cell_reports r ON k.id IN (r.snapshot_leader_id, r.snapshot_timothy_id, r.snapshot_host_id)
  UNION ALL
  SELECT 'report_participant', k.id, p.report_id FROM marked k JOIN public.cell_report_participants p ON p.member_id = k.id
  UNION ALL
  SELECT 'class_teacher', k.id, t.class_id FROM marked k JOIN public.school_class_teachers t ON t.member_id = k.id
  UNION ALL
  SELECT 'source_mismatch', m.id, m.registration_source_id FROM public.members m
   WHERE (m.legacy_id IS NOT NULL) <> (m.registration_source = 'legacy_import')
      OR (m.in_consolidation AND m.registration_source NOT IN ('class_registration', 'event_registration'))
$$;

-- ===========================================================================
-- 6. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.consolidation_assert_manager()', 'private.consolidation_raise_not_found()',
    'private.consolidation_lock(uuid, uuid, uuid)', 'private.consolidation_active_enrollments(uuid)',
    'private.consolidation_patterns(text[])', 'private.consolidation_assert_can_conclude(public.members, uuid)',
    'private.consolidation_problems()', 'public.consolidation_discard_account(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  GRANT EXECUTE ON FUNCTION public.consolidation_discard_account(uuid) TO service_role;

  FOREACH _f IN ARRAY ARRAY[
    'public.consolidation_list(text[], public.member_registration_source[], integer, integer)',
    'public.consolidation_list_count(text[], public.member_registration_source[])',
    'public.consolidation_person(uuid)',
    'public.consolidation_leader_options(text[], integer, integer)',
    'public.save_consolidation_person(uuid, jsonb)',
    'public.delete_consolidation_person(uuid)',
    'public.consolidation_conclude_check(uuid, uuid)',
    'public.conclude_consolidation(uuid, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
