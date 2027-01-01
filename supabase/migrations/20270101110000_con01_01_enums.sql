-- CON.01 (migration 1 de 5) — Em Consolidação: valores novos de enum e tipos. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-02, GER-07, GER-08; DT-EE-08, DT-EE-10).
--
-- Separada das migrations seguintes porque um valor novo de enum não pode ser usado na mesma transação
-- que o cria.
--
--   permission_action           manage_consolidation  "Gerenciar Consolidação": a lista "Em
--                               Consolidação" da igreja toda, a correção dos dados, a exclusão e a
--                               conclusão. A Administrador a recebe sozinha (active_permissions).
--   member_registration_source  a origem do cadastro (GER-08). A lista pode crescer.
--
-- Pode rodar de novo sem erro.

ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'manage_consolidation';

DO $$
BEGIN
  IF to_regtype('public.member_registration_source') IS NULL THEN
    CREATE TYPE public.member_registration_source AS ENUM (
      'manual',               -- Cadastro manual
      'class_registration',   -- Inscrição em turma
      'event_registration',   -- Inscrição em evento
      'legacy_import');       -- Sistema antigo
  END IF;
END;
$$;
