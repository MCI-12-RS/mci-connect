-- INS.01 (migration 10 de 10) — Eventos: funções semeadas e agendador. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (GER-02, GER-03, INS-15; DT-EE-08, DT-EE-16).
--
--   Administrador            as duas permissões novas em role_permissions (ela já as tem de fato, por
--                            is_system; a linha só mantém a tabela coerente).
--   Criador de eventos       as permissões que a Líder tem agora, mais "Criar Eventos" e "Gerenciar Eventos".
--   Gerenciador de eventos   as da Líder, mais "Gerenciar Eventos".
--
-- Nenhuma é a padrão, e ninguém é atribuído. São criadas uma vez: a linha de manage_events na Administrador,
-- que só esta migration grava, é o sinal de que a semente já rodou. Rodar de novo não recria a função
-- excluída nem devolve a permissão retirada em Funções.
--
-- Agendador, a cada minuto: ins01-registrations-expire (as inscrições vencidas; toda leitura já as trata como
-- expiradas) e ins01-registration-sessions-purge (as credenciais vencidas da página pública). Os limites novos
-- são limpos pelo e104-sign-in-purge, com os do login.

DO $$
DECLARE
  _admin uuid := (SELECT r.id FROM public.roles r WHERE r.is_system);
  _created integer;
BEGIN
  IF _admin IS NULL THEN
    RAISE EXCEPTION 'INS.01 (migration 10) depende do E2.02: não há função Administrador (is_system).';
  END IF;
  IF EXISTS (SELECT 1 FROM public.role_permissions rp
              WHERE rp.role_id = _admin AND rp.permission = 'manage_events') THEN
    RAISE NOTICE 'INS.01: as funções de Eventos já foram semeadas; nada a fazer.';
    RETURN;
  END IF;

  PERFORM set_config('app.role_maintenance', 'on', true);

  INSERT INTO public.role_permissions (role_id, permission)
  SELECT _admin, p FROM unnest(ARRAY['create_events', 'manage_events']::public.permission_action[]) p
  ON CONFLICT DO NOTHING;

  -- Mudar a divisão da D-EE-6 é mudar só este comando. Uma função que já exista com o nome fica como está.
  WITH seed (name, description, extra) AS (
    VALUES ('Criador de eventos',
            'Cria, exclui e administra os eventos da igreja e as inscrições deles, além das permissões da função Líder.',
            ARRAY['create_events', 'manage_events']::public.permission_action[]),
           ('Gerenciador de eventos',
            'Edita e cancela os eventos da igreja e cuida das inscrições deles, além das permissões da função Líder.',
            ARRAY['manage_events']::public.permission_action[])
  ), created AS (
    INSERT INTO public.roles (name, description)
    SELECT s.name, s.description FROM seed s
    ON CONFLICT (name) DO NOTHING
    RETURNING id, name
  ), granted AS (
    INSERT INTO public.role_permissions (role_id, permission)
    SELECT c.id, rp.permission
      FROM created c
      JOIN public.roles b ON b.name = 'Líder'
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
    RAISE NOTICE 'INS.01: % de 2 funções criadas; as outras já existiam e ficaram como estavam.', _created;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.name = 'Líder') THEN
    RAISE NOTICE 'INS.01: não há função Líder com este nome; confira as permissões das novas.';
  END IF;

  PERFORM set_config('app.role_maintenance', 'off', true);
END;
$$;

-- cron.schedule com o mesmo nome substitui o job.
SELECT cron.schedule('ins01-registrations-expire', '* * * * *', 'SELECT private.registration_expire_due()');
SELECT cron.schedule('ins01-registration-sessions-purge', '* * * * *', 'SELECT private.registration_sessions_purge()');
