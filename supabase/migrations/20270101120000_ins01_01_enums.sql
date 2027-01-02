-- INS.01 (migration 1 de 10) — Eventos e inscrições: valores novos de enum e tipos. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-02, GER-05; DT-EE-04, DT-EE-05, DT-EE-08,
-- DT-EE-09).
--
-- Separada das migrations seguintes porque um valor novo de enum não pode ser usado na mesma transação
-- que o cria.
--
--   permission_action      create_events ("Criar Eventos") e manage_events ("Gerenciar Eventos").
--   event_entity           evento e inscrição, na Auditoria.
--   author_kind e          registration_page: a gravação feita pela página pública, sem login ("Página
--     event_actor_kind     de inscrição").
--   person_option_purpose  registration: o seletor de quem o gestor ou o professor inscreve (INS-28).
--
-- Pode rodar de novo sem erro.

ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'create_events';
ALTER TYPE public.permission_action ADD VALUE IF NOT EXISTS 'manage_events';

ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'church_event';
ALTER TYPE public.event_entity ADD VALUE IF NOT EXISTS 'registration';

ALTER TYPE public.author_kind ADD VALUE IF NOT EXISTS 'registration_page';
ALTER TYPE public.event_actor_kind ADD VALUE IF NOT EXISTS 'registration_page';

ALTER TYPE public.person_option_purpose ADD VALUE IF NOT EXISTS 'registration';

DO $$
BEGIN
  IF to_regtype('public.registration_target') IS NULL THEN            -- D-EE-7: um alvo ou o outro
    CREATE TYPE public.registration_target AS ENUM ('class', 'event');
  END IF;
  IF to_regtype('public.registration_status') IS NULL THEN            -- INS-15
    CREATE TYPE public.registration_status AS ENUM ('pending_payment', 'confirmed', 'expired', 'cancelled');
  END IF;
  IF to_regtype('public.registration_channel') IS NULL THEN           -- quem preencheu
    CREATE TYPE public.registration_channel AS ENUM (
      'self',      -- "Para mim", com login
      'other',     -- "Para outra pessoa", com login
      'public',    -- a página pública, sem login
      'staff');    -- o gestor ou o professor (INS-28)
  END IF;
  IF to_regtype('public.registration_enrollment_step') IS NULL THEN   -- ESC-39
    CREATE TYPE public.registration_enrollment_step AS ENUM (
      'awaiting_approval',   -- Aguardando aprovação
      'pending',             -- Matrícula pendente (com o motivo)
      'enrolled');           -- Matriculado(a)
  END IF;
  IF to_regtype('public.class_enrollment_mode') IS NULL THEN          -- ESC-38
    CREATE TYPE public.class_enrollment_mode AS ENUM ('automatic', 'approval');
  END IF;
  IF to_regtype('public.payment_method') IS NULL THEN                 -- INS-01
    CREATE TYPE public.payment_method AS ENUM ('pix', 'credit_card');
  END IF;
  IF to_regtype('public.payment_fee_mode') IS NULL THEN               -- D-EE-10
    CREATE TYPE public.payment_fee_mode AS ENUM (
      'add',       -- Somada ao valor
      'absorb');   -- Por conta da igreja
  END IF;
  IF to_regtype('public.receipt_method') IS NULL THEN                 -- INS-19
    CREATE TYPE public.receipt_method AS ENUM ('free', 'exempt', 'pix', 'credit_card');
  END IF;
END;
$$;
