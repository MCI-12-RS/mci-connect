-- E2.14 PR 4 (tarefa 13): limpeza. Remove a dashboard_cells_by_type() (DT-05).
--
-- Só depois do promote do PR 2 do E2.14: o front de antes chamava a função; o de agora lê os
-- tipos das colunas cells_evangelistic, cells_discipleship e cells_macrocell do
-- dashboard_summary (E2.14 PR 1, só células ativas).
--
-- Guarda: nenhuma outra função de public ou private pode citar a função no corpo (prosrc
-- só tem o corpo; comentários de migration e COMMENT ON não contam). Idempotente: o DROP
-- usa IF EXISTS e a guarda exclui a própria função.

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname IN ('public', 'private') AND p.prosrc ~ 'dashboard_cells_by_type'
                AND p.oid IS DISTINCT FROM to_regprocedure('public.dashboard_cells_by_type()')) THEN
    RAISE EXCEPTION 'E2.14: ainda há função citando dashboard_cells_by_type.';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.dashboard_cells_by_type();
