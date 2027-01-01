-- CON.01 (migration 5 de 5) — Em Consolidação: a permissão na função Administrador. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (GER-02; DT-EE-08).
--
-- "Gerenciar Consolidação" fica só com a Administrador até ser atribuída em Funções. Ela já a tem de fato
-- (active_permissions sai do enum, e is_system recebe todas); a linha só mantém role_permissions
-- coerente, como no E2.13 e no ESC.01. Nenhuma função nova é criada.
--
-- Pode rodar de novo sem erro.

DO $$
DECLARE
  _admin uuid := (SELECT r.id FROM public.roles r WHERE r.is_system);
BEGIN
  IF _admin IS NULL THEN
    RAISE EXCEPTION 'CON.01 (migration 5) depende do E2.02: não há função Administrador (is_system).';
  END IF;
  PERFORM set_config('app.role_maintenance', 'on', true);
  INSERT INTO public.role_permissions (role_id, permission)
  VALUES (_admin, 'manage_consolidation')
  ON CONFLICT DO NOTHING;
  PERFORM set_config('app.role_maintenance', 'off', true);
END;
$$;
