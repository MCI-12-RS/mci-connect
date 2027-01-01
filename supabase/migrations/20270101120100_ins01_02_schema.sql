-- INS.01 (migration 2 de 10) — Eventos e inscrições: tabelas. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (EVT-03, INS-01, INS-04, INS-12, INS-14, INS-15, INS-19, ESC-38 a ESC-40; DT-EE-01,
-- DT-EE-03, DT-EE-04, DT-EE-05, DT-EE-07, DT-EE-21, DT-EE-22).
--
-- Conteúdo:
--   0. Pré-requisitos.
--   1. schools.receipt_prefix e schools.image_path.
--   2. church_events, registration_settings, registration_prices, registrations e receipts.
--   3. private.receipt_counters (a sequência por prefixo e ano) e private.registration_sessions (a
--      credencial da página pública, só o hash).
--   4. A autoria do E2.05 em church_events e registrations.
--   5. Os tipos de limite novos na private.sign_in_throttle, separados dos do login.
--   6. Acesso: RLS ligado sem políticas e nenhum privilégio para PUBLIC, anon e authenticated.
--
-- Uma turma ou um evento, nunca os dois: registration_settings e registrations têm class_id e event_id, e
-- exatamente um está preenchido. Turma sem linha em registration_settings nunca recebeu inscrições.
--
-- PAGAMENTO (fase seguinte): registrations ganha payment_id (FK única, nula na gratuita) e exemption_id. A
-- inscrição é que aponta para o pagamento; nenhuma tabela de pagamento citará inscrição, turma ou evento.
--
-- Pode rodar de novo sem erro.

-- schools já está em uso: não fica na fila por uma transação longa, segurando as leituras atrás.
SET lock_timeout = '5s';

-- ===========================================================================
-- 0. Pré-requisitos
-- ===========================================================================
DO $$
BEGIN
  IF to_regclass('public.school_enrollments') IS NULL                                        -- ESC.01
     OR to_regprocedure('private.consolidation_active_enrollments(uuid)') IS NULL            -- CON.01
     OR to_regclass('private.sign_in_throttle') IS NULL                                      -- E1.04
     OR to_regtype('public.registration_target') IS NULL THEN                                -- migration 1
    RAISE EXCEPTION 'INS.01 (migration 2) depende do E1.04, do ESC.01, do CON.01 e da migration 1.';
  END IF;
END;
$$;

-- ===========================================================================
-- 1. Escolas: prefixo do comprovante e imagem (INS-19, ESC-40)
-- ===========================================================================
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS receipt_prefix text,
  ADD COLUMN IF NOT EXISTS image_path     text;
ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_receipt_prefix_check;
ALTER TABLE public.schools ADD CONSTRAINT schools_receipt_prefix_check CHECK (receipt_prefix ~ '^[A-Z0-9]{2,5}$');
ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_image_path_check;
ALTER TABLE public.schools ADD CONSTRAINT schools_image_path_check
  CHECK (image_path ~ '^[a-z0-9][a-zA-Z0-9/_.-]{0,199}$' AND image_path !~ '\.\.');

-- ===========================================================================
-- 2. Tabelas
-- ===========================================================================
-- Evento (EVT-03): uma ocorrência só.
CREATE TABLE IF NOT EXISTS public.church_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title          text NOT NULL CHECK (title = btrim(title) AND title <> '' AND char_length(title) <= 120),
  description    text NOT NULL CHECK (description = btrim(description) AND description <> ''
                                      AND char_length(description) <= 5000),
  starts_at      timestamptz NOT NULL CHECK (isfinite(starts_at)),
  ends_at        timestamptz CHECK (isfinite(ends_at)),
  location       text CHECK (location = btrim(location) AND location <> '' AND char_length(location) <= 200),
  image_path     text CHECK (image_path ~ '^[a-z0-9][a-zA-Z0-9/_.-]{0,199}$' AND image_path !~ '\.\.'),
  receipt_prefix text CHECK (receipt_prefix ~ '^[A-Z0-9]{2,5}$'),       -- nulo = INS
  cancelled_at   timestamptz,
  cancelled_by   uuid REFERENCES public.members (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz,
  deleted_at     timestamptz,
  deleted_by     uuid REFERENCES public.members (id),
  CONSTRAINT church_events_period_check CHECK (ends_at >= starts_at),
  CONSTRAINT church_events_cancelled_check CHECK (cancelled_by IS NULL OR cancelled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS church_events_starts_idx ON public.church_events (starts_at, id) WHERE deleted_at IS NULL;

-- A configuração da inscrição (INS-01, ESC-38), a mesma para a turma e o evento.
CREATE TABLE IF NOT EXISTS public.registration_settings (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id           uuid UNIQUE REFERENCES public.school_classes (id) ON DELETE CASCADE,
  event_id           uuid UNIQUE REFERENCES public.church_events (id) ON DELETE CASCADE,
  is_open            boolean NOT NULL DEFAULT true,                     -- o interruptor da turma
  enrollment_mode    public.class_enrollment_mode,                      -- só turma
  gender             text CHECK (gender IN ('M', 'F')),                 -- nulo = Todos
  min_age            integer CHECK (min_age BETWEEN 0 AND 120),
  max_age            integer CHECK (max_age BETWEEN 0 AND 120),
  accepts_guests     boolean NOT NULL DEFAULT false,
  capacity           integer CHECK (capacity BETWEEN 1 AND 100000),     -- nulo = sem limite
  deadline           date CHECK (isfinite(deadline)),                   -- nulo = o início do evento ou das aulas
  methods            public.payment_method[] NOT NULL DEFAULT '{}',
  max_installments   integer CHECK (max_installments BETWEEN 1 AND 12),
  installments_above numeric(7,2) CHECK (installments_above >= 0),
  fee_mode           public.payment_fee_mode,
  CONSTRAINT registration_settings_target_check CHECK (num_nonnulls(class_id, event_id) = 1),
  CONSTRAINT registration_settings_class_check CHECK ((class_id IS NOT NULL) = (enrollment_mode IS NOT NULL)),
  CONSTRAINT registration_settings_event_open_check CHECK (event_id IS NULL OR is_open),
  CONSTRAINT registration_settings_age_check CHECK (max_age >= min_age),
  CONSTRAINT registration_settings_installments_check CHECK (
        (max_installments IS NOT NULL) = ('credit_card' = ANY (methods))
    AND (installments_above IS NOT NULL) = coalesce(max_installments > 1, false)),
  CONSTRAINT registration_settings_fee_check CHECK ((fee_mode IS NOT NULL) = (cardinality(methods) > 0))
);

-- Os valores por data (INS-04). A ordem e as datas são conferidas pela RPC (registration_prices_problem).
CREATE TABLE IF NOT EXISTS public.registration_prices (
  settings_id uuid NOT NULL REFERENCES public.registration_settings (id) ON DELETE CASCADE,
  position    integer NOT NULL CHECK (position BETWEEN 1 AND 10),
  amount      numeric(7,2) NOT NULL CHECK (amount >= 0),
  until       date CHECK (isfinite(until)),                             -- nulo só no último: vale até o prazo
  PRIMARY KEY (settings_id, position)
);
CREATE UNIQUE INDEX IF NOT EXISTS registration_prices_until_key
  ON public.registration_prices (settings_id, until) NULLS NOT DISTINCT;

-- A inscrição (INS-14, INS-15, INS-22). Aponta sempre para um cadastro (D-EE-24).
CREATE TABLE IF NOT EXISTS public.registrations (
  id              uuid PRIMARY KEY,                                     -- gerado por quem envia: o reenvio não duplica
  class_id        uuid REFERENCES public.school_classes (id),
  event_id        uuid REFERENCES public.church_events (id),
  member_id       uuid NOT NULL REFERENCES public.members (id),
  channel         public.registration_channel NOT NULL,
  registered_by   uuid REFERENCES public.members (id),                  -- nulo só na página pública
  informed_name   text CHECK (informed_name = btrim(informed_name) AND informed_name <> ''
                              AND char_length(informed_name) <= 200),
  status          public.registration_status NOT NULL DEFAULT 'pending_payment',
  amount          numeric(7,2) NOT NULL CHECK (amount >= 0),            -- congelado na criação (INS-05)
  expires_at      timestamptz,
  enrollment_step public.registration_enrollment_step,                  -- só na turma, depois de confirmada
  step_reason     text CHECK (char_length(step_reason) <= 1000),
  enrollment_id   uuid,
  ministry_g12_id uuid REFERENCES public.members (id),                  -- informado; não define o líder (INS-11)
  declared_guest  boolean NOT NULL DEFAULT false,                       -- "Convidado (sem ministério)"
  cell_id         uuid REFERENCES public.cells (id),                    -- "Célula informada" (INS-12)
  consent_version text CHECK (consent_version ~ '^[a-z0-9][a-z0-9._-]{0,39}$'),
  consent_at      timestamptz,
  confirmed_at    timestamptz,
  cancelled_at    timestamptz,
  cancelled_by    uuid REFERENCES public.members (id),
  cancel_reason   text CHECK (cancel_reason = btrim(cancel_reason) AND cancel_reason <> ''
                              AND char_length(cancel_reason) <= 500),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz,
  deleted_at      timestamptz,
  deleted_by      uuid REFERENCES public.members (id),
  CONSTRAINT registrations_target_check CHECK (num_nonnulls(class_id, event_id) = 1),
  CONSTRAINT registrations_channel_check CHECK (
        (channel = 'public') = (registered_by IS NULL)
    AND (channel <> 'self' OR registered_by = member_id)),
  CONSTRAINT registrations_pending_check CHECK (status <> 'pending_payment' OR expires_at IS NOT NULL),
  CONSTRAINT registrations_confirmed_check CHECK (status <> 'confirmed' OR confirmed_at IS NOT NULL),
  CONSTRAINT registrations_cancelled_check CHECK (
        (status = 'cancelled') = (cancelled_at IS NOT NULL)
    AND (status = 'cancelled' OR (cancelled_by IS NULL AND cancel_reason IS NULL))),
  CONSTRAINT registrations_step_check CHECK (
        (enrollment_step IS NOT NULL) = (status = 'confirmed' AND class_id IS NOT NULL)
    AND (enrollment_step IS DISTINCT FROM 'enrolled' OR enrollment_id IS NOT NULL)
    AND (step_reason IS NOT NULL) = coalesce(enrollment_step = 'pending', false)),
  CONSTRAINT registrations_informed_check CHECK (
        (cell_id IS NULL OR ministry_g12_id IS NOT NULL)
    AND NOT (declared_guest AND ministry_g12_id IS NOT NULL)),
  CONSTRAINT registrations_consent_check CHECK (
        (consent_version IS NULL) = (consent_at IS NULL)
    AND (channel <> 'public' OR consent_at IS NOT NULL)),
  -- A matrícula é da mesma turma.
  CONSTRAINT registrations_enrollment_fkey
    FOREIGN KEY (enrollment_id, class_id) REFERENCES public.school_enrollments (id, class_id)
);
-- INS-14: uma ativa por pessoa e alvo. A vencida que o agendador ainda não marcou é expirada antes de gravar outra.
CREATE UNIQUE INDEX IF NOT EXISTS registrations_class_member_key
  ON public.registrations (class_id, member_id)
  WHERE class_id IS NOT NULL AND status IN ('pending_payment', 'confirmed') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS registrations_event_member_key
  ON public.registrations (event_id, member_id)
  WHERE event_id IS NOT NULL AND status IN ('pending_payment', 'confirmed') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS registrations_class_idx
  ON public.registrations (class_id, status, created_at DESC, id) WHERE class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_event_idx
  ON public.registrations (event_id, status, created_at DESC, id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_member_idx ON public.registrations (member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS registrations_registered_by_idx
  ON public.registrations (registered_by, created_at DESC) WHERE registered_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_expires_idx
  ON public.registrations (expires_at) WHERE status = 'pending_payment';
CREATE UNIQUE INDEX IF NOT EXISTS registrations_enrollment_key
  ON public.registrations (enrollment_id) WHERE enrollment_id IS NOT NULL;

-- O comprovante (INS-19): um por inscrição confirmada, nunca apagado nem alterado.
CREATE TABLE IF NOT EXISTS public.receipts (
  registration_id uuid PRIMARY KEY REFERENCES public.registrations (id),
  number          text NOT NULL UNIQUE CHECK (number ~ '^[A-Z0-9]{2,5}-\d{4}-\d{6,}$'),
  amount          numeric(9,2) NOT NULL CHECK (amount >= 0),
  method          public.receipt_method NOT NULL,
  issued_at       timestamptz NOT NULL DEFAULT now()
);

-- ===========================================================================
-- 3. Sequência dos comprovantes e credencial da página pública
-- ===========================================================================
CREATE TABLE IF NOT EXISTS private.receipt_counters (
  prefix      text NOT NULL CHECK (prefix ~ '^[A-Z0-9]{2,5}$'),
  year        integer NOT NULL CHECK (year BETWEEN 2000 AND 9999),
  last_number bigint NOT NULL CHECK (last_number > 0),
  PRIMARY KEY (prefix, year)
);

-- DT-EE-22: só o hash da credencial. person_key é o HMAC do CPF com a data de nascimento informados;
-- member_id, só quando os dois conferem com um cadastro (ou depois do envio).
CREATE TABLE IF NOT EXISTS private.registration_sessions (
  token_hash bytea PRIMARY KEY,
  class_id   uuid REFERENCES public.school_classes (id) ON DELETE CASCADE,
  event_id   uuid REFERENCES public.church_events (id) ON DELETE CASCADE,
  person_key bytea NOT NULL,
  member_id  uuid REFERENCES public.members (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT registration_sessions_target_check CHECK (num_nonnulls(class_id, event_id) = 1)
);
CREATE INDEX IF NOT EXISTS registration_sessions_expires_idx ON private.registration_sessions (expires_at);

-- ===========================================================================
-- 4. Autoria (E2.05; DT-EE-31): o mesmo bloco das tabelas de Escolas
-- ===========================================================================
DO $$
DECLARE
  _t text;
  _c record;
BEGIN
  FOREACH _t IN ARRAY ARRAY['church_events', 'registrations'] LOOP
    EXECUTE format($f$
      ALTER TABLE public.%1$I
        ADD COLUMN IF NOT EXISTS created_by        uuid,
        ADD COLUMN IF NOT EXISTS created_by_kind   public.author_kind NOT NULL DEFAULT 'system',
        ADD COLUMN IF NOT EXISTS created_by_legacy text,
        ADD COLUMN IF NOT EXISTS updated_by        uuid,
        ADD COLUMN IF NOT EXISTS updated_by_kind   public.author_kind,
        ADD COLUMN IF NOT EXISTS updated_by_legacy text,
        ADD COLUMN IF NOT EXISTS deleted_by_kind   public.author_kind,
        ADD COLUMN IF NOT EXISTS deleted_by_legacy text
    $f$, _t);
    FOR _c IN
      SELECT * FROM (VALUES
        ('_created_by_fkey', 'FOREIGN KEY (created_by) REFERENCES public.members (id)'),
        ('_updated_by_fkey', 'FOREIGN KEY (updated_by) REFERENCES public.members (id)'),
        ('_created_authorship_check', $c$CHECK (
              (created_by_kind = 'member') = (created_by IS NOT NULL)
          AND (created_by_kind = 'legacy') = (created_by_legacy IS NOT NULL))$c$),
        ('_updated_authorship_check', $c$CHECK (
              (updated_at IS NULL) = (updated_by_kind IS NULL)
          AND coalesce(updated_by_kind = 'member', false) = (updated_by IS NOT NULL)
          AND coalesce(updated_by_kind = 'legacy', false) = (updated_by_legacy IS NOT NULL))$c$),
        ('_deleted_authorship_check', $c$CHECK (
              (deleted_at IS NOT NULL OR (deleted_by IS NULL AND deleted_by_kind IS NULL AND deleted_by_legacy IS NULL))
          AND (deleted_by_kind IS NULL OR (deleted_by_kind = 'member') = (deleted_by IS NOT NULL))
          AND (deleted_by_kind IS NULL OR (deleted_by_kind = 'legacy') = (deleted_by_legacy IS NOT NULL))
          AND (deleted_by_legacy IS NULL OR deleted_by_kind = 'legacy'))$c$),
        ('_legacy_names_check', $c$CHECK (
              nullif(btrim(created_by_legacy), '') IS NOT DISTINCT FROM created_by_legacy
          AND nullif(btrim(updated_by_legacy), '') IS NOT DISTINCT FROM updated_by_legacy
          AND nullif(btrim(deleted_by_legacy), '') IS NOT DISTINCT FROM deleted_by_legacy)$c$)
      ) v (suffix, def)
    LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = format('public.%I', _t)::regclass
                                                   AND conname = _t || _c.suffix) THEN
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', _t, _t || _c.suffix, _c.def);
      END IF;
    END LOOP;
    EXECUTE format('COMMENT ON COLUMN public.%I.updated_at IS %L', _t,
      'E2.05 (DT-02): a última alteração de dados, definida só pelo carimbo zz_stamp_authorship. Nula: só o cadastro.');
  END LOOP;
END;
$$;

-- ===========================================================================
-- 5. Limites da inscrição (DT-EE-18, DT-EE-21)
-- ===========================================================================
-- Nenhum deles conta no login, nem o login conta neles:
--   registration_cpf        erros do mesmo CPF na página pública
--   registration_lookup     identificações sem cadastro correspondente, por origem
--   registration_origin     erros no envio, por origem
--   registration_cpf_check  consultas de CPF em "Outra pessoa", por quem consulta
--   registration_submit     envios recusados de uma pessoa informada por CPF, por quem envia
ALTER TABLE private.sign_in_throttle DROP CONSTRAINT IF EXISTS sign_in_throttle_kind_check;
ALTER TABLE private.sign_in_throttle ADD CONSTRAINT sign_in_throttle_kind_check CHECK (kind IN
  ('identifier', 'origin', 'password_change', 'password_reset',
   'registration_cpf', 'registration_lookup', 'registration_origin', 'registration_cpf_check',
   'registration_submit'));

-- ===========================================================================
-- 6. Acesso (DT-EE-01)
-- ===========================================================================
DO $$
DECLARE
  _t text;
BEGIN
  FOREACH _t IN ARRAY ARRAY['public.church_events', 'public.registration_settings', 'public.registration_prices',
                            'public.registrations', 'public.receipts', 'private.receipt_counters',
                            'private.registration_sessions'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', _t);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', _t);
  END LOOP;
  REVOKE ALL ON TABLE private.receipt_counters, private.registration_sessions FROM service_role;
END;
$$;

RESET lock_timeout;
