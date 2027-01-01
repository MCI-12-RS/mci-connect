-- ESC.01 (migration 1 de 6) — Escolas: valores novos de enum e tipos. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-02, DT-EE-02, DT-EE-08, DT-EE-31,
-- DT-EE-32).
--
-- Separada das migrations seguintes porque um valor novo de enum não pode ser usado na mesma
-- transação que o cria.
--
--   permission_action  view_schools    "Ver Escolas": o menu e o catálogo (ESC-30 a).
--                      create_schools  "Criar Escolas": criar e excluir, junto com manage_schools.
--                      manage_schools  "Gerenciar Escolas": o resto. A Administrador recebe as três
--                                      sozinha (active_permissions).
--   event_entity       school, school_class, school_enrollment, school_attendance e
--                      member_certification (GER-05).
--   Tipos novos        as situações, os papéis e a finalidade do seletor de pessoas (os de leitura
--                      existem para o types.ts gerar uniões).
--
-- Pode rodar de novo sem erro.

ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'view_schools';
ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'create_schools';
ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'manage_schools';

ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'school';
ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'school_class';
ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'school_enrollment';
ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'school_attendance';
ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'member_certification';

DO $$
DECLARE
  _t record;
BEGIN
  FOR _t IN
    SELECT * FROM (VALUES
      ('school_enrollment_status', '''in_progress'', ''approved'', ''failed'''),             -- ESC-19
      ('school_attendance_status', '''present'', ''absent'', ''makeup'''),                   -- ESC-14; sem linha = "Não lançada"
      ('certification_source',     '''enrollment'', ''manual'''),                            -- ESC-23, ESC-27
      ('school_lesson_state',      '''present'', ''absent'', ''absent_justified'', ''makeup'''), -- só leitura (ESC-18)
      ('school_viewer_role',       '''manager'', ''teacher'', ''student'''),                 -- só leitura (ESC-30)
      ('person_option_purpose',    '''student'', ''teacher'', ''certification''')            -- person_options (DT-EE-32)
    ) v (name, labels)
  LOOP
    IF to_regtype('public.' || _t.name) IS NULL THEN
      EXECUTE format('CREATE TYPE public.%I AS ENUM (%s)', _t.name, _t.labels);
    END IF;
  END LOOP;
END;
$$;
