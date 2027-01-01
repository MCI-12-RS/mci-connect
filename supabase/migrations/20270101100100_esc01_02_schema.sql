-- ESC.01 (migration 2 de 6) — Escolas: tabelas. Ver docs/specs/escolas-e-eventos.md no repositório
-- apps-mci (ESC-01 a ESC-37, GER-06; DT-EE-01, DT-EE-02, DT-EE-31).
--
-- Conteúdo:
--   0. Pré-requisitos (E2.01, E2.03, E2.05, E2.08 e a migration 1).
--   1. As nove tabelas, com a integridade entre elas por FKs compostas.
--   2. O bloco de autoria do E2.05 nas quatro com exclusão lógica (schools, school_classes,
--      school_enrollments e member_certifications). updated_at é nulo e sem padrão: só o carimbo o
--      define (os triggers entram na migration 3, com a lista de campos).
--   3. Acesso (DT-EE-01): RLS ligado sem políticas e nenhum privilégio para PUBLIC, anon e
--      authenticated. A leitura é pelas views (migration 4) e a escrita, pelas RPCs (migration 5).
--
-- school_lessons, school_prerequisites, school_class_teachers, school_class_lessons e
-- school_attendance são configuração ou ligação: não têm exclusão lógica e somem com o pai. As FKs
-- para members são NO ACTION, como as do E2.01.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 0. Pré-requisitos
-- ===========================================================================
DO $$
BEGIN
  IF to_regprocedure('public._del_raise(text, text, jsonb)') IS NULL                       -- E2.01
     OR to_regprocedure('private.assert_gate()') IS NULL                                   -- E2.03
     OR to_regprocedure('private.stamp_authorship()') IS NULL                              -- E2.05
     OR to_regprocedure('public.cell_weekdays()') IS NULL                                  -- E2.08
     OR to_regtype('public.person_option_purpose') IS NULL                                 -- migration 1
     OR NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.permission_action'::regtype
                                            AND enumlabel = 'manage_schools') THEN
    RAISE EXCEPTION 'ESC.01 (migration 2) depende do E2.01, do E2.03, do E2.05, do E2.08 e da migration 1.';
  END IF;
END;
$$;

-- ===========================================================================
-- 1. Tabelas
-- ===========================================================================
-- Escola (ESC-01, ESC-02, ESC-05, ESC-37).
CREATE TABLE IF NOT EXISTS public.schools (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL CHECK (name = btrim(name) AND name <> '' AND char_length(name) <= 120),
  description     text CHECK (description = btrim(description) AND description <> '' AND char_length(description) <= 2000),
  primary_color   text CHECK (primary_color ~ '^#[0-9a-f]{6}$'),      -- nulo = a cor padrão do app
  secondary_color text CHECK (secondary_color ~ '^#[0-9a-f]{6}$'),
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz,
  deleted_at      timestamptz,
  deleted_by      uuid REFERENCES public.members (id)
);
-- ESC-02: maiúsculas e acentos ignorados; as pontas, pelo CHECK.
CREATE UNIQUE INDEX IF NOT EXISTS schools_name_key
  ON public.schools (public.search_normalize(name)) WHERE deleted_at IS NULL;

-- Aulas da escola: o modelo que a turma copia (ESC-03).
CREATE TABLE IF NOT EXISTS public.school_lessons (
  school_id uuid NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  position  integer NOT NULL CHECK (position BETWEEN 1 AND 100),
  title     text CHECK (title = btrim(title) AND title <> '' AND char_length(title) <= 200),
  PRIMARY KEY (school_id, position)
);

-- Pré-requisitos (ESC-04). O ciclo indireto é barrado na save_school, sob uma trava única.
CREATE TABLE IF NOT EXISTS public.school_prerequisites (
  school_id          uuid NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  required_school_id uuid NOT NULL REFERENCES public.schools (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, required_school_id),
  CONSTRAINT school_prerequisites_not_self CHECK (school_id <> required_school_id)
);
CREATE INDEX IF NOT EXISTS school_prerequisites_required_idx ON public.school_prerequisites (required_school_id);

-- Turma (ESC-06 a ESC-10, ESC-36).
CREATE TABLE IF NOT EXISTS public.school_classes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    uuid NOT NULL REFERENCES public.schools (id),
  name         text NOT NULL CHECK (name = btrim(name) AND name <> '' AND char_length(name) <= 60),
  start_date   date NOT NULL,
  end_date     date NOT NULL,
  meeting_day  text CHECK (meeting_day = ANY (public.cell_weekdays())),
  meeting_time time CHECK (public.is_valid_meeting_time(meeting_time)),
  location     text CHECK (location = btrim(location) AND location <> '' AND char_length(location) <= 200),
  materials    text CHECK (materials = btrim(materials) AND materials <> '' AND char_length(materials) <= 5000),
  closed_at    timestamptz,
  closed_by    uuid REFERENCES public.members (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz,
  deleted_at   timestamptz,
  deleted_by   uuid REFERENCES public.members (id),
  CONSTRAINT school_classes_period_check CHECK (end_date >= start_date AND isfinite(start_date) AND isfinite(end_date)),
  CONSTRAINT school_classes_closed_check CHECK (closed_by IS NULL OR closed_at IS NOT NULL),
  CONSTRAINT school_classes_id_school_key UNIQUE (id, school_id)      -- alvo da FK composta das matrículas
);
CREATE UNIQUE INDEX IF NOT EXISTS school_classes_name_key             -- ESC-06
  ON public.school_classes (school_id, public.search_normalize(name)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS school_classes_start_idx
  ON public.school_classes (start_date DESC, id) WHERE deleted_at IS NULL;

-- Professores (ESC-09). O professor excluído some pelas views, e a ligação fica (ESC-33).
CREATE TABLE IF NOT EXISTS public.school_class_teachers (
  class_id   uuid NOT NULL REFERENCES public.school_classes (id) ON DELETE CASCADE,
  member_id  uuid NOT NULL REFERENCES public.members (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, member_id)
);
CREATE INDEX IF NOT EXISTS school_class_teachers_member_idx ON public.school_class_teachers (member_id);

-- Aulas da turma: a cópia, com quantidade fixa (ESC-08).
CREATE TABLE IF NOT EXISTS public.school_class_lessons (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id    uuid NOT NULL REFERENCES public.school_classes (id) ON DELETE CASCADE,
  position    integer NOT NULL CHECK (position BETWEEN 1 AND 100),
  title       text CHECK (title = btrim(title) AND title <> '' AND char_length(title) <= 200),
  lesson_date date,
  CONSTRAINT school_class_lessons_position_key UNIQUE (class_id, position),
  CONSTRAINT school_class_lessons_id_class_key UNIQUE (id, class_id)  -- alvo da FK composta da presença
);

-- Matrícula (ESC-11, ESC-13, ESC-19, ESC-20).
CREATE TABLE IF NOT EXISTS public.school_enrollments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id          uuid NOT NULL,
  school_id         uuid NOT NULL,                                    -- cópia de school_classes.school_id
  member_id         uuid NOT NULL REFERENCES public.members (id),
  status            public.school_enrollment_status NOT NULL DEFAULT 'in_progress',
  status_reason     text CHECK (status_reason = btrim(status_reason) AND status_reason <> ''
                                AND char_length(status_reason) <= 500),
  status_changed_at timestamptz,
  status_changed_by uuid REFERENCES public.members (id),
  approved_on       date,                                             -- dia da aprovação em Brasília (ESC-23)
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz,
  deleted_at        timestamptz,
  deleted_by        uuid REFERENCES public.members (id),
  -- A escola copiada é sempre a da turma, e a turma que já teve matrícula não troca de escola: o
  -- UPDATE de school_classes.school_id falha aqui (ESC-08).
  CONSTRAINT school_enrollments_class_school_fkey
    FOREIGN KEY (class_id, school_id) REFERENCES public.school_classes (id, school_id),
  CONSTRAINT school_enrollments_approved_check CHECK ((status = 'approved') = (approved_on IS NOT NULL)),
  CONSTRAINT school_enrollments_id_class_key UNIQUE (id, class_id),              -- alvo da FK da presença
  CONSTRAINT school_enrollments_id_member_school_key UNIQUE (id, member_id, school_id)  -- alvo da FK da certificação
);
CREATE UNIQUE INDEX IF NOT EXISTS school_enrollments_class_member_key            -- ESC-11
  ON public.school_enrollments (class_id, member_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS school_enrollments_in_progress_key             -- ESC-13
  ON public.school_enrollments (member_id, school_id) WHERE status = 'in_progress' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS school_enrollments_member_idx                         -- ESC-26, "Minhas turmas"
  ON public.school_enrollments (member_id, school_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS school_enrollments_class_idx                          -- inclusive as removidas (ESC-08)
  ON public.school_enrollments (class_id);

-- Presença (ESC-14, ESC-18). Sem linha, "Não lançada". Some com a matrícula.
CREATE TABLE IF NOT EXISTS public.school_attendance (
  enrollment_id   uuid NOT NULL,
  class_lesson_id uuid NOT NULL,
  class_id        uuid NOT NULL,
  status          public.school_attendance_status NOT NULL,
  justification   text CHECK (status = 'absent' AND justification = btrim(justification) AND justification <> ''
                              AND char_length(justification) <= 500 OR justification IS NULL),
  recorded_at     timestamptz NOT NULL DEFAULT now(),
  recorded_by     uuid REFERENCES public.members (id),
  PRIMARY KEY (enrollment_id, class_lesson_id),
  CONSTRAINT school_attendance_enrollment_fkey
    FOREIGN KEY (enrollment_id, class_id) REFERENCES public.school_enrollments (id, class_id),
  CONSTRAINT school_attendance_lesson_fkey
    FOREIGN KEY (class_lesson_id, class_id) REFERENCES public.school_class_lessons (id, class_id)
);
CREATE INDEX IF NOT EXISTS school_attendance_lesson_idx ON public.school_attendance (class_lesson_id);

-- Certificação (ESC-23 a ESC-27). Quem concedeu é o created_by da autoria.
CREATE TABLE IF NOT EXISTS public.member_certifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id     uuid NOT NULL REFERENCES public.members (id),
  school_id     uuid NOT NULL REFERENCES public.schools (id),
  source        public.certification_source NOT NULL,
  enrollment_id uuid,
  completed_on  date NOT NULL CHECK (completed_on >= DATE '1900-01-01' AND isfinite(completed_on)),
  notes         text CHECK (source = 'manual' AND notes = btrim(notes) AND notes <> ''
                            AND char_length(notes) <= 1000 OR notes IS NULL),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz,
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.members (id),
  CONSTRAINT member_certifications_source_check CHECK ((source = 'enrollment') = (enrollment_id IS NOT NULL)),
  CONSTRAINT member_certifications_enrollment_fkey                    -- do mesmo membro e da mesma escola
    FOREIGN KEY (enrollment_id, member_id, school_id) REFERENCES public.school_enrollments (id, member_id, school_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS member_certifications_member_school_key         -- ESC-24
  ON public.member_certifications (member_id, school_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS member_certifications_school_idx
  ON public.member_certifications (school_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS member_certifications_enrollment_idx
  ON public.member_certifications (enrollment_id) WHERE enrollment_id IS NOT NULL;

-- ===========================================================================
-- 2. Autoria (E2.05, DT-01; DT-EE-31): o mesmo bloco, com os mesmos CHECKs
-- ===========================================================================
DO $$
DECLARE
  _t text;
  _c record;
BEGIN
  FOREACH _t IN ARRAY ARRAY['schools', 'school_classes', 'school_enrollments', 'member_certifications'] LOOP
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
-- 3. Acesso (DT-EE-01)
-- ===========================================================================
-- O REVOKE é obrigatório: o privilégio padrão do schema public dá tudo, inclusive TRUNCATE (que
-- ignora o RLS), a anon e authenticated em toda tabela nova.
DO $$
DECLARE
  _t text;
BEGIN
  FOREACH _t IN ARRAY ARRAY['schools', 'school_lessons', 'school_prerequisites', 'school_classes',
                            'school_class_teachers', 'school_class_lessons', 'school_enrollments',
                            'school_attendance', 'member_certifications'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', _t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', _t);
  END LOOP;
END;
$$;
