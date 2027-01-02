-- INS.02 (migration 3 de 3) — Auditoria: o evento da transação, sempre pelo índice do registro. Ver
-- docs/specs/escolas-e-eventos.md no repositório apps-mci (EVT-06) e a DT-08 e a DT-24 do E2.05.
--
-- Numa gravação de milhares de registros (o cancelamento de um evento grande), o planejador às vezes trocava o
-- índice do registro pelo de data e relia, a cada registro, os eventos já gravados pela mesma transação. A soma
-- com o intervalo zero não muda o valor comparado, mas tira a condição do índice de data. É a única mudança
-- sobre as definições vigentes (E2.05), nas duas funções que fazem essa busca: a audit_tx_event e a
-- audit_tx_event_action. A medida está em supabase/tests/volume/ins01_volume.psql.
--
-- Pode rodar de novo sem erro.

CREATE OR REPLACE FUNCTION private.audit_tx_event(_entity public.event_entity, _id uuid)
RETURNS public.events
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.*
    FROM public.events e
   WHERE e.entity = _entity
     AND e.entity_id = _id
     AND e.tx_id = pg_current_xact_id_if_assigned()
     AND e.occurred_at + interval '0' >= statement_timestamp()
   ORDER BY e.seq DESC
   LIMIT 1
   FOR UPDATE
$$;

CREATE OR REPLACE FUNCTION private.audit_tx_event_action(_entity public.event_entity, _id uuid)
RETURNS public.event_action
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.action
    FROM public.events e
   WHERE e.entity = _entity
     AND e.entity_id = _id
     AND e.tx_id = pg_current_xact_id_if_assigned()
     AND e.occurred_at + interval '0' >= statement_timestamp()
   ORDER BY e.seq DESC
   LIMIT 1
$$;
