-- ESC.01 (migration 6 de 6) — Escolas: funções semeadas. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (GER-02, GER-03; DT-EE-08).
--
--   Administrador         as três permissões novas em role_permissions. Ela já as tem de fato
--                         (active_permissions sai do enum, e is_system recebe todas); a linha só
--                         mantém a tabela coerente, como no E2.13.
--   Diretor de escolas    as permissões que a Líder tem agora, mais "Criar Escolas" e "Gerenciar
--                         Escolas" (D-EE-6).
--   Professor             as da Membro, mais "Ver Escolas" (D-EE-12).
--
-- Nenhuma é a padrão, e ninguém é atribuído. São criadas uma vez: a linha de manage_schools na
-- Administrador, que só esta migration grava, é o sinal de que a semente já rodou. Por isso, rodar de
-- novo não recria a função excluída nem devolve a permissão retirada em Funções.

DO $$
DECLARE
  _admin uuid := (SELECT r.id FROM public.roles r WHERE r.is_system);
  _created integer;
BEGIN
  IF _admin IS NULL THEN
    RAISE EXCEPTION 'ESC.01 (migration 6) depende do E2.02: não há função Administrador (is_system).';
  END IF;
  IF EXISTS (SELECT 1 FROM public.role_permissions rp
              WHERE rp.role_id = _admin AND rp.permission = 'manage_schools') THEN
    RAISE NOTICE 'ESC.01: as funções de Escolas já foram semeadas; nada a fazer.';
    RETURN;
  END IF;

  PERFORM set_config('app.role_maintenance', 'on', true);

  INSERT INTO public.role_permissions (role_id, permission)
  SELECT _admin, p
    FROM unnest(ARRAY['view_schools', 'create_schools', 'manage_schools']::public.permission_action[]) p
  ON CONFLICT DO NOTHING;

  -- Mudar a divisão da D-EE-6 é mudar só este comando. Uma função que já exista com o nome fica como está.
  WITH seed (name, description, base, extra) AS (
    VALUES ('Diretor de escolas',
            'Cria, exclui e administra as escolas e as turmas da igreja toda, além das permissões da função Líder.',
            'Líder', ARRAY['create_schools', 'manage_schools']::public.permission_action[]),
           ('Professor',
            'Vê as escolas, além das permissões da função Membro. Cada professor cuida das turmas a que está vinculado.',
            'Membro', ARRAY['view_schools']::public.permission_action[])
  ), created AS (
    INSERT INTO public.roles (name, description)
    SELECT s.name, s.description FROM seed s
    ON CONFLICT (name) DO NOTHING
    RETURNING id, name
  ), granted AS (
    INSERT INTO public.role_permissions (role_id, permission)
    SELECT c.id, rp.permission
      FROM created c
      JOIN seed s ON s.name = c.name
      JOIN public.roles b ON b.name = s.base
      JOIN public.role_permissions rp ON rp.role_id = b.id
     WHERE rp.permission = ANY (public.active_permissions())
    UNION
    SELECT c.id, x.permission
      FROM created c
      JOIN seed s ON s.name = c.name
     CROSS JOIN LATERAL unnest(s.extra) x (permission)
    RETURNING role_id
  )
  SELECT count(*) INTO _created FROM created;

  IF _created < 2 THEN
    RAISE NOTICE 'ESC.01: % de 2 funções criadas; as outras já existiam e ficaram como estavam.', _created;
  END IF;
  IF (SELECT count(*) FROM public.roles r WHERE r.name IN ('Líder', 'Membro')) < 2 THEN
    RAISE NOTICE 'ESC.01: a função Líder ou a Membro não existe com este nome; confira as permissões das novas.';
  END IF;

  PERFORM set_config('app.role_maintenance', 'off', true);
END;
$$;
