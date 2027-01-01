-- ESC.01 (migration 4 de 6) — Escolas: leitura. Ver docs/specs/escolas-e-eventos.md no repositório
-- apps-mci (ESC-25, ESC-29, ESC-30, ESC-33; DT-EE-01, DT-EE-02, DT-EE-08, DT-EE-32).
--
-- Conteúdo:
--   1. public.viewer_taught_class_ids(): as turmas de que quem consulta é professor.
--   2. As seis views (security definer com security_barrier, só SELECT para authenticated):
--      schools_view, school_classes_view, school_class_lessons_view, school_enrollments_view,
--      school_attendance_view e member_certifications_view. As tabelas não têm política: o WHERE de
--      cada view é a regra de visibilidade, e o que a pessoa não pode ver vem nulo.
--   3. public.my_access() com teaches_class (DT-EE-08). O RETURNS TABLE muda: DROP, CREATE e GRANTs.
--
-- "Equipe" é quem tem "Gerenciar Escolas" ou é professor da turma. As permissões entram como
-- subconsultas sem correlação (InitPlan). As colunas caras são subconsultas na lista do SELECT ou
-- agregados sem GROUP BY em LEFT JOIN LATERAL, que o planejador tira do plano quando ninguém as pede.
-- "Hoje" é sempre sp_today() (Brasília).
--
-- O advisor acusa security_definer_view: é de propósito (ver "Armadilhas" no CLAUDE.md do apps-mci).
-- Coluna nova só no fim (CREATE OR REPLACE VIEW), repetindo o WITH (security_barrier, security_invoker).
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Turmas de que quem consulta é professor (ESC-16, ESC-33)
-- ===========================================================================
-- plpgsql, com o portão antes de qualquer leitura. Vazia para quem não tem cadastro ou foi excluído.
CREATE OR REPLACE FUNCTION public.viewer_taught_class_ids()
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _me uuid := public.viewer_member_id();
BEGIN
  RETURN QUERY
    SELECT t.class_id
      FROM public.school_class_teachers t
      JOIN public.school_classes c ON c.id = t.class_id AND c.deleted_at IS NULL
     WHERE t.member_id = _me;
END;
$$;
REVOKE ALL ON FUNCTION public.viewer_taught_class_ids() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.viewer_taught_class_ids() TO authenticated;

-- ===========================================================================
-- 2. Views
-- ===========================================================================
-- O catálogo (ESC-30 a): "Ver Escolas", o gestor e o professor de alguma turma não excluída.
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
  CASE WHEN x.is_manager THEN uby.name END AS updated_by_name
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

-- As turmas (ESC-30 b e d, ESC-36): o gestor, o professor dela e o aluno não removido dela.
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
  CASE WHEN x.is_manager THEN EXISTS (SELECT 1 FROM public.school_enrollments e WHERE e.class_id = c.id) END AS school_locked,
  EXISTS (SELECT 1 FROM public.school_class_lessons l
           WHERE l.class_id = c.id AND coalesce(l.lesson_date, c.start_date) <= (SELECT public.sp_today())) AS has_open_lesson,
  public.search_normalize(concat_ws(' ', c.name, s.name,
    (SELECT string_agg(m.name, ' ') FROM public.school_class_teachers t
       JOIN public.members m ON m.id = t.member_id AND m.deleted_at IS NULL
      WHERE t.class_id = c.id))) AS search_text,
  CASE WHEN x.is_manager THEN c.created_by_kind END AS created_by_kind,
  CASE WHEN x.is_manager THEN cby.name END AS created_by_name,
  CASE WHEN x.is_manager THEN c.updated_by_kind END AS updated_by_kind,
  CASE WHEN x.is_manager THEN uby.name END AS updated_by_name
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
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action)) AS is_manager,
         c.id IN (SELECT public.viewer_taught_class_ids()) AS is_teacher,
         (SELECT public.viewer_has('manage_schools'::public.permission_action))
           OR c.id IN (SELECT public.viewer_taught_class_ids()) AS is_staff
) x
WHERE c.deleted_at IS NULL
  AND (x.is_staff OR ve.id IS NOT NULL);

-- As aulas da turma (ESC-08, ESC-17), para quem vê a turma.
CREATE OR REPLACE VIEW public.school_class_lessons_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  l.id,
  l.class_id,
  l.position,
  l.title,
  l.lesson_date,
  coalesce(l.lesson_date, c.start_date) AS opens_on,                       -- quando a chamada libera
  coalesce(l.lesson_date, c.start_date) <= (SELECT public.sp_today()) AS attendance_open,
  -- Só a equipe. has_attendance conta os alunos excluídos: é o critério das travas da ESC-17.
  CASE WHEN x.is_staff THEN
    EXISTS (SELECT 1 FROM public.school_attendance a
              JOIN public.school_enrollments e ON e.id = a.enrollment_id AND e.deleted_at IS NULL
             WHERE a.class_lesson_id = l.id)
  END AS has_attendance,
  CASE WHEN x.is_staff THEN
    (SELECT count(*)::int FROM public.school_attendance a
       JOIN public.school_enrollments e ON e.id = a.enrollment_id AND e.deleted_at IS NULL
       JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
      WHERE a.class_lesson_id = l.id)
  END AS recorded_count
FROM public.school_class_lessons l
JOIN public.school_classes c ON c.id = l.class_id
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action))
           OR c.id IN (SELECT public.viewer_taught_class_ids()) AS is_staff
) x
WHERE c.deleted_at IS NULL
  AND (x.is_staff
       OR EXISTS (SELECT 1 FROM public.school_enrollments e
                   WHERE e.class_id = c.id AND e.deleted_at IS NULL
                     AND e.member_id = (SELECT public.viewer_member_id())));

-- Os alunos (ESC-20, ESC-25, ESC-30 b e d): a equipe vê todos; o aluno, só a própria linha.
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
  public.search_normalize(m.name) AS search_text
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

-- As presenças (ESC-14, ESC-18), de quem vê a matrícula.
CREATE OR REPLACE VIEW public.school_attendance_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  a.enrollment_id,
  a.class_lesson_id,
  a.class_id,
  e.member_id,
  a.status,
  a.justification IS NOT NULL AS is_justified,
  CASE WHEN x.is_staff AND NOT x.is_self THEN a.justification END AS justification,   -- ESC-30 b
  CASE WHEN x.is_staff THEN a.recorded_at END AS recorded_at,
  CASE WHEN x.is_staff THEN rby.name END AS recorded_by_name
FROM public.school_attendance a
JOIN public.school_enrollments e ON e.id = a.enrollment_id
JOIN public.school_classes c ON c.id = a.class_id
JOIN public.members m ON m.id = e.member_id
LEFT JOIN public.members rby ON rby.id = a.recorded_by
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action))
           OR a.class_id IN (SELECT public.viewer_taught_class_ids()) AS is_staff,
         coalesce(e.member_id = (SELECT public.viewer_member_id()), false) AS is_self
) x
WHERE e.deleted_at IS NULL AND c.deleted_at IS NULL AND m.deleted_at IS NULL
  AND (x.is_staff OR x.is_self);

-- As certificações (ESC-25, ESC-30 c): o gestor e quem vê o membro em Membros (o escopo é o da
-- members_view, que já inclui o próprio cadastro).
CREATE OR REPLACE VIEW public.member_certifications_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  mc.id,
  mc.member_id,
  mc.school_id,
  mc.source,
  mc.completed_on,
  m.name AS member_name,
  s.name AS school_name,
  s.is_active AS school_is_active,
  -- A turma de origem: o gestor e o próprio membro.
  CASE WHEN x.is_manager OR x.is_self THEN mc.enrollment_id END AS enrollment_id,
  CASE WHEN x.is_manager OR x.is_self THEN c.id END AS class_id,
  CASE WHEN x.is_manager OR x.is_self THEN c.name END AS class_name,
  -- Só o gestor.
  CASE WHEN x.is_manager THEN mc.notes END AS notes,
  CASE WHEN x.is_manager THEN cby.name END AS granted_by_name,
  CASE WHEN x.is_manager THEN mc.created_at END AS created_at,
  CASE WHEN x.is_manager AND mc.source = 'manual' THEN fb.class_name END AS revoke_fallback_class_name,
  CASE WHEN x.is_manager AND mc.source = 'manual' THEN fb.approved_on END AS revoke_fallback_approved_on
FROM public.member_certifications mc
JOIN public.members m ON m.id = mc.member_id
JOIN public.schools s ON s.id = mc.school_id
LEFT JOIN public.school_enrollments e ON e.id = mc.enrollment_id
LEFT JOIN public.school_classes c ON c.id = e.class_id
LEFT JOIN public.members cby ON cby.id = mc.created_by
LEFT JOIN LATERAL (
  SELECT (array_agg(oc.name ORDER BY o.approved_on, o.status_changed_at, o.id))[1] AS class_name,
         min(o.approved_on) AS approved_on
    FROM public.school_enrollments o
    JOIN public.school_classes oc ON oc.id = o.class_id
   WHERE o.member_id = mc.member_id AND o.school_id = mc.school_id
     AND o.status = 'approved' AND o.deleted_at IS NULL
) fb ON true
CROSS JOIN LATERAL (
  SELECT (SELECT public.viewer_has('manage_schools'::public.permission_action)) AS is_manager,
         coalesce(mc.member_id = (SELECT public.viewer_member_id()), false) AS is_self
) x
WHERE mc.deleted_at IS NULL AND m.deleted_at IS NULL AND s.deleted_at IS NULL
  AND (x.is_manager OR mc.member_id IN (SELECT mv.id FROM public.members_view mv));

DO $$
DECLARE
  _v text;
BEGIN
  FOREACH _v IN ARRAY ARRAY['schools_view', 'school_classes_view', 'school_class_lessons_view',
                            'school_enrollments_view', 'school_attendance_view', 'member_certifications_view'] LOOP
    EXECUTE format('ALTER VIEW public.%I OWNER TO postgres', _v);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', _v);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', _v);
  END LOOP;
END;
$$;

-- ===========================================================================
-- 3. my_access() com teaches_class (DT-EE-08)
-- ===========================================================================
-- O corpo é o do E2.02; só a última coluna é nova. teaches_class mostra o menu Escolas a quem é
-- professor de alguma turma não excluída, qualquer que seja a função (D-EE-27).
DROP FUNCTION IF EXISTS public.my_access();
CREATE FUNCTION public.my_access()
RETURNS TABLE (
  member_id uuid,
  role_id uuid,
  role_name text,
  role_is_protected boolean,
  permissions public.permission_action[],
  sees_whole_church boolean,
  sees_ministry boolean,
  sees_whole_church_reports boolean,
  sees_ministry_reports boolean,
  can_create_member boolean,
  can_assign_roles boolean,
  can_submit_some_report boolean,
  teaches_class boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH me AS (
    SELECT m.id, m.role_id, r.name AS role_name, r.is_system
      FROM public.members m
      LEFT JOIN public.roles r ON r.id = m.role_id
     WHERE m.id = public.viewer_member_id()
  ),
  p AS (
    SELECT public.viewer_permissions() AS perms
  )
  SELECT
    me.id,
    me.role_id,
    me.role_name,
    coalesce(me.is_system, false),
    CASE WHEN me.id IS NULL THEN '{}'::public.permission_action[] ELSE p.perms END,
    coalesce('view_all_church' = ANY (p.perms), false),
    coalesce('view_own_ministry' = ANY (p.perms), false),
    coalesce('view_all_reports' = ANY (p.perms) OR 'view_all_church' = ANY (p.perms), false),
    coalesce('view_own_reports' = ANY (p.perms) OR 'view_own_ministry' = ANY (p.perms), false),
    coalesce('create_member' = ANY (p.perms)
             AND (   'assign_role' = ANY (p.perms)
                  OR 'manage_roles' = ANY (p.perms)
                  OR public.viewer_covers_role(public.default_role_id())), false),
    coalesce('assign_role' = ANY (p.perms) OR 'manage_roles' = ANY (p.perms), false),
    me.id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.cells_view cv WHERE cv.is_active AND cv.can_submit_report),
    EXISTS (SELECT 1 FROM public.viewer_taught_class_ids())
  FROM p
  LEFT JOIN me ON true
$$;
REVOKE ALL ON FUNCTION public.my_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_access() TO authenticated, service_role;
