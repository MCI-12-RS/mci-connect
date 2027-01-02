-- INS.01 (migration 4 de 10) — Inscrições: regras e configuração. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (EVT-05, INS-01 a INS-05, INS-20, INS-23, ESC-38; DT-EE-04, DT-EE-14).
--
-- Conteúdo:
--   1. Regras puras, com as tabelas de casos registration-price-cases.json e registration-block-cases.json
--      (supabase/tests/fixtures), espelhadas em src/lib/registrations/:
--        registration_last_day        o último dia em que se aceita inscrição
--        registration_price_rule      o valor de um dia, até quando vale e o próximo
--        registration_prices_problem  o que impede salvar uma lista de valores
--        registration_block_rule      por que a inscrição não é aceita, com a mensagem
--   2. Pagamentos: registration_payments_ready() e registration_hold_interval(), os dois pontos que a fase
--      de pagamento troca.
--   3. Vagas e fatos: quem ocupa vaga, os dados do alvo e os da pessoa, na forma que as regras leem.
--   4. A configuração: leitura, gravação (com as travas de quem chama) e a diferença para a Auditoria.
--
-- Mudou uma regra ou uma mensagem das seções 1: mude as duas tabelas de casos e o espelho em TypeScript.
-- "Hoje" e "agora" são os de Brasília, e a entrada das regras já vem nesse fuso.
--
-- Pode rodar de novo sem erro.

-- ===========================================================================
-- 1. Regras puras
-- ===========================================================================
-- INS-03: no evento, até o dia do início (também quando vazio); na turma, até o fim das aulas (vazio = o
-- primeiro dia delas).
CREATE OR REPLACE FUNCTION private.registration_last_day(
  _kind public.registration_target, _deadline date, _start date, _end date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN _deadline IS NULL THEN _start
              WHEN _kind = 'event' THEN least(_deadline, _start)
              ELSE least(_deadline, _end) END
$$;

-- INS-04: { amount, until, next_amount, next_from }, ou nulo (sem valor para o dia: inscrições encerradas).
-- _prices: [{ amount, until }], na ordem. O dia do "até" está incluído.
CREATE OR REPLACE FUNCTION private.registration_price_rule(_prices jsonb, _today date, _last_day date)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  WITH p AS (
    SELECT x.n, x.item -> 'amount' AS amount, (x.item ->> 'until')::date AS until
      FROM jsonb_array_elements(_prices) WITH ORDINALITY x (item, n)
  ), cur AS (
    SELECT p.* FROM p
     WHERE _today <= _last_day AND (p.until IS NULL OR p.until >= _today)
     ORDER BY p.n LIMIT 1
  )
  SELECT jsonb_build_object(
           'amount', c.amount,
           'until', c.until,
           'next_amount', CASE WHEN c.until < _last_day THEN n.amount END,
           'next_from', CASE WHEN c.until < _last_day AND n.n IS NOT NULL THEN c.until + 1 END)
    FROM cur c LEFT JOIN p n ON n.n = c.n + 1
$$;

-- INS-04: o primeiro problema da lista, { code, message, index }, ou nulo. _saved: as datas que já estavam
-- gravadas, que podem ter passado.
CREATE OR REPLACE FUNCTION private.registration_prices_problem(
  _prices jsonb, _last_day date, _today date, _saved date[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  _count integer;
  _p record;
  _previous date;
BEGIN
  IF jsonb_typeof(_prices) IS DISTINCT FROM 'array' OR jsonb_array_length(_prices) = 0 THEN
    RETURN jsonb_build_object('code', 'price_required', 'message', 'Informe pelo menos um valor.', 'index', 0);
  END IF;
  _count := jsonb_array_length(_prices);
  IF _count > 10 THEN
    RETURN jsonb_build_object('code', 'too_many_prices', 'message', 'Informe no máximo 10 valores.', 'index', 10);
  END IF;
  FOR _p IN SELECT x.item, (x.n - 1)::int AS i FROM jsonb_array_elements(_prices) WITH ORDINALITY x (item, n) ORDER BY x.n LOOP
    IF jsonb_typeof(_p.item) <> 'object'
       OR jsonb_typeof(_p.item -> 'amount') IS DISTINCT FROM 'number'
       OR (_p.item ->> 'amount')::numeric NOT BETWEEN 0 AND 99999.99
       OR (_p.item ->> 'amount')::numeric <> round((_p.item ->> 'amount')::numeric, 2) THEN
      RETURN jsonb_build_object('code', 'price_amount_invalid',
                                'message', 'Informe um valor de R$ 0,00 a R$ 99.999,99.', 'index', _p.i);
    END IF;
    IF coalesce(jsonb_typeof(_p.item -> 'until'), 'null') <> 'null'
       AND (   jsonb_typeof(_p.item -> 'until') <> 'string'
            OR _p.item ->> 'until' !~ '^\d{4}-\d{2}-\d{2}$'
            OR NOT pg_input_is_valid(_p.item ->> 'until', 'date')) THEN
      RETURN jsonb_build_object('code', 'price_until_invalid', 'message', 'Data do valor inválida.', 'index', _p.i);
    END IF;
    IF _p.item ->> 'until' IS NULL THEN
      IF _p.i < _count - 1 THEN
        RETURN jsonb_build_object('code', 'price_until_required',
                                  'message', 'Só o último valor pode ficar sem data.', 'index', _p.i);
      END IF;
      CONTINUE;
    END IF;
    IF (_p.item ->> 'until')::date <= _previous THEN
      RETURN jsonb_build_object('code', 'price_dates_order',
                                'message', 'As datas dos valores precisam ser crescentes, sem repetir.', 'index', _p.i);
    END IF;
    _previous := (_p.item ->> 'until')::date;
    IF _previous > _last_day THEN
      RETURN jsonb_build_object('code', 'price_after_deadline',
                                'message', 'A data do valor não pode passar do prazo de inscrição.', 'index', _p.i);
    END IF;
    IF _previous < _today AND _previous <> ALL (coalesce(_saved, '{}')) THEN
      RETURN jsonb_build_object('code', 'price_until_past',
                                'message', 'A data do valor não pode estar no passado.', 'index', _p.i);
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

-- INS-02, INS-03: o primeiro motivo da recusa, { code, message }, ou nulo.
--   _target   { kind, state (open | off | closed | cancelled), now, starts_at (evento), start_date, last_day,
--               has_price, seats_left (nulo = sem limite), gender, min_age, max_age, accepts_guests }
--   _person   nulo: só o alvo. Senão { is_registered, is_student, is_teacher, is_member, is_active,
--               has_required_data, gender, birth_date, elsewhere, missing_prerequisites }
--   _audience quem lê a mensagem: self (o próprio), other (outra pessoa), staff (gestor ou professor) ou
--               public (sem login). A recusa por inatividade ou por cadastro incompleto não diz o motivo a
--               terceiros (INS-13), nem pelo código.
-- A idade é em anos completos no dia do início do evento ou das aulas, limites incluídos.
CREATE OR REPLACE FUNCTION private.registration_block_rule(_target jsonb, _person jsonb, _audience text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  _class constant boolean := _target ->> 'kind' = 'class';
  _start constant date := (_target ->> 'start_date')::date;
  _birth constant date := (_person ->> 'birth_date')::date;
  _min constant integer := (_target ->> 'min_age')::int;
  _max constant integer := (_target ->> 'max_age')::int;
  _hint constant text := CASE WHEN _audience = 'public'
    THEN ' Se você já é membro, entre com a sua conta ou procure a secretaria da igreja.' ELSE '' END;
  _third constant text := format('Não foi possível inscrever esta pessoa %s. Procure a secretaria da igreja.',
                                 CASE WHEN _class THEN 'nesta turma' ELSE 'neste evento' END);
  _age integer;
  _code text;
  _message text;
BEGIN
  IF _target ->> 'state' = 'cancelled' THEN
    _code := 'event_cancelled';  _message := 'Este evento foi cancelado.';
  ELSIF _target ->> 'state' <> 'open'
        OR (_target ->> 'now')::timestamp::date > (_target ->> 'last_day')::date
        OR (NOT _class AND (_target ->> 'now')::timestamp >= (_target ->> 'starts_at')::timestamp)
        OR NOT (_target ->> 'has_price')::boolean THEN
    _code := 'registrations_closed';  _message := 'Inscrições encerradas.';
  ELSIF _person IS NOT NULL AND ((_person ->> 'is_registered')::boolean OR (_person ->> 'is_student')::boolean) THEN
    _code := 'already_registered';
    _message := CASE WHEN _audience IN ('self', 'public') THEN 'Você já está inscrito(a).'
                     ELSE 'Esta pessoa já está inscrita.' END;
  ELSIF (_target ->> 'seats_left')::int <= 0 THEN
    _code := 'sold_out';  _message := 'Vagas esgotadas.';
  ELSIF _person IS NULL THEN
    RETURN NULL;
  ELSIF _class AND (_person ->> 'is_teacher')::boolean THEN
    _code := 'teacher_of_class';
    _message := 'Esta pessoa é professor(a) desta turma e não pode ser aluno(a) dela.';
  ELSIF _class AND NOT (_person ->> 'is_active')::boolean THEN                             -- ESC-12, INS-23
    IF _audience = 'self' THEN
      _code := 'person_inactive';
      _message := 'Seu cadastro está inativo. Procure a secretaria da igreja para se inscrever nesta turma.';
    ELSE
      _code := 'person_not_eligible';  _message := _third;
    END IF;
  ELSIF NOT (_target ->> 'accepts_guests')::boolean AND NOT (_person ->> 'is_member')::boolean THEN
    _code := 'members_only';  _message := 'Esta inscrição é só para membros da igreja.' || _hint;
  ELSIF NOT (_person ->> 'has_required_data')::boolean THEN                                -- INS-10
    IF _audience = 'self' THEN
      _code := 'person_incomplete';  _message := 'Seu cadastro está incompleto. Procure a secretaria.';
    ELSE
      _code := 'person_not_eligible';  _message := _third;
    END IF;
  ELSIF _target ->> 'gender' <> _person ->> 'gender' THEN
    _code := 'gender_not_allowed';
    _message := CASE _target ->> 'gender' WHEN 'M' THEN 'Esta inscrição é só para homens.'
                                          ELSE 'Esta inscrição é só para mulheres.' END;
  ELSE
    _age := extract(year FROM _start)::int - extract(year FROM _birth)::int
            - (to_char(_start, 'MMDD') < to_char(_birth, 'MMDD'))::int;
    IF _age < _min OR _age > _max THEN
      _code := 'age_not_allowed';
      _message := CASE WHEN _max IS NULL THEN format('Esta inscrição é para pessoas a partir de %s anos.', _min)
                       WHEN _min IS NULL THEN format('Esta inscrição é para pessoas até %s anos.', _max)
                       ELSE format('Esta inscrição é para pessoas de %s a %s anos.', _min, _max) END;
    ELSIF _class AND (_person ->> 'elsewhere')::boolean THEN                               -- ESC-13
      _code := 'in_progress_elsewhere';
      _message := 'Esta pessoa já está cursando esta escola ou inscrita em outra turma dela.';
    ELSIF _class AND jsonb_array_length(_person -> 'missing_prerequisites') > 0 THEN       -- ESC-04
      _code := 'missing_prerequisites';
      _message := format('Para esta inscrição, é preciso ter concluído: %s.',
                         (SELECT string_agg(x.name, ', ' ORDER BY x.n)
                            FROM jsonb_array_elements_text(_person -> 'missing_prerequisites') WITH ORDINALITY x (name, n)))
                  || _hint;
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  RETURN jsonb_build_object('code', _code, 'message', _message);
END;
$$;

-- ===========================================================================
-- 2. Pagamentos: o que a fase seguinte troca (INS-20)
-- ===========================================================================
-- Única resposta à pergunta "já dá para cobrar?". Sem a configuração de pagamentos, turma e evento não
-- aceitam valor maior que zero, e nenhuma inscrição com valor é criada.
CREATE OR REPLACE FUNCTION private.registration_payments_ready()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT false $$;

-- Quanto a vaga espera o pagamento (INS-15, DT-EE-16): passa a ser a validade do Pix configurada.
CREATE OR REPLACE FUNCTION private.registration_hold_interval()
RETURNS interval
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT interval '30 minutes' $$;

CREATE OR REPLACE FUNCTION private.registration_assert_payments()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.registration_payments_ready() THEN
    PERFORM public._del_raise('payments_not_configured',
      'Os pagamentos ainda não foram configurados. Fale com o Administrador.', '{"field": "prices"}');
  END IF;
END;
$$;

-- ===========================================================================
-- 3. Vagas e fatos
-- ===========================================================================
-- INS-14: ocupa vaga e impede outra. A vencida que o agendador ainda não marcou já não vale (DT-EE-16).
CREATE OR REPLACE FUNCTION private.registration_is_active(
  _status public.registration_status, _expires_at timestamptz, _deleted_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$ SELECT _deleted_at IS NULL AND (_status = 'confirmed' OR (_status = 'pending_payment' AND _expires_at > now())) $$;

-- O estado como se lê: a vencida já é Expirada.
CREATE OR REPLACE FUNCTION private.registration_shown_status(_status public.registration_status, _expires_at timestamptz)
RETURNS public.registration_status
LANGUAGE sql
STABLE
AS $$ SELECT CASE WHEN _status = 'pending_payment' AND _expires_at <= now() THEN 'expired'::public.registration_status
                  ELSE _status END $$;

-- Vagas ocupadas, uma por pessoa: inscrições ativas (inclusive a de cadastro excluído, INS-22) e matrículas
-- sem inscrição ativa (sem o aluno excluído, ESC-33).
CREATE OR REPLACE FUNCTION private.registration_occupied(_kind public.registration_target, _id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE _kind
    WHEN 'event' THEN
      (SELECT count(*)::int FROM public.registrations r
        WHERE r.event_id = _id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at))
    ELSE
      (SELECT count(*)::int FROM (
         SELECT r.member_id FROM public.registrations r
          WHERE r.class_id = _id AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)
         UNION
         SELECT e.member_id FROM public.school_enrollments e
           JOIN public.members m ON m.id = e.member_id AND m.deleted_at IS NULL
          WHERE e.class_id = _id AND e.deleted_at IS NULL) p)
  END
$$;

-- O evento terminou (EVT-01, GER-07): sem término, no fim do dia do início.
CREATE OR REPLACE FUNCTION private.church_event_ended_at(_starts_at timestamptz, _ends_at timestamptz)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
AS $$ SELECT coalesce(_ends_at, public.sp_instant(public.sp_local(_starts_at)::date + 1)) $$;

-- A configuração gravada, na forma que a tela envia e as regras leem. Nula: nunca configurada.
CREATE OR REPLACE FUNCTION private.registration_settings_json(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
           'is_open', s.is_open, 'enrollment_mode', s.enrollment_mode, 'gender', s.gender,
           'min_age', s.min_age, 'max_age', s.max_age, 'accepts_guests', s.accepts_guests,
           'capacity', s.capacity, 'deadline', s.deadline,
           'prices', (SELECT jsonb_agg(jsonb_build_object('amount', p.amount, 'until', p.until) ORDER BY p.position)
                        FROM public.registration_prices p WHERE p.settings_id = s.id),
           'methods', to_jsonb(s.methods), 'max_installments', s.max_installments,
           'installments_above', s.installments_above, 'fee_mode', s.fee_mode)
    FROM public.registration_settings s
   WHERE CASE _kind WHEN 'class' THEN s.class_id = _id ELSE s.event_id = _id END
$$;

-- A configuração enviada pede alguma mudança na gravada? Chave a chave: a que não veio não muda, e nulo, lista
-- vazia e a ordem dos meios não contam como diferença.
CREATE OR REPLACE FUNCTION private.registration_settings_differ(_current jsonb, _sent jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM jsonb_each(CASE WHEN jsonb_typeof(_sent) = 'object' THEN _sent ELSE '{}' END) s
     CROSS JOIN LATERAL (VALUES (s.value, _current -> s.key)) v (sent, kept)
     WHERE CASE WHEN s.key = 'methods' AND jsonb_typeof(v.sent) = 'array' AND jsonb_typeof(v.kept) = 'array'
                THEN NOT (v.sent @> v.kept AND v.kept @> v.sent)
                ELSE nullif(nullif(jsonb_strip_nulls(v.sent), 'null'), '[]')
                     IS DISTINCT FROM nullif(nullif(jsonb_strip_nulls(v.kept), 'null'), '[]') END)
$$;

-- O alvo: os dados de divulgação, a configuração e o que a registration_block_rule lê. Nulo: não existe ou
-- foi excluído. Sem configuração, state = off e configured = false.
CREATE OR REPLACE FUNCTION private.registration_target_facts(_kind public.registration_target, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _now constant timestamp := public.sp_local(now());
  _settings constant jsonb := private.registration_settings_json(_kind, _id);
  _base jsonb;
  _last_day date;
  _occupied integer;
  _price jsonb;
BEGIN
  IF _kind = 'class' THEN
    SELECT jsonb_build_object(
             'name', c.name, 'school_id', c.school_id, 'school_name', s.name,
             'state', CASE WHEN c.closed_at IS NOT NULL THEN 'closed'
                           WHEN coalesce((_settings ->> 'is_open')::boolean, false) THEN 'open' ELSE 'off' END,
             'start_date', c.start_date, 'end_date', c.end_date,
             'last_day', private.registration_last_day('class', (_settings ->> 'deadline')::date, c.start_date, c.end_date))
      INTO _base
      FROM public.school_classes c JOIN public.schools s ON s.id = c.school_id
     WHERE c.id = _id AND c.deleted_at IS NULL;
  ELSE
    SELECT jsonb_build_object(
             'name', e.title,
             'state', CASE WHEN e.cancelled_at IS NOT NULL THEN 'cancelled' ELSE 'open' END,
             'starts_at', public.sp_local(e.starts_at), 'start_date', d.day, 'end_date', d.day,
             'last_day', private.registration_last_day('event', (_settings ->> 'deadline')::date, d.day, d.day))
      INTO _base
      FROM public.church_events e
     CROSS JOIN LATERAL (SELECT public.sp_local(e.starts_at)::date AS day) d
     WHERE e.id = _id AND e.deleted_at IS NULL;
  END IF;
  IF _base IS NULL THEN
    RETURN NULL;
  END IF;
  IF _settings IS NULL THEN
    RETURN _base || jsonb_build_object('kind', _kind, 'now', _now, 'configured', false, 'state',
                                       CASE WHEN _base ->> 'state' = 'open' THEN 'off' ELSE _base ->> 'state' END,
                                       'has_price', false, 'accepts_guests', false);
  END IF;
  _last_day := (_base ->> 'last_day')::date;
  _occupied := private.registration_occupied(_kind, _id);
  _price := private.registration_price_rule(_settings -> 'prices', _now::date, _last_day);
  RETURN _settings || _base || jsonb_build_object(
    'kind', _kind, 'now', _now, 'configured', true, 'occupied', _occupied,
    -- greatest() ignora nulo: sem limite precisa continuar nulo.
    'seats_left', CASE WHEN _settings ->> 'capacity' IS NOT NULL THEN greatest((_settings ->> 'capacity')::int - _occupied, 0) END,
    'has_price', _price IS NOT NULL, 'price', _price);
END;
$$;

-- As escolas exigidas que a pessoa não concluiu e o que mais a impede, como a registration_block_rule lê.
-- Nulo: cadastro inexistente ou excluído. Com _member_id nulo, a pessoa nova (INS-21).
CREATE OR REPLACE FUNCTION private.registration_person_facts(
  _kind public.registration_target, _id uuid, _member_id uuid, _gender text DEFAULT NULL, _birth_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _school uuid := (SELECT c.school_id FROM public.school_classes c WHERE _kind = 'class' AND c.id = _id);
  _m public.members;
BEGIN
  IF _member_id IS NULL THEN
    RETURN jsonb_build_object(
      'is_registered', false, 'is_student', false, 'is_teacher', false, 'is_member', false, 'is_active', true,
      'has_required_data', true, 'gender', _gender, 'birth_date', _birth_date, 'elsewhere', false,
      'missing_prerequisites', to_jsonb(private.school_missing_prerequisites(NULL, _school)));
  END IF;
  SELECT m.* INTO _m FROM public.members m WHERE m.id = _member_id AND m.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'is_registered', EXISTS (SELECT 1 FROM public.registrations r
                              WHERE r.member_id = _member_id
                                AND CASE _kind WHEN 'class' THEN r.class_id = _id ELSE r.event_id = _id END
                                AND private.registration_is_active(r.status, r.expires_at, r.deleted_at)),
    'is_student', EXISTS (SELECT 1 FROM public.school_enrollments e
                           WHERE _kind = 'class' AND e.class_id = _id AND e.member_id = _member_id AND e.deleted_at IS NULL),
    'is_teacher', EXISTS (SELECT 1 FROM public.school_class_teachers t
                           WHERE _kind = 'class' AND t.class_id = _id AND t.member_id = _member_id),
    'is_member', NOT _m.in_consolidation,
    'is_active', _m.is_active IS TRUE,
    'has_required_data', coalesce(public.is_valid_person_name(_m.name), false) AND _m.gender IN ('M', 'F')
                         AND _m.birth_date IS NOT NULL AND coalesce(public.is_valid_cpf(_m.cpf), false),
    'gender', _m.gender, 'birth_date', _m.birth_date,
    'elsewhere', _kind = 'class' AND (private.school_registered_elsewhere(_member_id, _school, _id)
                 OR EXISTS (SELECT 1 FROM public.school_enrollments e
                             WHERE e.member_id = _member_id AND e.school_id = _school AND e.class_id <> _id
                               AND e.status = 'in_progress' AND e.deleted_at IS NULL)),
    'missing_prerequisites', to_jsonb(private.school_missing_prerequisites(_member_id, _school)));
END;
$$;

-- ESC-13: inscrição ativa, ainda sem matrícula, em outra turma da escola.
CREATE OR REPLACE FUNCTION private.school_registered_elsewhere(_member_id uuid, _school_id uuid, _class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.registrations r
                   JOIN public.school_classes c ON c.id = r.class_id AND c.deleted_at IS NULL
                  WHERE r.member_id = _member_id AND c.school_id = _school_id AND r.class_id <> _class_id
                    AND r.enrollment_step IS DISTINCT FROM 'enrolled'
                    AND private.registration_is_active(r.status, r.expires_at, r.deleted_at))
$$;

-- ===========================================================================
-- 4. A configuração
-- ===========================================================================
-- Um inteiro da configuração, ou nulo.
CREATE OR REPLACE FUNCTION private.registration_settings_int(
  _settings jsonb, _field text, _min integer, _max integer, _message text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  _v constant jsonb := nullif(_settings -> _field, 'null'::jsonb);
BEGIN
  IF jsonb_typeof(_v) <> 'number' OR (_v #>> '{}')::numeric NOT BETWEEN _min AND _max
     OR (_v #>> '{}')::numeric % 1 <> 0 THEN
    PERFORM public._del_raise('invalid_' || _field, _message, jsonb_build_object('field', _field));
  END IF;
  RETURN (_v #>> '{}')::numeric::int;
END;
$$;

-- Confere a configuração enviada e a devolve na forma gravada (INS-01, INS-04). O valor maior que zero só
-- passa com os pagamentos configurados; sem ele, meios, parcelas e taxa não são guardados.
CREATE OR REPLACE FUNCTION private.registration_settings_input(
  _kind public.registration_target, _settings jsonb, _current jsonb, _start date, _end date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _unknown text;
  _min integer;
  _max integer;
  _capacity integer;
  _deadline date;
  _problem jsonb;
  _paid boolean;
  _methods text[] := '{}';
  _installments integer;
  _above numeric;
  _mode text := _settings ->> 'enrollment_mode';
BEGIN
  SELECT k INTO _unknown FROM jsonb_object_keys(_settings) k
   WHERE k <> ALL (ARRAY['is_open', 'enrollment_mode', 'gender', 'min_age', 'max_age', 'accepts_guests', 'capacity',
                         'deadline', 'prices', 'methods', 'max_installments', 'installments_above', 'fee_mode'])
   ORDER BY k LIMIT 1;
  IF FOUND
     OR coalesce(jsonb_typeof(_settings -> 'accepts_guests'), 'null') NOT IN ('boolean', 'null')
     OR coalesce(jsonb_typeof(_settings -> 'methods'), 'null') NOT IN ('array', 'null') THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados da inscrição.',
                              jsonb_build_object('field', coalesce(_unknown, 'registration')));
  END IF;

  IF _kind = 'class' AND coalesce(_mode, '') NOT IN ('automatic', 'approval') THEN
    PERFORM public._del_raise('enrollment_mode_required', 'Escolha como a matrícula acontece.', '{"field": "enrollment_mode"}');
  END IF;
  IF _settings ->> 'gender' NOT IN ('M', 'F') THEN
    PERFORM public._del_raise('invalid_gender', 'Escolha Todos, Homens ou Mulheres.', '{"field": "gender"}');
  END IF;
  _min := private.registration_settings_int(_settings, 'min_age', 0, 120, 'Informe uma idade de 0 a 120 anos.');
  _max := private.registration_settings_int(_settings, 'max_age', 0, 120, 'Informe uma idade de 0 a 120 anos.');
  IF _max < _min THEN
    PERFORM public._del_raise('invalid_max_age', 'A idade máxima não pode ser menor que a mínima.', '{"field": "max_age"}');
  END IF;
  _capacity := private.registration_settings_int(_settings, 'capacity', 1, 100000, 'Informe de 1 a 100.000 vagas.');

  IF _settings ->> 'deadline' !~ '^\d{4}-\d{2}-\d{2}$' OR NOT pg_input_is_valid(_settings ->> 'deadline', 'date') THEN
    PERFORM public._del_raise('deadline_invalid', 'Data do prazo inválida.', '{"field": "deadline"}');
  END IF;
  _deadline := (_settings ->> 'deadline')::date;
  IF _deadline > (CASE _kind WHEN 'event' THEN _start ELSE _end END) THEN
    PERFORM public._del_raise('deadline_too_late',
      CASE _kind WHEN 'event' THEN 'O prazo não pode passar do início do evento.'
                 ELSE 'O prazo não pode passar do fim das aulas.' END, '{"field": "deadline"}');
  END IF;

  _problem := private.registration_prices_problem(
    _settings -> 'prices', private.registration_last_day(_kind, _deadline, _start, _end), public.sp_today(),
    ARRAY(SELECT (x.item ->> 'until')::date FROM jsonb_array_elements(_current -> 'prices') x (item)
           WHERE x.item ->> 'until' IS NOT NULL));
  IF _problem IS NOT NULL THEN
    PERFORM public._del_raise(_problem ->> 'code', _problem ->> 'message',
                              jsonb_build_object('field', 'prices', 'index', _problem -> 'index'));
  END IF;

  _paid := EXISTS (SELECT 1 FROM jsonb_array_elements(_settings -> 'prices') x (item) WHERE (x.item ->> 'amount')::numeric > 0);
  IF _paid THEN
    PERFORM private.registration_assert_payments();
    _methods := ARRAY(SELECT DISTINCT m FROM jsonb_array_elements_text(nullif(_settings -> 'methods', 'null'::jsonb)) m ORDER BY m DESC);
    IF cardinality(_methods) = 0 OR NOT _methods <@ ARRAY['pix', 'credit_card'] THEN
      PERFORM public._del_raise('methods_required', 'Escolha pelo menos um meio de pagamento.', '{"field": "methods"}');
    END IF;
    IF coalesce(_settings ->> 'fee_mode', '') NOT IN ('add', 'absorb') THEN
      PERFORM public._del_raise('fee_mode_required', 'Escolha quem paga a taxa.', '{"field": "fee_mode"}');
    END IF;
    IF 'credit_card' = ANY (_methods) THEN
      _installments := private.registration_settings_int(_settings, 'max_installments', 1, 12,
                                                         'Informe o máximo de parcelas, de 1 a 12.');
      IF _installments IS NULL THEN
        PERFORM public._del_raise('invalid_max_installments', 'Informe o máximo de parcelas, de 1 a 12.',
                                  '{"field": "max_installments"}');
      END IF;
      IF _installments > 1 THEN
        IF jsonb_typeof(_settings -> 'installments_above') IS DISTINCT FROM 'number'
           OR (_settings ->> 'installments_above')::numeric NOT BETWEEN 0 AND 99999.99 THEN
          PERFORM public._del_raise('invalid_installments_above', 'Informe a partir de que valor se pode parcelar.',
                                    '{"field": "installments_above"}');
        END IF;
        _above := round((_settings ->> 'installments_above')::numeric, 2);
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'is_open', true,
    'enrollment_mode', CASE WHEN _kind = 'class' THEN _mode END,
    'gender', _settings ->> 'gender', 'min_age', _min, 'max_age', _max,
    'accepts_guests', coalesce((_settings ->> 'accepts_guests')::boolean, false),
    'capacity', _capacity, 'deadline', _deadline,
    'prices', (SELECT jsonb_agg(jsonb_build_object('amount', round((x.item ->> 'amount')::numeric, 2), 'until', x.item ->> 'until')
                                ORDER BY x.n)
                 FROM jsonb_array_elements(_settings -> 'prices') WITH ORDINALITY x (item, n)),
    'methods', to_jsonb(_methods), 'max_installments', _installments, 'installments_above', _above,
    'fee_mode', CASE WHEN _paid THEN _settings ->> 'fee_mode' END);
END;
$$;

-- Grava a configuração do alvo, já travado por quem chama, e devolve o que vai para changes.registration na
-- Auditoria: { all } na primeira vez, { changed: [{ field, from, to }] } depois, ou nulo se nada mudou.
--   _settings nulo: a gravada continua, conferida com as datas novas da turma ou do evento.
--   is_open = false (só turma): o resto da configuração fica como estava; quem nunca a teve continua sem ela.
-- Toda mudança vale para as próximas inscrições (INS-01, INS-05).
CREATE OR REPLACE FUNCTION private.registration_settings_save(
  _kind public.registration_target, _id uuid, _settings jsonb, _start date, _end date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _current constant jsonb := private.registration_settings_json(_kind, _id);
  _new jsonb;
  _occupied integer;
  _sid uuid;
  _changed jsonb;
BEGIN
  IF jsonb_typeof(_settings) NOT IN ('object', 'null')
     OR coalesce(jsonb_typeof(_settings -> 'is_open'), 'null') NOT IN ('boolean', 'null') THEN
    PERFORM public._del_raise('invalid_input', 'Não foi possível ler os dados da inscrição.', '{"field": "registration"}');
  END IF;
  _settings := coalesce(nullif(_settings, 'null'::jsonb), _current);
  IF _settings IS NULL AND _kind = 'class' THEN
    RETURN NULL;
  END IF;
  IF _kind = 'class' AND NOT coalesce((_settings ->> 'is_open')::boolean, false) THEN
    IF _current IS NULL THEN
      RETURN NULL;
    END IF;
    _new := _current || '{"is_open": false}';
  ELSE
    _new := private.registration_settings_input(_kind, coalesce(_settings, '{}'::jsonb), _current, _start, _end);
  END IF;
  IF _new = _current THEN
    RETURN NULL;
  END IF;

  IF _new ->> 'capacity' IS NOT NULL AND _new -> 'capacity' IS DISTINCT FROM _current -> 'capacity' THEN
    _occupied := private.registration_occupied(_kind, _id);
    IF (_new ->> 'capacity')::int < _occupied THEN
      PERFORM public._del_raise('capacity_below_occupied',
        CASE WHEN _occupied = 1 THEN 'Já há 1 vaga ocupada. Informe pelo menos 1.'
             ELSE format('Já há %s vagas ocupadas. Informe pelo menos %s.', _occupied, _occupied) END,
        jsonb_build_object('field', 'capacity', 'occupied', _occupied));
    END IF;
  END IF;

  SELECT s.id INTO _sid FROM public.registration_settings s
   WHERE CASE _kind WHEN 'class' THEN s.class_id = _id ELSE s.event_id = _id END;
  IF _sid IS NULL THEN
    _sid := gen_random_uuid();
    INSERT INTO public.registration_settings (id, class_id, event_id, enrollment_mode)
    VALUES (_sid, CASE WHEN _kind = 'class' THEN _id END, CASE WHEN _kind = 'event' THEN _id END,
            (_new ->> 'enrollment_mode')::public.class_enrollment_mode);
  END IF;
  UPDATE public.registration_settings s
     SET is_open = (_new ->> 'is_open')::boolean,
         enrollment_mode = (_new ->> 'enrollment_mode')::public.class_enrollment_mode,
         gender = _new ->> 'gender', min_age = (_new ->> 'min_age')::int, max_age = (_new ->> 'max_age')::int,
         accepts_guests = (_new ->> 'accepts_guests')::boolean, capacity = (_new ->> 'capacity')::int,
         deadline = (_new ->> 'deadline')::date,
         methods = ARRAY(SELECT m::public.payment_method FROM jsonb_array_elements_text(_new -> 'methods') WITH ORDINALITY x (m, n)
                          ORDER BY x.n),
         max_installments = (_new ->> 'max_installments')::int,
         installments_above = (_new ->> 'installments_above')::numeric,
         fee_mode = (_new ->> 'fee_mode')::public.payment_fee_mode
   WHERE s.id = _sid;
  IF _new -> 'prices' IS DISTINCT FROM _current -> 'prices' THEN
    DELETE FROM public.registration_prices p WHERE p.settings_id = _sid;
    INSERT INTO public.registration_prices (settings_id, position, amount, until)
    SELECT _sid, x.n, (x.item ->> 'amount')::numeric, (x.item ->> 'until')::date
      FROM jsonb_array_elements(_new -> 'prices') WITH ORDINALITY x (item, n);
  END IF;

  IF _current IS NULL THEN
    RETURN jsonb_build_object('all', _new);
  END IF;
  SELECT jsonb_agg(jsonb_build_object('field', k.field, 'from', _current -> k.field, 'to', _new -> k.field) ORDER BY k.n)
    INTO _changed
    FROM unnest(ARRAY['is_open', 'enrollment_mode', 'gender', 'min_age', 'max_age', 'accepts_guests', 'capacity',
                      'deadline', 'prices', 'methods', 'max_installments', 'installments_above', 'fee_mode'])
         WITH ORDINALITY k (field, n)
   WHERE _current -> k.field IS DISTINCT FROM _new -> k.field;
  RETURN jsonb_build_object('changed', _changed);
END;
$$;

-- ===========================================================================
-- 5. Privilégios: nenhuma pela API
-- ===========================================================================
DO $$
DECLARE
  _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_last_day(public.registration_target, date, date, date)',
    'private.registration_price_rule(jsonb, date, date)',
    'private.registration_prices_problem(jsonb, date, date, date[])',
    'private.registration_block_rule(jsonb, jsonb, text)',
    'private.registration_payments_ready()', 'private.registration_hold_interval()',
    'private.registration_assert_payments()',
    'private.registration_occupied(public.registration_target, uuid)',
    'private.registration_settings_json(public.registration_target, uuid)',
    'private.registration_target_facts(public.registration_target, uuid)',
    'private.registration_person_facts(public.registration_target, uuid, uuid, text, date)',
    'private.school_registered_elsewhere(uuid, uuid, uuid)',
    'private.registration_settings_differ(jsonb, jsonb)',
    'private.registration_settings_int(jsonb, text, integer, integer, text)',
    'private.registration_settings_input(public.registration_target, jsonb, jsonb, date, date)',
    'private.registration_settings_save(public.registration_target, uuid, jsonb, date, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', _f);
  END LOOP;
  -- Chamadas pelas views, com os privilégios de quem consulta; o schema private não tem USAGE.
  FOREACH _f IN ARRAY ARRAY[
    'private.registration_is_active(public.registration_status, timestamptz, timestamptz)',
    'private.registration_shown_status(public.registration_status, timestamptz)',
    'private.church_event_ended_at(timestamptz, timestamptz)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, service_role', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', _f);
  END LOOP;
END;
$$;
