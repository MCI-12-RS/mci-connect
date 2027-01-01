-- INS.01 (migration 6 de 10) — O que já existia e passa a considerar as inscrições. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (ESC-08 a ESC-13, ESC-31, ESC-32, ESC-38, ESC-40,
-- GER-07, GER-08, INS-19; DT-EE-02, DT-EE-11, DT-EE-17).
--
-- Cada função parte da última definição dela (ESC.01, CON.01 e E1.04), só com o que está dito aqui:
--   1. Conferências comuns: prefixo do comprovante, imagem, inscrição ativa na turma e devolução pendente.
--   2. save_school (prefixo e imagem) e save_school_class (a configuração da inscrição; o inscrito não é
--      professor; a escola não troca com inscrição ativa). Os parâmetros novos vêm no fim, com DEFAULT. Em
--      save_school, prefixo e imagem nulos ficam vazios: a tela sempre envia os dois. Em save_school_class,
--      configuração nula não a muda.
--   3. Encerrar, excluir, matricular, remover e definir situação.
--   4. Consolidação: consolidation_active_enrollments com as inscrições, registration_source_label com o nome
--      do evento e consolidation_problems com orphan_account (a marca com conta de acesso já criada).
--   5. Login: a pessoa em consolidação não tem conta e não participa da busca, para um número informado na
--      inscrição não deixar ambígua a busca de um membro.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Conferências comuns
-- ===========================================================================
-- INS-19: 2 a 5 letras ou números; vazio = INS.
CREATE OR REPLACE FUNCTION private.receipt_prefix_input(_value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  _value := upper(private.school_text(_value));
  IF _value !~ '^[A-Z0-9]{2,5}$' THEN
    PERFORM public._del_raise('receipt_prefix_invalid', 'Use de 2 a 5 letras sem acento ou números.',
                              '{"field": "receipt_prefix"}');
  END IF;
  RETURN _value;
END;
$$;

-- ESC-40, EVT-04: o envio de imagens (com a conferência de quem enviou, do tipo e do tamanho) chega com o
-- bucket, no PR seguinte, que troca só esta função. Até lá, só se aceita vazio ou a imagem que já estava.
CREATE OR REPLACE FUNCTION private.image_path_assert(_value text, _current text)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _value IS NOT NULL AND _value IS DISTINCT FROM _current THEN
    PERFORM public._del_raise('image_not_found', 'Não foi possível usar esta imagem. Envie a imagem de novo.',
                              '{"field": "image_path"}');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.class_has_active_registration(_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.registrations r
                  WHERE r.class_id = _class_id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at))
$$;

-- INS-15: a paga só é cancelada depois de devolvida.
CREATE OR REPLACE FUNCTION private.registration_assert_refunded(_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.registration_refund_due(_id) THEN
    PERFORM public._del_raise('refund_required',
      'Esta inscrição foi paga. Devolva o valor no Mercado Pago e marque a devolução antes de cancelar.');
  END IF;
END;
$$;

-- ===========================================================================
-- 2. Salvar escola e turma
-- ===========================================================================
-- Os parâmetros novos mudam a assinatura: sai a anterior. Na edição da escola, prefixo e imagem nulos ficam como
-- estão, e '' os apaga: uma tela que não os conhece não os perde.
DROP FUNCTION IF EXISTS public.save_school(uuid, text, text, text, text, text[], uuid[]);
DROP FUNCTION IF EXISTS public.save_school_class(uuid, uuid, text, date, date, text, time, text, text, uuid[]);

CREATE OR REPLACE FUNCTION public.save_school(
  _id uuid, _name text, _description text, _primary_color text, _secondary_color text,
  _lesson_titles text[], _prerequisite_ids uuid[], _receipt_prefix text DEFAULT NULL, _image_path text DEFAULT NULL)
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
  _keep_prefix constant boolean := _receipt_prefix IS NULL AND _id IS NOT NULL;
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
  _receipt_prefix := private.receipt_prefix_input(_receipt_prefix);                                       -- INS.01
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

  -- INS.01
  SELECT CASE WHEN _keep_prefix THEN s.receipt_prefix ELSE _receipt_prefix END, coalesce(_image_path, s.image_path)
    INTO _receipt_prefix, _image_path
    FROM (SELECT 1) one LEFT JOIN public.schools s ON s.id = _sid;
  _image_path := nullif(_image_path, '');
  PERFORM private.image_path_assert(_image_path, (SELECT s.image_path FROM public.schools s WHERE s.id = _sid));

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
      INSERT INTO public.schools (name, description, primary_color, secondary_color, receipt_prefix, image_path)
      VALUES (_name, _description, _primary_color, _secondary_color, _receipt_prefix, _image_path)
      RETURNING id INTO _sid;
    ELSE
      UPDATE public.schools s
         SET name = _name, description = _description, primary_color = _primary_color, secondary_color = _secondary_color,
             receipt_prefix = _receipt_prefix, image_path = _image_path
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

CREATE OR REPLACE FUNCTION public.save_school_class(
  _id uuid, _school_id uuid, _name text, _start_date date, _end_date date, _meeting_day text,
  _meeting_time time, _location text, _materials text, _teacher_ids uuid[],
  _registration jsonb DEFAULT NULL)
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
  _settings_set jsonb;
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
    IF NOT _creating AND (EXISTS (SELECT 1 FROM public.school_enrollments e WHERE e.class_id = _cid)       -- o removido conta
                          OR private.class_has_active_registration(_cid)) THEN                             -- ESC-08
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
             ('registered_in_class', 'Esta pessoa está inscrita nesta turma e não pode ser professor(a) dela.',   -- INS.01
              m.id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.school_enrollments e
                               WHERE e.class_id = _cid AND e.member_id = t.id AND e.deleted_at IS NULL)
              AND EXISTS (SELECT 1 FROM public.registrations r
                           WHERE r.class_id = _cid AND r.member_id = t.id
                             AND private.registration_is_active(r.status, r.expires_at, r.deleted_at))),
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

  -- A configuração da inscrição (ESC-38, INS-01), com as datas já gravadas
  _settings_set := private.registration_settings_save('class', _cid, _registration, _start_date, _end_date);
  IF _settings_set IS NOT NULL THEN
    _set := _set || jsonb_build_object('registration', _settings_set);
  END IF;
  PERFORM private.school_audit_children('school_class', _cid, _set);
  RETURN _cid;
END;
$$;

-- ===========================================================================
-- 3. Encerrar, excluir, matricular, remover e definir situação
-- ===========================================================================
-- ESC-10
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
  PERFORM private.registration_expire_target('class', _class_id);                                         -- INS.01
  IF EXISTS (SELECT 1 FROM public.registrations r
              WHERE r.class_id = _class_id AND r.deleted_at IS NULL
                AND (r.status = 'pending_payment' OR r.enrollment_step IN ('awaiting_approval', 'pending'))) THEN
    PERFORM public._del_raise('registrations_pending', 'Resolva as inscrições pendentes antes de encerrar a turma.');
  END IF;
  UPDATE public.school_classes c SET closed_at = now(), closed_by = _me WHERE c.id = _class_id;
END;
$$;

-- ESC-32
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
  PERFORM private.registration_expire_target('class', _class_id);                                         -- ESC-32
  IF private.class_has_active_registration(_class_id) THEN
    PERFORM public._del_raise('class_has_registrations', 'Cancele as inscrições antes de excluir.');
  END IF;

  UPDATE public.school_classes c SET deleted_at = now() WHERE c.id = _class_id;
  UPDATE public.school_enrollments e SET deleted_at = now() WHERE e.class_id = _class_id AND e.deleted_at IS NULL;
  FOREACH _id IN ARRAY _member_ids LOOP
    PERFORM private.school_sync_certification(_id, _class.school_id);
  END LOOP;
END;
$$;

-- ESC-11: os impedimentos ficam em private.school_enrollment_problems, a mesma regra da matrícula por inscrição.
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
  _seats integer;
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
    FROM (SELECT x.member_id AS id, x.name, x.n, x.code, x.message
            FROM private.school_enrollment_problems(_class, _ids, true) x) p;
  IF _items IS NOT NULL THEN
    PERFORM private.school_raise_batch('member_ids', _items, cardinality(_ids), 'Nenhum membro foi matriculado.');
  END IF;

  -- As vagas valem também aqui (ESC-11), com a trava da turma
  SELECT s.capacity - private.registration_occupied('class', _class_id) INTO _seats
    FROM public.registration_settings s WHERE s.class_id = _class_id;
  IF _seats <= 0 THEN
    PERFORM public._del_raise('sold_out', 'Vagas esgotadas.', '{"field": "member_ids", "seats_left": 0}');
  ELSIF _seats < cardinality(_ids) THEN
    PERFORM public._del_raise('not_enough_seats',
      format(CASE WHEN _seats = 1 THEN 'Só há %s vaga nesta turma.' ELSE 'Só há %s vagas nesta turma.' END, _seats),
      jsonb_build_object('field', 'member_ids', 'seats_left', _seats));
  END IF;

  INSERT INTO public.school_enrollments (class_id, school_id, member_id)
  SELECT _class_id, _class.school_id, t.id FROM unnest(_ids) t (id) ORDER BY t.id;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

-- ESC-31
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
  _registration uuid;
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
  -- Veio de inscrição: ela é cancelada junto (ESC-31), e a paga, só depois da devolução (INS-15)
  SELECT r.id INTO _registration FROM public.registrations r
   WHERE r.enrollment_id = _enrollment_id AND r.status = 'confirmed' AND r.deleted_at IS NULL FOR UPDATE;
  IF FOUND THEN
    PERFORM private.registration_assert_refunded(_registration);
    PERFORM private.registration_cancel_row(_registration, _me, NULL, true);
  END IF;
  UPDATE public.school_enrollments e SET deleted_at = now() WHERE e.id = _enrollment_id;
END;
$$;

-- ESC-13, ESC-20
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
              s.elsewhere IS NOT NULL),
             (4, 'registered_elsewhere', 'Esta pessoa já está cursando esta escola ou inscrita em outra turma dela.',  -- INS.01
              _status = 'in_progress' AND e.status <> 'in_progress' AND s.elsewhere IS NULL
              AND private.school_registered_elsewhere(e.member_id, _class.school_id, _class_id))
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
-- 4. Consolidação
-- ===========================================================================
-- GER-07: as turmas em andamento e as inscrições ativas em turma aberta ou em evento que não terminou.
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
               UNION
               SELECT s.name || ' · ' || c.name                                                          -- INS.01
                 FROM public.registrations r
                 JOIN public.school_classes c ON c.id = r.class_id AND c.deleted_at IS NULL AND c.closed_at IS NULL
                 JOIN public.schools s ON s.id = c.school_id
                WHERE r.member_id = _member_id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)
               UNION
               SELECT v.title
                 FROM public.registrations r
                 JOIN public.church_events v ON v.id = r.event_id AND v.deleted_at IS NULL
                                            AND private.church_event_ended_at(v.starts_at, v.ends_at) > now()
                WHERE r.member_id = _member_id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)
                ORDER BY 1)
$$;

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
  SELECT 'orphan_account', k.id, k.id FROM marked k JOIN auth.users u ON u.id = k.id                     -- INS.01
  UNION ALL
  SELECT 'source_mismatch', m.id, m.registration_source_id FROM public.members m
   WHERE (m.legacy_id IS NOT NULL) <> (m.registration_source = 'legacy_import')
      OR (m.in_consolidation AND m.registration_source NOT IN ('class_registration', 'event_registration'))
$$;

-- GER-08
CREATE OR REPLACE FUNCTION private.registration_source_label(
  _source public.member_registration_source, _source_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN _source = 'class_registration' THEN
           (SELECT s.name || ' · ' || c.name
              FROM public.school_classes c
              JOIN public.schools s ON s.id = c.school_id
             WHERE c.id = _source_id AND c.deleted_at IS NULL)
              WHEN _source = 'event_registration' THEN                                                    -- INS.01
           (SELECT e.title FROM public.church_events e WHERE e.id = _source_id AND e.deleted_at IS NULL)
         END
$$;

-- ===========================================================================
-- 5. Login (E1.04, DT-09)
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.sign_in_lookup(
  _format     text,
  _email      text,
  _cpf        text,
  _mobile     text,
  _mobile_key text,
  OUT outcome         text,
  OUT member_id       uuid,
  OUT member_name     text,
  OUT identifier_type text
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  _deleted   boolean;
  _by_email  uuid[];
  _by_cpf    uuid[];
  _by_mobile uuid[];
  _all       uuid[];
BEGIN
  IF _format IS NULL OR _format NOT IN ('email', 'cpf', 'mobile', 'cpf_or_mobile') THEN
    RAISE EXCEPTION 'sign_in_lookup: formato inesperado.' USING ERRCODE = '22023';
  END IF;

  FOREACH _deleted IN ARRAY ARRAY[false, true] LOOP
    _by_email  := '{}';
    _by_cpf    := '{}';
    _by_mobile := '{}';

    IF _format = 'email' AND _email IS NOT NULL AND NOT public.is_placeholder_email(_email) THEN
      SELECT coalesce(array_agg(m.id), '{}') INTO _by_email
        FROM public.members m
       WHERE public.normalize_email(m.email) = _email
         AND (m.deleted_at IS NOT NULL) = _deleted AND (_deleted OR NOT m.in_consolidation);
    END IF;

    IF _format IN ('cpf', 'cpf_or_mobile') AND _cpf IS NOT NULL THEN
      SELECT coalesce(array_agg(m.id), '{}') INTO _by_cpf
        FROM public.members m
       WHERE public.normalize_digits(m.cpf) = _cpf
         AND (m.deleted_at IS NOT NULL) = _deleted AND (_deleted OR NOT m.in_consolidation);
    END IF;

    IF _format IN ('mobile', 'cpf_or_mobile') AND _mobile_key IS NOT NULL THEN
      SELECT coalesce(array_agg(m.id), '{}') INTO _by_mobile
        FROM public.members m
       WHERE public.mobile_match_key(m.mobile_whatsapp) = _mobile_key
         AND public.normalize_mobile(m.mobile_whatsapp) = _mobile
         AND (m.deleted_at IS NOT NULL) = _deleted AND (_deleted OR NOT m.in_consolidation);
      IF cardinality(_by_mobile) = 0 THEN        -- RN-03 e: só sem nenhum exato
        SELECT coalesce(array_agg(m.id), '{}') INTO _by_mobile
          FROM public.members m
         WHERE public.mobile_match_key(m.mobile_whatsapp) = _mobile_key
           AND (m.deleted_at IS NOT NULL) = _deleted AND (_deleted OR NOT m.in_consolidation);
      END IF;
    END IF;

    SELECT coalesce(array_agg(DISTINCT x), '{}') INTO _all
      FROM unnest(_by_email || _by_cpf || _by_mobile) AS x;

    EXIT WHEN cardinality(_all) > 0;
  END LOOP;

  identifier_type := CASE
    WHEN _format <> 'cpf_or_mobile' THEN _format
    WHEN cardinality(_by_cpf) > 0 AND cardinality(_by_mobile) = 0 THEN 'cpf'
    WHEN cardinality(_by_mobile) > 0 AND cardinality(_by_cpf) = 0 THEN 'mobile'
    ELSE 'cpf_or_mobile'
  END;

  IF cardinality(_all) = 0 THEN
    outcome := 'not_found';
  ELSIF NOT _deleted THEN
    IF cardinality(_all) = 1 THEN
      outcome   := 'found';
      member_id := _all[1];
    ELSE
      outcome := 'ambiguous';
    END IF;
  ELSE
    outcome := 'member_deleted';
    IF cardinality(_all) = 1 THEN
      member_id := _all[1];
    END IF;
  END IF;

  IF member_id IS NOT NULL THEN
    SELECT m.name INTO member_name FROM public.members m WHERE m.id = member_id;
  END IF;
END;
$$;

-- ===========================================================================
-- 6. Privilégios
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.receipt_prefix_input(text)', 'private.image_path_assert(text, text)',
    'private.class_has_active_registration(uuid)', 'private.registration_assert_refunded(uuid)',
    'private.consolidation_active_enrollments(uuid)', 'private.consolidation_problems()',
    'private.sign_in_lookup(text, text, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  FOREACH _f IN ARRAY ARRAY[
    'public.save_school(uuid, text, text, text, text, text[], uuid[], text, text)',
    'public.save_school_class(uuid, uuid, text, date, date, text, time, text, text, uuid[], jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
