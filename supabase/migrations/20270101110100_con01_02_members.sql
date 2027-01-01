-- CON.01 (migration 2 de 5) — Em Consolidação: a marca e a origem no cadastro, e o que as protege. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-05, GER-07, GER-08, INS-21; DT-EE-09,
-- DT-EE-10, DT-EE-11).
--
-- Conteúdo:
--   1. members.in_consolidation, registration_source e registration_source_id; o backfill da origem (com
--      legacy_id, Sistema antigo; os demais, Cadastro manual); os CHECKs, o índice e o SELECT por coluna.
--   2. O trigger zw_keep_registration_source: pela API, ninguém liga nem desliga a marca e ninguém
--      escolhe a origem; por nenhum caminho a origem muda ou a marca volta.
--   3. private.registration_source_label(): o nome da turma de origem, para as views e a lista.
--   4. As recusas person_in_consolidation: quem tem a marca não vira líder, cônjuge, pessoa de célula nem
--      participante de relatório, e "Novo membro" com o CPF, o celular ou o e-mail dessa pessoa orienta a
--      concluir a consolidação.
--   5. Auditoria: in_consolidation na lista única de campos, os textos e os triggers de members.
--
-- Quem tem a marca: sem conta, função, líder nem cônjuge, não é pastor e está ativo
-- (members_consolidation_check). Por isso não é âncora, ascendente nem descendente em nenhum escopo.
--
-- As funções da seção 4 e a private.audit_text partem da última definição (E2.01, E2.04, E2.05 e ESC.01);
-- só mudam os trechos marcados com CON.01.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Colunas, backfill, CHECKs, índice e privilégios (DT-EE-10)
-- ===========================================================================
-- Não fica na fila por uma transação longa, segurando as leituras de members atrás: falha em 5 s, e basta
-- rodar de novo.
SET lock_timeout = '5s';
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS in_consolidation boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS registration_source public.member_registration_source NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS registration_source_id uuid;

COMMENT ON COLUMN public.members.in_consolidation IS
  'CON.01 (INS-21): cadastrado por uma inscrição e ainda não é membro. Só conclude_consolidation desliga, e não volta.';
COMMENT ON COLUMN public.members.registration_source IS
  'CON.01 (GER-08): a origem do cadastro. Gravada só pelo banco, na criação, e nunca muda.';
COMMENT ON COLUMN public.members.registration_source_id IS
  'CON.01 (GER-08): o id da turma ou do evento de origem, sem FK de propósito. Vazio nas outras origens.';

-- Antes do trigger da seção 2. Rodando de novo, não há linha a mudar.
UPDATE public.members
   SET registration_source = 'legacy_import'
 WHERE legacy_id IS NOT NULL
   AND registration_source = 'manual';

ALTER TABLE public.members DROP CONSTRAINT IF EXISTS members_source_check;
ALTER TABLE public.members ADD CONSTRAINT members_source_check CHECK (
  (registration_source IN ('class_registration', 'event_registration')) = (registration_source_id IS NOT NULL));

ALTER TABLE public.members DROP CONSTRAINT IF EXISTS members_consolidation_check;
ALTER TABLE public.members ADD CONSTRAINT members_consolidation_check CHECK (
  NOT in_consolidation
  OR (    leader_id IS NULL AND spouse_id IS NULL AND auth_user_id IS NULL AND role_id IS NULL
      AND is_pastor IS FALSE AND has_leadership IS FALSE AND is_active IS TRUE));

-- A lista "Em Consolidação", na ordem dela.
CREATE INDEX IF NOT EXISTS members_in_consolidation_idx
  ON public.members (created_at DESC NULLS LAST, id) WHERE in_consolidation AND deleted_at IS NULL;

-- Nenhuma das três é sensível (E1.08, SELECT por coluna). A política de SELECT não mostra quem tem a marca.
GRANT SELECT (in_consolidation, registration_source, registration_source_id) ON public.members TO authenticated;

-- ===========================================================================
-- 2. A marca e a origem protegidas (GER-07, GER-08)
-- ===========================================================================
-- INVOKER: current_user diz quem grava. As RPCs definer gravam como postgres; a API, como authenticated
-- ou service_role.
CREATE OR REPLACE FUNCTION public.keep_registration_source()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _owner constant boolean := current_user IN ('postgres', 'supabase_admin');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT _owner THEN
      IF NEW.in_consolidation THEN
        RAISE EXCEPTION 'Não é permitido marcar um cadastro como Em Consolidação.' USING ERRCODE = '42501';
      END IF;
      NEW.registration_source := 'manual';
      NEW.registration_source_id := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT _owner
     AND (   NEW.in_consolidation IS DISTINCT FROM OLD.in_consolidation
          OR NEW.registration_source IS DISTINCT FROM OLD.registration_source
          OR NEW.registration_source_id IS DISTINCT FROM OLD.registration_source_id) THEN
    RAISE EXCEPTION 'Não é permitido alterar a consolidação nem a origem do cadastro.' USING ERRCODE = '42501';
  END IF;
  IF NEW.in_consolidation AND NOT OLD.in_consolidation THEN                     -- GER-07: a marca não volta
    RAISE EXCEPTION 'Quem já é membro não volta para a consolidação.' USING ERRCODE = '42501';
  END IF;
  NEW.registration_source := OLD.registration_source;
  NEW.registration_source_id := OLD.registration_source_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_registration_source() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zw_keep_registration_source ON public.members;
CREATE TRIGGER zw_keep_registration_source
  BEFORE INSERT OR UPDATE OF in_consolidation, registration_source, registration_source_id ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.keep_registration_source();

-- ===========================================================================
-- 3. O nome da origem (GER-08)
-- ===========================================================================
-- "Universidade da Vida · 2027.1"; nulo se a turma foi excluída ou nas origens sem nome. Chamada pela
-- members_view: precisa de EXECUTE para quem a lê, mas o schema private não tem USAGE. A inscrição em
-- evento ganha o ramo dela com a tabela de eventos.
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
         END
$$;
REVOKE ALL ON FUNCTION private.registration_source_label(public.member_registration_source, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.registration_source_label(public.member_registration_source, uuid) TO authenticated, service_role;

-- ===========================================================================
-- 4. person_in_consolidation (GER-07, INS-21; DT-EE-11)
-- ===========================================================================
-- Dos valores, os que já são de alguém em consolidação. Mesmo vocabulário e mesma comparação da
-- _member_values_in_use, que o trigger chama antes, já com as travas por valor.
CREATE OR REPLACE FUNCTION private.consolidation_values_in_use(_email text, _mobile text, _cpf text)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public.members o
                       WHERE o.deleted_at IS NULL AND o.in_consolidation
                         AND public.normalize_email(o.email) = public.normalize_email(_email)) THEN 'email' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.members o
                       WHERE o.deleted_at IS NULL AND o.in_consolidation
                         AND public.mobile_match_key(o.mobile_whatsapp) = public.mobile_match_key(_mobile)) THEN 'mobile' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.members o
                       WHERE o.deleted_at IS NULL AND o.in_consolidation
                         AND public.normalize_digits(o.cpf) = public.normalize_digits(_cpf)) THEN 'cpf' END
  ], NULL)
$$;
REVOKE ALL ON FUNCTION private.consolidation_values_in_use(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_member_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _fields text[] := ARRAY[]::text[];
  _ids uuid[] := ARRAY[]::uuid[];
  _all boolean;
  _id uuid;
  _i int;
BEGIN
  -- Linha excluída (ou sendo excluída): nada a conferir.
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Na criação e na restauração, confere todas as pessoas; na edição, só as
  -- que mudaram.
  IF TG_OP = 'INSERT' THEN
    _all := true;
  ELSE
    _all := OLD.deleted_at IS NOT NULL;
  END IF;

  IF NEW.leader_id IS NOT NULL THEN
    IF _all OR NEW.leader_id IS DISTINCT FROM OLD.leader_id THEN
      _fields := _fields || 'leader_id'::text;
      _ids := _ids || NEW.leader_id;
    END IF;
  END IF;
  IF NEW.spouse_id IS NOT NULL THEN
    IF _all OR NEW.spouse_id IS DISTINCT FROM OLD.spouse_id THEN
      _fields := _fields || 'spouse_id'::text;
      _ids := _ids || NEW.spouse_id;
    END IF;
  END IF;

  -- Trava em ordem de id com FOR KEY SHARE, que conflita com o FOR UPDATE de
  -- delete_member (RN-20); depois confere na ordem dos campos.
  FOR _id IN SELECT DISTINCT x FROM unnest(_ids) AS x ORDER BY x LOOP
    PERFORM 1 FROM public.members m WHERE m.id = _id FOR KEY SHARE;
  END LOOP;

  FOR _i IN 1 .. coalesce(array_length(_ids, 1), 0) LOOP
    IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _ids[_i] AND m.deleted_at IS NOT NULL) THEN
      PERFORM public._del_raise('deleted_member_chosen',
        'Este membro foi excluído e não pode ser escolhido.',
        jsonb_build_object('field', _fields[_i], 'member_id', _ids[_i]));
    END IF;
    IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _ids[_i] AND m.in_consolidation) THEN        -- CON.01
      PERFORM public._del_raise('person_in_consolidation',
        'Esta pessoa está em consolidação e não pode ser escolhida.',
        jsonb_build_object('field', _fields[_i], 'member_id', _ids[_i]));
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_cell_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _fields text[] := ARRAY[]::text[];
  _ids uuid[] := ARRAY[]::uuid[];
  _all boolean;
  _id uuid;
  _i int;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    _all := true;
  ELSE
    _all := OLD.deleted_at IS NOT NULL;
  END IF;

  IF NEW.leader_id IS NOT NULL THEN
    IF _all OR NEW.leader_id IS DISTINCT FROM OLD.leader_id THEN
      _fields := _fields || 'leader_id'::text;
      _ids := _ids || NEW.leader_id;
    END IF;
  END IF;
  IF NEW.timothy_id IS NOT NULL THEN
    IF _all OR NEW.timothy_id IS DISTINCT FROM OLD.timothy_id THEN
      _fields := _fields || 'timothy_id'::text;
      _ids := _ids || NEW.timothy_id;
    END IF;
  END IF;
  IF NEW.host_id IS NOT NULL THEN
    IF _all OR NEW.host_id IS DISTINCT FROM OLD.host_id THEN
      _fields := _fields || 'host_id'::text;
      _ids := _ids || NEW.host_id;
    END IF;
  END IF;

  FOR _id IN SELECT DISTINCT x FROM unnest(_ids) AS x ORDER BY x LOOP
    PERFORM 1 FROM public.members m WHERE m.id = _id FOR KEY SHARE;
  END LOOP;

  FOR _i IN 1 .. coalesce(array_length(_ids, 1), 0) LOOP
    IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _ids[_i] AND m.deleted_at IS NOT NULL) THEN
      PERFORM public._del_raise('deleted_member_chosen',
        'Este membro foi excluído e não pode ser escolhido.',
        jsonb_build_object('field', _fields[_i], 'member_id', _ids[_i]));
    END IF;
    IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _ids[_i] AND m.in_consolidation) THEN        -- CON.01
      PERFORM public._del_raise('person_in_consolidation',
        'Esta pessoa está em consolidação e não pode ser escolhida.',
        jsonb_build_object('field', _fields[_i], 'member_id', _ids[_i]));
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_participant_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _report_id uuid;
  _member_id uuid;
  _report record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _report_id := NEW.report_id;
    _member_id := NEW.member_id;
    -- Par que já existe: o ON CONFLICT o descarta; nada a conferir.
    IF EXISTS (SELECT 1 FROM public.cell_report_participants p
                WHERE p.report_id = _report_id AND p.member_id = _member_id) THEN
      RETURN NEW;
    END IF;
  ELSE
    _report_id := OLD.report_id;
    _member_id := OLD.member_id;
  END IF;

  SELECT r.id, r.cell_id, r.deleted_at
    INTO _report
    FROM public.cell_reports r
   WHERE r.id = _report_id
   FOR NO KEY UPDATE;

  IF NOT FOUND OR _report.deleted_at IS NOT NULL THEN
    PERFORM public._del_raise('not_found_or_deleted',
      'Este relatório não existe ou já foi excluído.',
      jsonb_build_object('entity', 'cell_report'));
  END IF;

  PERFORM 1 FROM public.cells c WHERE c.id = _report.cell_id FOR KEY SHARE;
  IF EXISTS (SELECT 1 FROM public.cells c WHERE c.id = _report.cell_id AND c.deleted_at IS NOT NULL) THEN
    PERFORM public._del_raise('report_cell_deleted',
      'A célula deste relatório foi excluída. Restaure a célula para editar o relatório.',
      jsonb_build_object('cell_id', _report.cell_id));
  END IF;

  PERFORM 1 FROM public.members m WHERE m.id = _member_id FOR KEY SHARE;
  IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.deleted_at IS NOT NULL) THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public._del_raise('deleted_member_chosen',
        'Este membro foi excluído e não pode ser escolhido.',
        jsonb_build_object('field', 'member_id', 'member_id', _member_id));
    ELSE
      PERFORM public._del_raise('deleted_participant_removal',
        'Não é possível retirar um participante cujo cadastro foi excluído.',
        jsonb_build_object('member_id', _member_id));
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.members m WHERE m.id = _member_id AND m.in_consolidation) THEN        -- CON.01
      PERFORM public._del_raise('person_in_consolidation',
        'Esta pessoa está em consolidação e não pode ser escolhida.',
        jsonb_build_object('field', 'member_id', 'member_id', _member_id));
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_member_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ins constant boolean := TG_OP = 'INSERT';
  _restore boolean;
  _problem text;
  _email text;
  _mobile text;
  _cpf text;
  _fields text[];
  _marked text[];
BEGIN
  -- 0. Linha sendo excluída ou já excluída: só os CHECKs valem.
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  _restore := NOT _ins AND OLD.deleted_at IS NOT NULL;

  -- 1. RN-02 nome
  IF (_ins OR NEW.name IS DISTINCT FROM OLD.name)
     AND NOT coalesce(public.is_valid_person_name(NEW.name), false) THEN
    PERFORM public._del_raise('name_invalid', 'Informe o nome e o sobrenome.',
      '{"field": "name"}'::jsonb);
  END IF;

  -- 2. RN-03 sexo
  IF NEW.gender IS NULL OR NEW.gender NOT IN ('M', 'F') THEN
    PERFORM public._del_raise('gender_required', 'Informe o sexo.', '{"field": "gender"}'::jsonb);
  END IF;

  -- 3. RN-15 nascimento, pelo "hoje" de Brasília
  IF _ins OR NEW.birth_date IS DISTINCT FROM OLD.birth_date THEN
    _problem := public.birth_date_problem(NEW.birth_date, public.sp_today());
    IF _problem = 'birth_date_future' THEN
      PERFORM public._del_raise('birth_date_future', 'A data de nascimento não pode ser futura.',
        '{"field": "birth_date"}'::jsonb);
    ELSIF _problem = 'birth_date_too_old' THEN
      PERFORM public._del_raise('birth_date_too_old',
        'Confira a data de nascimento: a pessoa teria 100 anos ou mais.',
        '{"field": "birth_date"}'::jsonb);
    END IF;
  END IF;

  -- 4. RN-06 celular
  IF NEW.mobile_whatsapp IS NOT NULL
     AND (_ins OR NEW.mobile_whatsapp IS DISTINCT FROM OLD.mobile_whatsapp)
     AND public.normalize_mobile(NEW.mobile_whatsapp) IS NULL THEN
    PERFORM public._del_raise('mobile_invalid', 'Celular inválido. Informe o DDD e o número.',
      '{"field": "mobile_whatsapp"}'::jsonb);
  END IF;

  -- 5. RN-05, RN-04 e-mail: fictício antes de formato
  IF NEW.email IS NOT NULL AND (_ins OR NEW.email IS DISTINCT FROM OLD.email) THEN
    IF public.is_placeholder_email(NEW.email) THEN
      PERFORM public._del_raise('email_placeholder',
        'Este e-mail não pode ser usado. Informe um e-mail real ou deixe o campo em branco.',
        '{"field": "email"}'::jsonb);
    ELSIF NOT coalesce(public.is_valid_email(NEW.email), false) THEN
      PERFORM public._del_raise('email_invalid', 'E-mail inválido. Confira o endereço digitado.',
        '{"field": "email"}'::jsonb);
    END IF;
  END IF;

  -- 6. RN-07 CPF
  IF NEW.cpf IS NOT NULL
     AND (_ins OR NEW.cpf IS DISTINCT FROM OLD.cpf)
     AND NOT coalesce(public.is_valid_cpf(NEW.cpf), false) THEN
    PERFORM public._del_raise('cpf_invalid',
      'CPF inválido. Se a pessoa não tem CPF, deixe o campo em branco.',
      '{"field": "cpf"}'::jsonb);
  END IF;

  -- 7. RN-08 identificador: no cadastro novo e quando a edição tira o último.
  IF NOT public.member_has_login_identifier(NEW.email, NEW.mobile_whatsapp, NEW.cpf)
     AND (_ins OR public.member_has_login_identifier(OLD.email, OLD.mobile_whatsapp, OLD.cpf)) THEN
    PERFORM public._del_raise('identifier_required',
      'Informe o e-mail, o celular ou o CPF. A pessoa usa um deles para entrar no sistema.',
      '{"field": "identification", "fields": ["mobile_whatsapp", "email", "cpf"]}'::jsonb);
  END IF;

  -- 8. RN-14 cônjuge
  IF NEW.spouse_id = NEW.id THEN
    PERFORM public._del_raise('spouse_self', 'Uma pessoa não pode ser cônjuge de si mesma.',
      '{"field": "spouse_id"}'::jsonb);
  END IF;

  -- 9 e 10. RN-11, RN-12 situação de liderança, quando pastor, líder ou chave mudam.
  IF _ins
     OR NEW.is_pastor IS DISTINCT FROM OLD.is_pastor
     OR NEW.leader_id IS DISTINCT FROM OLD.leader_id
     OR NEW.has_leadership IS DISTINCT FROM OLD.has_leadership THEN
    IF NEW.is_pastor AND (NEW.leader_id IS NOT NULL OR NEW.has_leadership) THEN
      PERFORM public._del_raise('pastor_with_leader',
        'Pastor(a) não tem líder. Tire o líder ou desmarque "É Pastor(a)?".',
        '{"field": "is_pastor"}'::jsonb);
    ELSIF NOT NEW.is_pastor AND NEW.has_leadership AND NEW.leader_id IS NULL THEN
      PERFORM public._del_raise('leader_required', 'Escolha o líder.',            -- DA-2
        '{"field": "leader_id"}'::jsonb);
    END IF;
  END IF;

  -- 11. RN-13 líder de si mesmo
  IF NEW.leader_id = NEW.id THEN
    PERFORM public._del_raise('leader_self', 'Uma pessoa não pode ser líder de si mesma.',
      '{"field": "leader_id"}'::jsonb);
  END IF;

  -- 12. RN-13 ciclo (DT-08): na edição em que o líder muda para alguém, sob a
  --     trava única da árvore. O cadastro novo ainda não tem discípulos, e a
  --     restauração devolve o mesmo líder ou nulo: nenhum dos dois pega a trava.
  IF NOT _ins AND NEW.leader_id IS NOT NULL AND NEW.leader_id IS DISTINCT FROM OLD.leader_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('members:leader-tree', 0));
    -- Comando novo depois da trava: enxerga a troca que a outra transação
    -- acabou de gravar. Passa por inativos e excluídos.
    IF EXISTS (
      WITH RECURSIVE up(id, leader_id, path) AS (
        SELECT m.id, m.leader_id, ARRAY[m.id]
          FROM public.members m
         WHERE m.id = NEW.leader_id
        UNION ALL
        SELECT l.id, l.leader_id, up.path || l.id
          FROM up
          JOIN public.members l ON l.id = up.leader_id
         WHERE NOT l.id = ANY (up.path)                  -- termina mesmo num ciclo antigo
      )
      SELECT 1 FROM up WHERE up.id = NEW.id
    ) THEN
      PERFORM public._del_raise('leader_cycle',
        'O líder escolhido é discípulo desta pessoa (direto ou indireto). Escolha outro líder.',
        '{"field": "leader_id"}'::jsonb);
    END IF;
  END IF;

  -- 13. RN-16 batismo (depois da derivação do a0_)
  IF NOT NEW.is_baptized AND NEW.baptism_date IS NOT NULL THEN
    PERFORM public._del_raise('baptism_date_without_baptism',
      'A data do batismo só pode ser informada para quem é batizado(a).',
      '{"field": "baptism_date"}'::jsonb);
  END IF;

  -- 14. RN-09, RN-10 dado em uso (DT-07): os que mudaram (todos no cadastro
  --     novo e na restauração), sob as travas por valor. Cita todos os campos,
  --     nada do outro cadastro. O índice único é a garantia.
  IF _ins OR _restore THEN
    _email := NEW.email;
    _mobile := NEW.mobile_whatsapp;
    _cpf := NEW.cpf;
  ELSE
    _email := CASE WHEN NEW.email IS DISTINCT FROM OLD.email THEN NEW.email END;
    _mobile := CASE WHEN NEW.mobile_whatsapp IS DISTINCT FROM OLD.mobile_whatsapp THEN NEW.mobile_whatsapp END;
    _cpf := CASE WHEN NEW.cpf IS DISTINCT FROM OLD.cpf THEN NEW.cpf END;
  END IF;
  IF _email IS NOT NULL OR _mobile IS NOT NULL OR _cpf IS NOT NULL THEN
    _fields := public._member_values_in_use(NEW.id, _email, _mobile, _cpf, true);
    IF cardinality(_fields) > 0 THEN
      -- CON.01 (GER-07): em "Novo membro", o dado de quem está em consolidação pede a conclusão dela, e
      -- não um cadastro novo. A pessoa nova da inscrição (com a marca) e a edição seguem com value_in_use.
      IF _ins AND NOT NEW.in_consolidation THEN
        _marked := private.consolidation_values_in_use(_email, _mobile, _cpf);
        IF cardinality(_marked) > 0 THEN
          PERFORM public._del_raise('person_in_consolidation',
            'Esta pessoa já está em consolidação. Procure quem cuida da Consolidação para concluir o cadastro.',
            jsonb_build_object('fields', to_jsonb(_marked)));
        END IF;
      END IF;
      PERFORM public._del_raise('value_in_use',
        CASE _fields[1]
          WHEN 'email' THEN 'Este e-mail já está sendo usado por outro cadastro.'
          WHEN 'mobile' THEN 'Este celular já está sendo usado por outro cadastro.'
          ELSE 'Este CPF já está sendo usado por outro cadastro.'
        END,
        jsonb_build_object('fields', to_jsonb(_fields)));
    END IF;
  END IF;

  -- 15. RN-18 do E2.01 (DT-14, DA-4): a conta de acesso do excluído continua
  --     com o e-mail, então um cadastro novo, ou uma troca de e-mail, com esse
  --     e-mail é recusado. Vem depois da unicidade (RN-10).
  IF NEW.email IS NOT NULL
     AND (_ins OR NEW.email IS DISTINCT FROM OLD.email)
     AND EXISTS (
       SELECT 1
         FROM public.members d
        WHERE d.deleted_at IS NOT NULL
          AND d.auth_user_id IS NOT NULL
          AND d.id <> NEW.id
          AND public.normalize_email(d.email) = public.normalize_email(NEW.email)
     ) THEN
    PERFORM public._del_raise('deleted_account_email',
      'Este e-mail pertence a um cadastro excluído. Peça a um administrador para restaurá-lo ou use outro e-mail.',
      '{"field": "email"}'::jsonb);
  END IF;

  RETURN NEW;
END;
$$;

-- ===========================================================================
-- 5. Auditoria (GER-05; DT-EE-09)
-- ===========================================================================
-- in_consolidation é dado: a conclusão aparece no evento. A origem nunca muda: fica em not_data.
INSERT INTO private.audit_fields (entity, field, show_values, value_type, position)
VALUES ('member', 'in_consolidation', true, 'boolean', 26)
ON CONFLICT (entity, field) DO UPDATE
  SET show_values = excluded.show_values, value_type = excluded.value_type, position = excluded.position;

CREATE OR REPLACE FUNCTION private.audit_text(_entity public.event_entity, _action public.event_action,
                                              _row jsonb, _changes jsonb,
                                              OUT label text, OUT description text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _who text;
  _date text;
  _name text := coalesce(_row ->> 'name', '');
  _prev text;
  _where text;
BEGIN
  IF _entity = 'member' THEN
    label := _row ->> 'name';
    _who := CASE WHEN (_row ->> 'in_consolidation')::boolean THEN 'o cadastro em consolidação de '        -- CON.01
                 ELSE 'o membro ' END;
    description := CASE
                     WHEN _action = 'create'  THEN 'Cadastrou ' || _who
                     WHEN _action = 'delete'  THEN 'Excluiu ' || _who
                     WHEN _action = 'restore' THEN 'Restaurou ' || _who
                     WHEN _changes -> 'fields' @> '[{"field": "in_consolidation"}]'::jsonb THEN
                       'Concluiu a consolidação de '
                     ELSE 'Alterou ' || _who
                   END || _name;
  ELSIF _entity = 'cell' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'leader_id')::uuid),
                     'líder não informado');
    label := 'Célula de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN 'Cadastrou a célula de '
                     WHEN 'delete'  THEN 'Excluiu a célula de '
                     WHEN 'restore' THEN 'Restaurou a célula de '
                     ELSE 'Alterou a célula de '
                   END || _who;
  ELSIF _entity = 'cell_report' THEN
    _who := coalesce((SELECT m.name FROM public.cells c JOIN public.members m ON m.id = c.leader_id
                       WHERE c.id = (_row ->> 'cell_id')::uuid), 'líder não informado');
    _date := coalesce(to_char((_row ->> 'date')::date, 'DD/MM/YYYY'), '');
    label := 'Relatório de ' || _date || ' da célula de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN 'Enviou o relatório de '
                     WHEN 'delete'  THEN 'Excluiu o relatório de '
                     WHEN 'restore' THEN 'Restaurou o relatório de '
                     ELSE 'Alterou o relatório de '
                   END || _date || ' da célula de ' || _who;
  ELSIF _entity = 'role' THEN
    label := _row ->> 'name';
    IF _action = 'create' THEN
      description := 'Criou a função ' || _name;
    ELSIF _action = 'delete' THEN
      description := 'Excluiu a função ' || _name;
    ELSIF _changes ? 'default_role'
          AND coalesce(jsonb_array_length(_changes -> 'fields'), 0) = 0
          AND coalesce(jsonb_array_length(_changes #> '{permissions,added}'), 0) = 0
          AND coalesce(jsonb_array_length(_changes #> '{permissions,removed}'), 0) = 0 THEN
      _prev := _changes #>> '{default_role,previous,name}';             -- DA-10: só a troca da padrão
      description := _name || ' passou a ser a função padrão'
                     || CASE WHEN _prev IS NOT NULL THEN ' (antes: ' || _prev || ')' ELSE '' END;
    ELSE
      description := 'Alterou a função ' || _name;
    END IF;
  -- ESC.01 (GER-05): Escolas.
  ELSIF _entity = 'school' THEN
    label := _row ->> 'name';
    description := CASE _action
                     WHEN 'create'  THEN 'Cadastrou a escola '
                     WHEN 'delete'  THEN 'Excluiu a escola '
                     WHEN 'restore' THEN 'Restaurou a escola '
                     ELSE 'Alterou a escola '
                   END || _name;
  ELSIF _entity = 'school_class' THEN
    label := _name || coalesce(' (' || (SELECT s.name FROM public.schools s
                                         WHERE s.id = (_row ->> 'school_id')::uuid) || ')', '');
    description := CASE
                     WHEN _action = 'create'  THEN 'Abriu a turma '
                     WHEN _action = 'delete'  THEN 'Excluiu a turma '
                     WHEN _action = 'restore' THEN 'Restaurou a turma '
                     WHEN _changes -> 'fields' @> '[{"field": "closed_at"}]'::jsonb THEN
                       CASE WHEN _row ->> 'closed_at' IS NULL THEN 'Reabriu a turma ' ELSE 'Encerrou a turma ' END
                     ELSE 'Alterou a turma '
                   END || label;
  ELSIF _entity = 'school_enrollment' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'member_id')::uuid), '');
    _where := coalesce(private.school_class_label((_row ->> 'class_id')::uuid), '');
    label := _who || ' na turma ' || _where;
    description := CASE _action
                     WHEN 'create'  THEN 'Matriculou ' || _who || ' na turma '
                     WHEN 'delete'  THEN 'Removeu ' || _who || ' da turma '
                     WHEN 'restore' THEN 'Restaurou a matrícula de ' || _who || ' na turma '
                     ELSE 'Alterou a situação de ' || _who || ' na turma '
                   END || _where;
  ELSIF _entity = 'school_attendance' THEN                             -- _row: class_id e position
    _where := coalesce(private.school_class_label((_row ->> 'class_id')::uuid), '');
    label := 'Aula ' || (_row ->> 'position') || ' da turma ' || _where;
    description := 'Lançou a chamada da aula ' || (_row ->> 'position') || ' da turma ' || _where;
  ELSIF _entity = 'member_certification' THEN
    _who := coalesce((SELECT m.name FROM public.members m WHERE m.id = (_row ->> 'member_id')::uuid), '');
    _where := coalesce((SELECT s.name FROM public.schools s WHERE s.id = (_row ->> 'school_id')::uuid), '');
    label := _where || ' de ' || _who;
    description := CASE _action
                     WHEN 'create'  THEN CASE WHEN _row ->> 'source' = 'manual' THEN 'Concedeu a certificação de '
                                              ELSE 'Registrou a certificação de ' END
                     WHEN 'delete'  THEN 'Retirou a certificação de '
                     WHEN 'restore' THEN 'Restaurou a certificação de '
                     ELSE 'Alterou a certificação de '
                   END || _where || ' de ' || _who;
  END IF;
END;
$$;

-- Os dois triggers com a lista nova, como no E2.05.
DO $$
DECLARE
  _fields constant text := (SELECT string_agg(quote_ident(f.field), ', ' ORDER BY f.position)
                              FROM private.audit_fields f WHERE f.entity = 'member');
  _authorship constant text :=
    'deleted_at, deleted_by, created_at, created_by, created_by_kind, created_by_legacy, '
    'updated_at, updated_by, updated_by_kind, updated_by_legacy, deleted_by_kind, deleted_by_legacy';
BEGIN
  DROP TRIGGER IF EXISTS zz_stamp_authorship ON public.members;
  EXECUTE format('CREATE TRIGGER zz_stamp_authorship BEFORE INSERT OR UPDATE OF %s, %s ON public.members '
                 'FOR EACH ROW EXECUTE FUNCTION private.stamp_authorship()', _fields, _authorship);
  DROP TRIGGER IF EXISTS aa_audit_record ON public.members;
  EXECUTE format('CREATE TRIGGER aa_audit_record AFTER INSERT OR DELETE OR UPDATE OF %s, deleted_at ON public.members '
                 'FOR EACH ROW EXECUTE FUNCTION private.audit_record_change()', _fields);
END;
$$;

RESET lock_timeout;
