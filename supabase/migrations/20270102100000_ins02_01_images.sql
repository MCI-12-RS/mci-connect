-- INS.02 (migration 1 de 3) — Imagens de escola e de evento. Ver docs/specs/escolas-e-eventos.md no
-- repositório apps-mci (ESC-40, EVT-04; DT-EE-29).
--
-- O arquivo fica no bucket público public-images, criado por supabase/storage/public-images.sql (o "Deploy:
-- banco" o executa; nunca uma migration). Só a Edge Function entity-image grava nele. Aqui fica o registro de
-- cada envio, que é o que as RPCs de escola e de evento aceitam como imagem.
--
-- O caminho é <tipo>/<uuid aleatório>.<extensão>: schools/… ou events/…. O tipo é imposto pelo CHECK de cada
-- tabela; quem enviou e a existência do envio, pela private.image_path_assert.
--
--   entity_image_authorize(_kind)                     a sessão de quem envia: o id do cadastro, ou 42501
--   entity_image_register(_kind, _format, _member_id) service_role: registra antes do envio e devolve o caminho
--   entity_image_orphans_claim(_limit)                service_role: marca e devolve as órfãs a apagar do bucket
--   entity_image_orphans_done(_paths)                 service_role: apaga o registro das que saíram do bucket
--
-- ÓRFÃS: enviadas há mais de 24 horas e sem escola nem evento (inclusive excluídos) que as use. As duas tabelas
-- são conferidas porque o evento duplicado usa o mesmo arquivo do original. Salvar segura a linha do registro
-- com FOR SHARE, e a limpeza só marca a que consegue travar, conferindo o uso depois da trava: ou a imagem é
-- salva e fica, ou é marcada e quem salva recebe image_not_found. A marca vem antes de apagar o arquivo; se a
-- função parar no meio, a próxima limpeza devolve a mesma imagem.
--
-- Pode rodar de novo sem erro.

-- schools e church_events já estão em uso: não fica na fila por uma transação longa.
SET lock_timeout = '5s';

-- ===========================================================================
-- 1. O registro dos envios
-- ===========================================================================
CREATE TABLE IF NOT EXISTS private.uploaded_images (
  path         text PRIMARY KEY
               CONSTRAINT uploaded_images_path_check CHECK (path ~ '^(schools|events)/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  uploaded_by  uuid NOT NULL REFERENCES public.members (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  discarded_at timestamptz
);
CREATE INDEX IF NOT EXISTS uploaded_images_uploaded_by_idx ON private.uploaded_images (uploaded_by);
CREATE INDEX IF NOT EXISTS uploaded_images_created_at_idx ON private.uploaded_images (created_at);

ALTER TABLE private.uploaded_images ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.uploaded_images FROM PUBLIC, anon, authenticated, service_role;

-- Até aqui nenhuma imagem podia ser gravada: as duas colunas estão vazias.
ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_image_path_check;
ALTER TABLE public.schools ADD CONSTRAINT schools_image_path_check
  CHECK (image_path ~ '^schools/[0-9a-f-]{36}\.(jpg|png|webp)$');
ALTER TABLE public.church_events DROP CONSTRAINT IF EXISTS church_events_image_path_check;
ALTER TABLE public.church_events ADD CONSTRAINT church_events_image_path_check
  CHECK (image_path ~ '^events/[0-9a-f-]{36}\.(jpg|png|webp)$');

CREATE INDEX IF NOT EXISTS schools_image_path_idx ON public.schools (image_path) WHERE image_path IS NOT NULL;
CREATE INDEX IF NOT EXISTS church_events_image_path_idx ON public.church_events (image_path) WHERE image_path IS NOT NULL;

RESET lock_timeout;

-- ===========================================================================
-- 2. Quem usa a imagem
-- ===========================================================================
CREATE OR REPLACE FUNCTION private.image_in_use(_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.schools s WHERE s.image_path = _path)
      OR EXISTS (SELECT 1 FROM public.church_events e WHERE e.image_path = _path)
$$;

-- Aceita vazio, a que já estava e a enviada por quem salva ou já em uso (o evento duplicado leva a imagem do
-- original, enviada por outra pessoa). VOLATILE: trava a linha.
CREATE OR REPLACE FUNCTION private.image_path_assert(_value text, _current text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _owner uuid;
BEGIN
  IF _value IS NULL OR _value IS NOT DISTINCT FROM _current THEN
    RETURN;
  END IF;
  SELECT i.uploaded_by INTO _owner
    FROM private.uploaded_images i
   WHERE i.path = _value AND i.discarded_at IS NULL
     FOR SHARE;
  IF _owner IS NULL
     OR (_owner IS DISTINCT FROM public.viewer_member_id() AND NOT private.image_in_use(_value)) THEN
    PERFORM public._del_raise('image_not_found', 'Não foi possível usar esta imagem. Envie a imagem de novo.',
                              '{"field": "image_path"}');
  END IF;
END;
$$;

-- ===========================================================================
-- 3. As RPCs da entity-image
-- ===========================================================================
-- _kind: school ou event. O portão vem antes de tudo, nas duas funções chamadas.
CREATE OR REPLACE FUNCTION public.entity_image_authorize(_kind text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _kind = 'school' THEN
    RETURN private.school_assert_manager();
  END IF;
  RETURN private.registration_assert_manager(CASE WHEN _kind = 'event' THEN 'event'::public.registration_target END);
END;
$$;

CREATE OR REPLACE FUNCTION public.entity_image_register(_kind text, _format text, _member_id uuid)
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO private.uploaded_images (path, uploaded_by)
  VALUES (CASE _kind WHEN 'school' THEN 'schools' WHEN 'event' THEN 'events' END
            || '/' || gen_random_uuid()
            || CASE _format WHEN 'jpeg' THEN '.jpg' WHEN 'png' THEN '.png' WHEN 'webp' THEN '.webp' END,
          _member_id)
  RETURNING path
$$;

CREATE OR REPLACE FUNCTION public.entity_image_orphans_claim(_limit integer DEFAULT 20)
RETURNS text[]
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _locked text[];
  _claimed text[];
BEGIN
  SELECT array_agg(x.path) INTO _locked
    FROM (SELECT i.path FROM private.uploaded_images i
           WHERE i.created_at < now() - interval '24 hours' AND NOT private.image_in_use(i.path)
           ORDER BY i.created_at, i.path
           LIMIT least(greatest(coalesce(_limit, 20), 1), 100)
             FOR UPDATE SKIP LOCKED) x;
  -- Outro comando, com a trava na mão: vê a escola ou o evento salvo enquanto a busca acima rodava.
  WITH claimed AS (
    UPDATE private.uploaded_images i SET discarded_at = coalesce(i.discarded_at, now())
     WHERE i.path = ANY (_locked) AND NOT private.image_in_use(i.path)
    RETURNING i.path)
  SELECT array_agg(c.path ORDER BY c.path) INTO _claimed FROM claimed c;
  RETURN coalesce(_claimed, '{}');
END;
$$;

CREATE OR REPLACE FUNCTION public.entity_image_orphans_done(_paths text[])
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM private.uploaded_images i WHERE i.path = ANY (_paths) AND i.discarded_at IS NOT NULL
$$;

-- ===========================================================================
-- 4. Privilégios
-- ===========================================================================
REVOKE ALL ON FUNCTION private.image_in_use(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.image_path_assert(text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.entity_image_authorize(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_image_authorize(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.entity_image_register(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.entity_image_orphans_claim(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.entity_image_orphans_done(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_image_register(text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.entity_image_orphans_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.entity_image_orphans_done(text[]) TO service_role;
