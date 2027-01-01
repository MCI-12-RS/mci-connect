-- ESC.02 (migration 1) — Escolas: a chamada confere o que a tela mostrava. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (ESC-14, ESC-15; DT-EE-02).
--
-- Recria public.save_attendance (definição anterior: 20270101100400_esc01_05_write). Só acrescenta:
--   - cada item aceita "expected": { "status": "present" | "absent" | "makeup" | null, "justification": texto | null },
--     a presença que a tela mostrava; status nulo = não lançada. Fora do formato: invalid_input (entries);
--   - sob a trava da aula, se o gravado não é o esperado nem o desejado, a chamada inteira é recusada:
--     22023, app_error, code "attendance_changed", field "entries" e items [{ id (matrícula), name, code,
--     message }], em ordem de nome. É a última conferência: as outras recusas vêm antes;
--   - item sem "expected" grava como antes.
-- Assinatura, retorno, travas, Auditoria e privilégios não mudam.
--
-- Pode rodar de novo sem erro.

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
  _stale jsonb;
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
                    OR coalesce(jsonb_typeof(x.item -> 'justification'), 'null') NOT IN ('string', 'null')
                    OR (x.item ? 'expected' AND (
                          jsonb_typeof(x.item -> 'expected') <> 'object'
                          OR NOT (x.item -> 'expected') ? 'status'
                          OR coalesce(x.item -> 'expected' ->> 'status', 'present') NOT IN ('present', 'absent', 'makeup')
                          OR coalesce(jsonb_typeof(x.item -> 'expected' -> 'justification'), 'null') NOT IN ('string', 'null')))) THEN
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

  -- O que a tela mostrava ainda vale? Já sob a trava da aula: ninguém grava entre esta leitura e a escrita.
  -- O que já está como se pede não é recusado.
  SELECT jsonb_agg(jsonb_build_object('id', n.enrollment_id, 'name', m.name, 'code', 'attendance_changed',
                                      'message', 'A presença mudou depois que você abriu a chamada.')
                   ORDER BY m.name, m.id) INTO _stale
    FROM (SELECT (x.item ->> 'enrollment_id')::uuid AS enrollment_id,
                 (x.item ->> 'status')::public.school_attendance_status AS status,
                 CASE WHEN x.item ->> 'status' = 'absent' THEN private.school_text(x.item ->> 'justification') END AS justification,
                 (x.item -> 'expected' ->> 'status')::public.school_attendance_status AS expected_status,
                 CASE WHEN x.item -> 'expected' ->> 'status' = 'absent'
                      THEN private.school_text(x.item -> 'expected' ->> 'justification') END AS expected_justification
            FROM jsonb_array_elements(_entries) x (item)
           WHERE x.item ? 'expected') n
    JOIN public.school_enrollments e ON e.id = n.enrollment_id
    JOIN public.members m ON m.id = e.member_id
    LEFT JOIN public.school_attendance a ON a.enrollment_id = n.enrollment_id AND a.class_lesson_id = _class_lesson_id
   WHERE (a.status, a.justification) IS DISTINCT FROM (n.expected_status, n.expected_justification)
     AND (a.status, a.justification) IS DISTINCT FROM (n.status, n.justification);
  IF _stale IS NOT NULL THEN
    PERFORM public._del_raise('attendance_changed',
                              'A presença de alguns alunos mudou depois que você abriu a chamada. Nada foi salvo. Confira e salve de novo.',
                              jsonb_build_object('field', 'entries', 'items', _stale));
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

REVOKE ALL ON FUNCTION public.save_attendance(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_attendance(uuid, jsonb) TO authenticated;
