-- O bucket das imagens de escola e de evento (INS.02; DT-EE-29 de docs/specs/escolas-e-eventos.md, no
-- repositório apps-mci). Não é migration: o bucket é configuração do Storage, e não schema do app.
--
-- Público: a imagem abre pela URL, sem login. Sem política em storage.objects: ninguém lista, grava nem apaga
-- pela API. Só a Edge Function entity-image grava, com a chave secreta. O limite de 2 MB e os tipos repetem os
-- da função.
--
-- Produção: o "Deploy: banco" executa este arquivo depois das migrations.
-- Stack local (com o storage-api), depois de cada `supabase start` novo ou `supabase db reset`:
--   docker exec -i supabase_db_<projeto> psql -U postgres -X -q -v ON_ERROR_STOP=1 < supabase/storage/public-images.sql
--
-- Pode rodar de novo sem erro: repõe a configuração e não toca nos arquivos.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('public-images', 'public-images', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
   SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
