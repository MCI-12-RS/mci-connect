-- CON.01 (migration 3 de 5) — Em Consolidação: leitura. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (GER-07, GER-08, INS-21, ESC-11, ESC-29, ESC-30 c; DT-EE-11).
--
-- Quem tem a marca fica fora de Membros, dos seletores, do Dashboard, dos totais, da árvore, dos filtros e
-- da exportação. A exclusão é feita na raiz (a política, a função de linha e a members_view), e o resto
-- herda. As três formas do escopo mudam juntas, como sempre (E2.02).
--
-- Conteúdo:
--   1. As políticas de SELECT e UPDATE de members, e viewer_sees_member.
--   2. members_view: sem quem tem a marca; no fim, registration_source, registration_source_id e
--      registration_source_name.
--   3. members_deleted_view: o excluído com a marca só para quem também gerencia a consolidação; no fim,
--      in_consolidation.
--   4. school_enrollments_view e member_certifications_view: no fim, member_in_consolidation. A matrícula
--      já era só da equipe da turma; a certificação aparece também para quem gerencia a consolidação.
--   5. person_options: in_consolidation no fim; quem tem a marca não é opção de professor.
--   6. members_list e members_list_count com o filtro _registration_sources, no fim dos parâmetros.
--
-- Cada objeto parte da última definição (E2.02, E2.05, E2.07 e ESC.01); só mudam os trechos CON.01.
-- View nova que lê members precisa decidir sobre a marca: o pgTAP con01_02_inventory falha se não decidir.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Políticas e função de linha
-- ===========================================================================
DROP POLICY IF EXISTS "Members view policy" ON public.members;
CREATE POLICY "Members view policy" ON public.members FOR SELECT TO authenticated
USING (
  (    (SELECT public.viewer_has('view_all_church'::public.permission_action))
    OR ((SELECT public.viewer_has('view_own_ministry'::public.permission_action))
        AND public.viewer_scope_contains_any(ARRAY[id]))
    OR id = (SELECT public.viewer_member_id()) )
  AND deleted_at IS NULL                 -- espelhado na members_view
  AND NOT in_consolidation               -- CON.01 (INS-21)
);

DROP POLICY IF EXISTS "Members update policy" ON public.members;
CREATE POLICY "Members update policy" ON public.members FOR UPDATE TO authenticated
USING (
  (    (    (SELECT public.viewer_has('edit_member'::public.permission_action))
        AND (    (SELECT public.viewer_has('view_all_church'::public.permission_action))
              OR ((SELECT public.viewer_has('view_own_ministry'::public.permission_action))
                  AND public.viewer_scope_contains_any(ARRAY[id]))
              OR id = (SELECT public.viewer_member_id())))
    OR (    (SELECT public.viewer_has('edit_own_data'::public.permission_action))
        AND id = (SELECT public.viewer_member_id())) )
  AND deleted_at IS NULL
  AND NOT in_consolidation               -- CON.01 (INS-21)
)
WITH CHECK (
  (    (    (SELECT public.viewer_has('edit_member'::public.permission_action))
        AND (    (SELECT public.viewer_has('view_all_church'::public.permission_action))
              OR ((SELECT public.viewer_has('view_own_ministry'::public.permission_action))
                  AND public.viewer_scope_contains_any(ARRAY[id]))
              OR id = (SELECT public.viewer_member_id())))
    OR (    (SELECT public.viewer_has('edit_own_data'::public.permission_action))
        AND id = (SELECT public.viewer_member_id())) )
  AND deleted_at IS NULL
  AND NOT in_consolidation               -- CON.01 (INS-21)
);

CREATE OR REPLACE FUNCTION public.viewer_sees_member(_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
           EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.deleted_at IS NULL
                                                      AND NOT m.in_consolidation)     -- CON.01
       AND (    public.viewer_has('view_all_church'::public.permission_action)
             OR _member_id = public.viewer_member_id()
             OR (    public.viewer_has('view_own_ministry'::public.permission_action)
                 AND public.viewer_scope_contains_any(ARRAY[_member_id]))),
         false)
$$;

-- ===========================================================================
-- 2. members_view
-- ===========================================================================
-- É o tipo de retorno da members_list: colunas novas só no fim, com CREATE OR REPLACE.
CREATE OR REPLACE VIEW public.members_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  m.id,
  m.name,
  m.gender,
  m.birth_date,
  m.instagram,
  m.avatar_url,
  m.notes,
  m.neighborhood,
  m.city,
  m.state,
  m.is_pastor,
  m.has_leadership,
  m.leader_id,
  l.name AS leader_name,
  m.spouse_id,
  m.is_baptized,
  m.baptism_date,
  m.is_active,
  hr.g12_level,
  coalesce(hr.total_disciples, 0) AS total_disciples,
  coalesce(hr.total_cells, 0) AS total_cells,
  coalesce(hr.male_cells, 0) AS male_cells,
  coalesce(hr.female_cells, 0) AS female_cells,
  CASE WHEN s.role_visible THEN m.role_id END AS role_id,
  m.auth_user_id,
  m.created_at,
  m.updated_at,
  s.sensitive_visible,
  CASE WHEN s.sensitive_visible THEN m.email END AS email,
  CASE WHEN s.sensitive_visible THEN m.cpf END AS cpf,
  CASE WHEN s.sensitive_visible THEN m.mobile_whatsapp END AS mobile_whatsapp,
  CASE WHEN s.sensitive_visible THEN m.phone END AS phone,
  CASE WHEN s.sensitive_visible THEN m.street END AS street,
  CASE WHEN s.sensitive_visible THEN m.number END AS number,
  CASE WHEN s.sensitive_visible THEN m.complement END AS complement,
  CASE WHEN s.sensitive_visible THEN m.zip_code END AS zip_code,
  public.search_normalize(concat_ws(' ',
    m.name,
    CASE WHEN s.sensitive_visible THEN m.email END,
    CASE WHEN s.sensitive_visible THEN m.cpf END,
    CASE WHEN s.sensitive_visible THEN regexp_replace(m.cpf, '\D', '', 'g') END
  )) AS search_text,
  sp.name AS spouse_name,
  -- E2.06, no fim (AQ-1, RN-10): o G12 da pessoa, como nome de referência.
  hr.g12_id,
  g12.name AS g12_name,
  -- E2.03 (AQ-2): a recusa previsível da redefinição, na ordem da RN-02.
  CASE WHEN NOT (SELECT public.viewer_has('change_member_password'::public.permission_action)) THEN NULL
       WHEN m.id = (SELECT public.viewer_member_id())                                       THEN 'self'
       -- PR 4 (risco 3): as funções cobertas são calculadas uma vez por consulta (InitPlan), e não
       -- uma vez por linha. A view é security_barrier: a coluna é projetada para toda linha do
       -- escopo antes da ordenação da página. Sem função (NULL), coberta, como viewer_covers_role(NULL).
       WHEN NOT (   m.role_id IS NULL
                 OR m.role_id = ANY (ARRAY(SELECT r.id FROM public.roles r
                                            WHERE public.viewer_covers_role(r.id))))     THEN 'role_not_covered'
       WHEN m.auth_user_id IS NULL                                                           THEN 'no_account'
       ELSE 'allowed'
  END AS password_reset_status,
  -- E2.05 (AQ-1, RN-07, RN-08, DA-11), no fim: a autoria, sem o id do autor. O nome é o atual
  -- (sem filtro de escopo nem de excluídos); o do legado com "Administrador" no lugar de "AdminUser".
  m.created_by_kind,
  CASE m.created_by_kind WHEN 'member' THEN cby.name
                           WHEN 'legacy' THEN public.legacy_author_label(m.created_by_legacy) END AS created_by_name,
  m.updated_by_kind,
  CASE m.updated_by_kind WHEN 'member' THEN uby.name
                           WHEN 'legacy' THEN public.legacy_author_label(m.updated_by_legacy) END AS updated_by_name,
  -- E2.07, no fim. RN-08: a situação de liderança do E2.04 (RN-11 de lá), num lugar só.
  CASE WHEN m.is_pastor         THEN 'pastor'
       WHEN m.leader_id IS NULL THEN 'no_leadership'
       ELSE                          'with_leader'
  END::public.member_leadership_status AS leadership_status,
  -- RN-10 (DT-06): o vínculo celular, numa definição só (o filtro da lista e o card do Dashboard).
  -- Considera todas as células e relatórios da igreja (D-3 do E1.08), e não só os visíveis.
  -- Os EXISTS ficam no nível de cima da view, com igualdade simples: o planejador escolhe entre a
  -- busca por índice (a página) e a tabela hash (o conjunto inteiro). Sem a coluna pedida, nada roda.
  public.cell_links_or_none(
    array_remove(ARRAY[
      CASE WHEN EXISTS (SELECT 1 FROM public.cells c
                         WHERE c.leader_id = m.id AND c.is_active AND c.deleted_at IS NULL)     -- P-FIL-07
           THEN 'leader'::public.member_cell_link END,
      CASE WHEN EXISTS (SELECT 1 FROM public.cells c
                         WHERE c.timothy_id = m.id AND c.is_active AND c.deleted_at IS NULL)
           THEN 'timothy'::public.member_cell_link END,
      CASE WHEN EXISTS (SELECT 1 FROM public.cells c
                         WHERE c.host_id = m.id AND c.is_active AND c.deleted_at IS NULL)
           THEN 'host'::public.member_cell_link END,
      CASE WHEN EXISTS (SELECT 1 FROM public.cell_report_participants p
                          JOIN public.cell_reports r ON r.id = p.report_id
                         WHERE p.member_id = m.id
                           AND r.deleted_at IS NULL AND r.was_held                    -- P-FIL-08, DA-1 do E2.01
                           AND r.date >= public.sp_today() - 30)                     -- P-FIL-09
           THEN 'attendee'::public.member_cell_link END
    ], NULL),
    hr.total_cells, m.is_pastor) AS cell_links,
  -- CON.01 (GER-08): a origem do cadastro, e o nome da turma ou do evento se ainda existir.
  m.registration_source,
  m.registration_source_id,
  private.registration_source_label(m.registration_source, m.registration_source_id) AS registration_source_name
FROM public.members m
LEFT JOIN public.members cby ON cby.id = m.created_by   -- E2.05: só o nome (RN-08)
LEFT JOIN public.members uby ON uby.id = m.updated_by
LEFT JOIN public.members l ON l.id = m.leader_id
LEFT JOIN public.members sp ON sp.id = m.spouse_id
LEFT JOIN private.member_hierarchy hr ON hr.member_id = m.id
LEFT JOIN public.members g12 ON g12.id = hr.g12_id
CROSS JOIN LATERAL (
  SELECT coalesce(m.auth_user_id = (SELECT auth.uid()), false)
      OR (SELECT public.viewer_has('view_sensitive_data'::public.permission_action)) AS sensitive_visible,
         m.id = (SELECT public.viewer_member_id())
      OR (SELECT public.viewer_has('assign_role'::public.permission_action))
      OR (SELECT public.viewer_has('manage_roles'::public.permission_action)) AS role_visible
) s
WHERE (
     (SELECT public.viewer_has('view_all_church'::public.permission_action))
  OR (     (SELECT public.viewer_has('view_own_ministry'::public.permission_action))
       AND m.id IN (SELECT public.viewer_ministry_member_ids()) )
  OR m.id = (SELECT public.viewer_member_id())
)
AND m.deleted_at IS NULL     -- espelhado em "Members view policy"
AND NOT m.in_consolidation;  -- CON.01 (INS-21), idem

ALTER VIEW public.members_view OWNER TO postgres;
REVOKE ALL ON public.members_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.members_view TO authenticated;

-- ===========================================================================
-- 3. members_deleted_view
-- ===========================================================================
CREATE OR REPLACE VIEW public.members_deleted_view
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  m.id,
  m.name,
  m.gender,
  m.is_active,
  m.is_pastor,
  m.neighborhood,
  m.city,
  m.leader_id,
  l.name AS leader_name,
  l.deleted_at IS NOT NULL AS leader_deleted,
  m.role_id,
  r.name AS role_name,
  CASE WHEN m.role_id IS NULL AND m.auth_user_id IS NOT NULL THEN dr.name ELSE r.name END AS restore_role_name,
  m.role_id IS NULL AND m.auth_user_id IS NOT NULL AND dr.id IS NOT NULL AS role_reset_on_restore,
  m.auth_user_id IS NOT NULL AS has_account,
  s.sensitive_visible,
  CASE WHEN s.sensitive_visible THEN m.email END AS email,
  CASE WHEN s.sensitive_visible THEN m.cpf END AS cpf,
  CASE WHEN s.sensitive_visible THEN m.mobile_whatsapp END AS mobile_whatsapp,
  m.deleted_at,
  m.deleted_by,
  CASE m.deleted_by_kind WHEN 'legacy' THEN public.legacy_author_label(m.deleted_by_legacy)
                           ELSE d.name END AS deleted_by_name,   -- E2.05 (RN-11): também o do legado
  public.search_normalize(concat_ws(' ',
    m.name,
    CASE WHEN s.sensitive_visible THEN m.email END,
    CASE WHEN s.sensitive_visible THEN m.cpf END,
    CASE WHEN s.sensitive_visible THEN regexp_replace(m.cpf, '\D', '', 'g') END
  )) AS search_text,
  m.deleted_by_kind,  -- E2.05 (RN-11, T6)
  m.in_consolidation  -- CON.01 (GER-07), no fim
FROM public.members m
LEFT JOIN public.members l ON l.id = m.leader_id
LEFT JOIN public.roles r ON r.id = m.role_id
LEFT JOIN public.roles dr ON dr.is_default
LEFT JOIN public.members d ON d.id = m.deleted_by
CROSS JOIN LATERAL (
  SELECT coalesce(m.auth_user_id = (SELECT auth.uid()), false)
      OR (SELECT public.viewer_has('view_sensitive_data'::public.permission_action)) AS sensitive_visible
) s
WHERE (SELECT public.viewer_has('manage_roles'::public.permission_action))
AND CASE WHEN m.in_consolidation THEN   -- CON.01: fora de todo escopo; vale a permissão da consolidação
       (SELECT public.viewer_has('manage_consolidation'::public.permission_action))
    ELSE
         (SELECT public.viewer_has('view_all_church'::public.permission_action))
      OR (     (SELECT public.viewer_has('view_own_ministry'::public.permission_action))
           AND m.id IN (SELECT public.viewer_ministry_member_ids()) )
      OR m.id = (SELECT public.viewer_member_id())
    END
AND m.deleted_at IS NOT NULL;

ALTER VIEW public.members_deleted_view OWNER TO postgres;
REVOKE ALL ON public.members_deleted_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.members_deleted_view TO authenticated;

-- ===========================================================================
-- 4. Escolas
-- ===========================================================================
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
  public.search_normalize(m.name) AS search_text,
  -- CON.01 (ESC-29): quem tem a marca nunca é a própria pessoa (não tem conta); só a equipe o vê aqui.
  m.in_consolidation AS member_in_consolidation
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
  CASE WHEN x.is_manager AND mc.source = 'manual' THEN fb.approved_on END AS revoke_fallback_approved_on,
  m.in_consolidation AS member_in_consolidation                            -- CON.01 (ESC-29)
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
  AND (   x.is_manager
       OR mc.member_id IN (SELECT mv.id FROM public.members_view mv)
       OR (    m.in_consolidation                                                           -- CON.01 (ESC-30 c)
           AND (SELECT public.viewer_has('manage_consolidation'::public.permission_action))));

DO $$
DECLARE
  _v text;
BEGIN
  FOREACH _v IN ARRAY ARRAY['school_enrollments_view', 'member_certifications_view'] LOOP
    EXECUTE format('ALTER VIEW public.%I OWNER TO postgres', _v);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', _v);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', _v);
  END LOOP;
END;
$$;

-- ===========================================================================
-- 5. Seletor de pessoas (ESC-11, ESC-29)
-- ===========================================================================
-- Só o gestor; a igreja toda, só com id, nome e os indicadores, calculados só para a página.
--   student        membros ativos e pessoas em consolidação; _class_id obrigatório.
--   teacher        só membros ativos; com _class_id, quem é aluno ou já é professor dela.
--   certification  ativos, inativos e pessoas em consolidação, sem quem consulta (ESC-27).
-- O RETURNS TABLE muda: DROP, CREATE e GRANT.
DROP FUNCTION IF EXISTS public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer);
CREATE OR REPLACE FUNCTION public.person_options(
  _purpose public.person_option_purpose, _patterns text[] DEFAULT '{}', _class_id uuid DEFAULT NULL,
  _school_id uuid DEFAULT NULL, _limit integer DEFAULT 21, _offset integer DEFAULT 0)
RETURNS TABLE (
  member_id uuid, name text, already_in_class boolean, teacher_of_class boolean, in_progress_class_name text,
  missing_prerequisites text[], last_failed_class_name text, already_certified boolean,
  in_consolidation boolean)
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
      SELECT m.id, m.name, m.in_consolidation AS marked, public.search_normalize(m.name) COLLATE "C" AS sort_name
        FROM public.members m
       WHERE m.deleted_at IS NULL
         AND CASE WHEN _purpose = 'certification' THEN m.id <> _me ELSE m.is_active IS TRUE END
         AND NOT (_purpose = 'teacher' AND m.in_consolidation)                               -- CON.01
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
                          WHERE mc.member_id = p.id AND mc.school_id = _school AND mc.deleted_at IS NULL),
           p.marked
      FROM page p
     ORDER BY p.sort_name, p.id;
END;
$$;
REVOKE ALL ON FUNCTION public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.person_options(public.person_option_purpose, text[], uuid, uuid, integer, integer)
  TO authenticated;

-- ===========================================================================
-- 6. A lista de Membros com o filtro de origem (GER-08)
-- ===========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute a
                  WHERE a.attrelid = (SELECT t.typrelid FROM pg_type t WHERE t.oid = 'private.member_filter'::regtype)
                    AND a.attname = 'registration_sources' AND NOT a.attisdropped) THEN
    ALTER TYPE private.member_filter ADD ATTRIBUTE registration_sources public.member_registration_source[];
  END IF;
END;
$$;

-- As assinaturas do E2.07 saem: com as duas, a chamada sem o filtro novo seria ambígua.
DROP FUNCTION IF EXISTS public.members_list(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date, integer, integer);
DROP FUNCTION IF EXISTS public.members_list_count(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date);
DROP FUNCTION IF EXISTS private.member_filter_normalize(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date);

CREATE OR REPLACE FUNCTION private.member_filter_normalize(
  _search text[], _leader_ids uuid[], _neighborhood text, _city text, _is_active boolean,
  _leadership public.member_leadership_status[], _is_baptized boolean, _levels integer[],
  _cell_links public.member_cell_link[], _created_from date, _created_to date,
  _registration_sources public.member_registration_source[])
RETURNS private.member_filter
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  _f    private.member_filter;
  _ten  uuid[];
  _from date;
  _to   date;
BEGIN
  -- A busca: os 5 primeiros padrões não vazios.
  _f.search := (SELECT array_agg(s.p ORDER BY s.i)
                  FROM (SELECT t.p, t.i FROM unnest(_search) WITH ORDINALITY t(p, i)
                         WHERE coalesce(t.p, '') <> '' ORDER BY t.i LIMIT 5) s);

  -- RN-04, RN-05, DA-2: os 10 primeiros ids distintos, na ordem da primeira aparição, sem os nulos;
  -- valem só os que a members_view de quem consulta devolve. Nenhum visível = '{}' (lista vazia).
  _ten := ARRAY(SELECT t.x FROM unnest(_leader_ids) WITH ORDINALITY t(x, i)
                 WHERE t.x IS NOT NULL GROUP BY t.x ORDER BY min(t.i) LIMIT 10);
  IF cardinality(_ten) > 0 THEN
    _f.leader_ids := ARRAY(SELECT v.id FROM public.members_view v WHERE v.id = ANY (_ten));
  END IF;

  -- RN-06: os 100 primeiros caracteres, contados antes da normalização; vazio = sem filtro.
  _f.neighborhood := nullif(private.text_key(left(_neighborhood, 100)), '');
  _f.city         := nullif(private.text_key(left(_city, 100)), '');

  _f.is_active    := _is_active;
  _f.is_baptized  := _is_baptized;
  _f.leadership   := nullif(ARRAY(SELECT DISTINCT x FROM unnest(_leadership) x WHERE x IS NOT NULL), '{}');
  _f.registration_sources :=                                                                 -- CON.01 (GER-08)
    nullif(ARRAY(SELECT DISTINCT x FROM unnest(_registration_sources) x WHERE x IS NOT NULL), '{}');
  _f.cell_links   := nullif(ARRAY(SELECT DISTINCT x FROM unnest(_cell_links) x WHERE x IS NOT NULL), '{}');

  -- RN-09: 0 a 4 exatos; 5 liga "5 ou mais"; o resto é ignorado.
  _f.levels       := nullif(ARRAY(SELECT DISTINCT x FROM unnest(_levels) x WHERE x BETWEEN 0 AND 4), '{}');
  _f.level_5_plus := coalesce(5 = ANY (_levels), false);

  -- RN-12, DA-4: datas invertidas desligam o filtro de data inteiro. Cada uma vale sozinha. As datas
  -- são presas entre os anos 1 e 9999 só para caberem no timestamp (o resultado é o mesmo). Cuidado:
  -- GREATEST e LEAST ignoram nulos, por isso o CASE.
  IF _created_from IS NULL OR _created_to IS NULL OR _created_from <= _created_to THEN
    _from := CASE WHEN _created_from IS NOT NULL
                  THEN least(greatest(_created_from, date '0001-01-01'), date '9999-12-31') END;
    _to   := CASE WHEN _created_to IS NOT NULL
                  THEN least(greatest(_created_to, date '0001-01-01'), date '9999-12-30') END;
    _f.created_from  := public.sp_day_start(_from);
    _f.created_until := public.sp_day_start(_to + 1);
  END IF;
  RETURN _f;
END
$$;

-- O WHERE, num lugar só: fragmentos fixos, e os valores por USING ($1). Nunca concatene um valor aqui.
CREATE OR REPLACE FUNCTION private.member_filter_sql(_f private.member_filter)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT concat_ws(' AND ', 'true',
    CASE WHEN _f.search IS NOT NULL THEN 'v.search_text ILIKE ALL (($1).search)' END,
    -- RN-04: abaixo de pelo menos uma pessoa escolhida, em qualquer nível (a cadeia do E2.06 passa
    -- pelos inativos e não inclui a própria pessoa).
    CASE WHEN _f.leader_ids IS NOT NULL THEN
      'v.id IN (SELECT h.member_id FROM private.member_hierarchy h WHERE h.ancestor_ids && ($1).leader_ids)' END,
    CASE WHEN _f.neighborhood IS NOT NULL THEN 'strpos(private.text_key(v.neighborhood), ($1).neighborhood) > 0' END,
    CASE WHEN _f.city IS NOT NULL THEN 'strpos(private.text_key(v.city), ($1).city) > 0' END,
    CASE WHEN _f.is_active IS NOT NULL THEN 'v.is_active = ($1).is_active' END,
    CASE WHEN _f.leadership IS NOT NULL THEN 'v.leadership_status = ANY (($1).leadership)' END,
    CASE WHEN _f.is_baptized IS NOT NULL THEN 'v.is_baptized = ($1).is_baptized' END,
    -- RN-09: quem está sem liderança (nível nulo) não satisfaz nenhuma das duas condições. Não troque
    -- por least(g12_level, 5): LEAST ignora nulos.
    CASE WHEN _f.levels IS NOT NULL OR _f.level_5_plus THEN
      '(v.g12_level = ANY (coalesce(($1).levels, ''{}'')) OR (($1).level_5_plus AND v.g12_level >= 5))' END,
    CASE WHEN _f.cell_links IS NOT NULL THEN 'v.cell_links && ($1).cell_links' END,
    CASE WHEN _f.registration_sources IS NOT NULL THEN
      'v.registration_source = ANY (($1).registration_sources)' END,                       -- CON.01
    CASE WHEN _f.created_from IS NOT NULL THEN 'v.created_at >= ($1).created_from' END,
    CASE WHEN _f.created_until IS NOT NULL THEN 'v.created_at < ($1).created_until' END)
$$;

-- A página, na ordem da RN-15 do E2.07 (nível, nome e id). O front não chama .order().
CREATE OR REPLACE FUNCTION public.members_list(
  _search text[] DEFAULT NULL, _leader_ids uuid[] DEFAULT NULL,
  _neighborhood text DEFAULT NULL, _city text DEFAULT NULL, _is_active boolean DEFAULT NULL,
  _leadership public.member_leadership_status[] DEFAULT NULL, _is_baptized boolean DEFAULT NULL,
  _levels integer[] DEFAULT NULL, _cell_links public.member_cell_link[] DEFAULT NULL,
  _created_from date DEFAULT NULL, _created_to date DEFAULT NULL,
  _limit integer DEFAULT 25, _offset integer DEFAULT 0,
  _registration_sources public.member_registration_source[] DEFAULT NULL)
RETURNS SETOF public.members_view
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _f   private.member_filter;
  _ids uuid[];
BEGIN
  -- O portão do E2.03 sempre, mesmo quando nenhuma linha chegaria a ser lida.
  PERFORM public.viewer_member_id();
  _f := private.member_filter_normalize(
          _search, _leader_ids, _neighborhood, _city, _is_active, _leadership,
          _is_baptized, _levels, _cell_links, _created_from, _created_to, _registration_sources);
  IF _f.leader_ids = '{}' THEN RETURN; END IF;           -- RN-05: só pessoas indisponíveis

  EXECUTE format(
    'SELECT array_agg(p.id ORDER BY p.lvl NULLS LAST, p.name_key, p.id)
       FROM (SELECT v.id, v.g12_level AS lvl,
                    public.search_normalize(v.name) COLLATE "C" AS name_key
               FROM public.members_view v
              WHERE %s
              ORDER BY v.g12_level NULLS LAST, name_key, v.id
              LIMIT $2 OFFSET $3) p',
    private.member_filter_sql(_f))
    INTO _ids
    USING _f, least(greatest(coalesce(_limit, 25), 1), 100), greatest(coalesce(_offset, 0), 0);

  IF _ids IS NULL THEN RETURN; END IF;                   -- página além do fim: vazia, sem erro

  RETURN QUERY
    SELECT v.* FROM public.members_view v
     WHERE v.id = ANY (_ids)
     ORDER BY array_position(_ids, v.id);
END
$$;

-- O total, com a mesma normalização e o mesmo WHERE.
CREATE OR REPLACE FUNCTION public.members_list_count(
  _search text[] DEFAULT NULL, _leader_ids uuid[] DEFAULT NULL,
  _neighborhood text DEFAULT NULL, _city text DEFAULT NULL, _is_active boolean DEFAULT NULL,
  _leadership public.member_leadership_status[] DEFAULT NULL, _is_baptized boolean DEFAULT NULL,
  _levels integer[] DEFAULT NULL, _cell_links public.member_cell_link[] DEFAULT NULL,
  _created_from date DEFAULT NULL, _created_to date DEFAULT NULL,
  _registration_sources public.member_registration_source[] DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _f private.member_filter;
  _n bigint;
BEGIN
  PERFORM public.viewer_member_id();                     -- o portão do E2.03 sempre
  _f := private.member_filter_normalize(
          _search, _leader_ids, _neighborhood, _city, _is_active, _leadership,
          _is_baptized, _levels, _cell_links, _created_from, _created_to, _registration_sources);
  IF _f.leader_ids = '{}' THEN RETURN 0; END IF;

  EXECUTE 'SELECT count(*) FROM public.members_view v WHERE ' || private.member_filter_sql(_f)
     INTO _n USING _f;
  RETURN _n;
END
$$;

REVOKE ALL ON FUNCTION public.members_list(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date,
  integer, integer, public.member_registration_source[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.members_list_count(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date,
  public.member_registration_source[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.members_list(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date,
  integer, integer, public.member_registration_source[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.members_list_count(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date,
  public.member_registration_source[]) TO authenticated;
REVOKE ALL ON FUNCTION private.member_filter_normalize(text[], uuid[], text, text, boolean,
  public.member_leadership_status[], boolean, integer[], public.member_cell_link[], date, date,
  public.member_registration_source[]),
  private.member_filter_sql(private.member_filter) FROM PUBLIC, anon, authenticated, service_role;
