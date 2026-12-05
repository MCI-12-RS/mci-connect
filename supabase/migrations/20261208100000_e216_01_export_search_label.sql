-- E2.16 (dívida do E2.13): o texto "Busca: “…”" do evento "Exportação" sai da busca aplicada.
-- Spec: docs/specs/e2-13-exportacao-excel.md (RN-11; DT-08, atualizada no E2.16).
--
-- Antes, o texto vinha do _search_label mandado pela tela, sem conferência: pela API, o evento podia
-- registrar uma busca diferente da que valeu. Agora:
--   - private.cell_report_export_search_patterns(texto) é o espelho de toSearchPatterns
--     (src/lib/search.ts): os padrões ILIKE que a tela manda para aquele texto;
--   - o texto digitado vale só quando os padrões dele são exatamente os aplicados (os 5 primeiros não
--     vazios de _search, como na cell_report_filter_normalize). Senão, o texto é montado no servidor a
--     partir dos padrões aplicados (sem os % das pontas e sem os escapes), com até 100 caracteres.
-- A assinatura da cell_reports_export não muda: _search_label continua, como sugestão de apresentação
-- (maiúsculas e acentos do que a pessoa digitou). A tabela de casos report-export-cases.json confere
-- o espelho com a tela (Vitest) e com o banco (pgTAP e213_02_cases).
-- Roda de novo sem erro (CREATE OR REPLACE).

-- ===========================================================================
-- 0. Guarda: o E2.13 precisa estar aplicado.
-- ===========================================================================
DO $$
BEGIN
  IF to_regprocedure('private.cell_report_export_labels(uuid, uuid[], uuid[], text[], boolean, text[], text)') IS NULL
     OR to_regprocedure('public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean)') IS NULL THEN
    RAISE EXCEPTION 'E2.16: falta o E2.13 (cell_report_export_labels e cell_reports_export).';
  END IF;
END $$;

-- ===========================================================================
-- 1. O espelho de toSearchPatterns (src/lib/search.ts)
-- ===========================================================================
-- Os primeiros 100 caracteres, sem acento e em minúsculas (search_normalize), divididos por espaço;
-- termo só de dígitos e pontuação de documento vale pelos dígitos; pontuação nas pontas sai; o "*" sai
-- e "\", "%" e "_" são escapados; sem vazios e sem repetidos, na ordem; no máximo 5; "%termo%".
CREATE OR REPLACE FUNCTION private.cell_report_export_search_patterns(_text text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(array_agg('%' || t.term || '%' ORDER BY t.first), '{}')
    FROM (SELECT e.term, min(e.i) AS first
            FROM (SELECT w.i,
                         regexp_replace(replace(
                           CASE WHEN w.word ~ '^[0-9./()-]+$' AND w.word ~ '[0-9]'
                                THEN regexp_replace(w.word, '[^0-9]', '', 'g')
                                ELSE regexp_replace(w.word, '^[][(){}"''“”‘’,;:!?]+|[][(){}"''“”‘’,;:!?]+$', '', 'g')
                           END, '*', ''), '([\\%_])', '\\\1', 'g') AS term
                    FROM regexp_split_to_table(public.search_normalize(left(_text, 100)), '\s+')
                         WITH ORDINALITY AS w(word, i)) e
           WHERE e.term <> ''
           GROUP BY e.term
           ORDER BY min(e.i)
           LIMIT 5) t
$$;

-- ===========================================================================
-- 2. Os textos dos filtros, com a busca conferida (RN-11; DT-08)
-- ===========================================================================
-- Igual à do E2.13, menos a busca: o texto digitado (aparado, até 100 caracteres) só quando os padrões
-- dele são os aplicados; senão, os termos dos padrões aplicados.
CREATE OR REPLACE FUNCTION private.cell_report_export_labels(
  _cell_id uuid, _leader_ids uuid[], _g12_ids uuid[], _types text[], _held boolean,
  _search text[], _search_label text)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  _labels text[] := '{}';
  _cell record;
  _patterns text[];
  _text text;
BEGIN
  IF _cell_id IS NOT NULL THEN
    SELECT ci.leader_name, ci.meeting_day, ci.meeting_time INTO _cell
      FROM public.cell_identity(_cell_id) ci LIMIT 1;
    IF FOUND THEN
      _labels := _labels || concat_ws(' · ',
                   'Célula de ' || coalesce(nullif(_cell.leader_name, ''), 'Membro sem nome'),
                   nullif(_cell.meeting_day, ''),
                   to_char(_cell.meeting_time, 'HH24:MI'));
    ELSE
      _labels := _labels || 'Célula indisponível'::text;
    END IF;
  END IF;

  _labels := _labels || coalesce((
    SELECT array_agg('Líder: ' || coalesce(n.name, 'Pessoa indisponível') ORDER BY w.ord)
      FROM unnest(public.first_distinct_ids(_leader_ids, 10)) WITH ORDINALITY AS w(wid, ord)
      LEFT JOIN public.cell_report_filter_names('leader', _leader_ids) n ON n.id = w.wid), '{}');
  _labels := _labels || coalesce((
    SELECT array_agg('G12: ' || coalesce(n.name, 'Pessoa indisponível') ORDER BY w.ord)
      FROM unnest(public.first_distinct_ids(_g12_ids, 10)) WITH ORDINALITY AS w(wid, ord)
      LEFT JOIN public.cell_report_filter_names('g12', _g12_ids) n ON n.id = w.wid), '{}');

  _labels := _labels || coalesce((
    SELECT array_agg('Tipo: ' || t.x ORDER BY t.ord)
      FROM (SELECT x, min(i) AS ord FROM unnest(_types) WITH ORDINALITY AS u(x, i)
             WHERE x = ANY (public.cell_types()) GROUP BY x) t), '{}');

  IF _held IS NOT NULL THEN
    _labels := _labels || ('Reunião: ' || CASE WHEN _held THEN 'Célula realizada' ELSE 'Não houve célula' END);
  END IF;

  -- Os padrões aplicados: os mesmos da cell_report_filter_normalize (os 5 primeiros não vazios).
  _patterns := (SELECT array_agg(s.p ORDER BY s.i)
                  FROM (SELECT t.p, t.i FROM unnest(_search) WITH ORDINALITY t(p, i)
                         WHERE coalesce(t.p, '') <> '' ORDER BY t.i LIMIT 5) s);
  IF _patterns IS NOT NULL THEN
    _text := left(regexp_replace(coalesce(_search_label, ''), '^\s+|\s+$', '', 'g'), 100);
    IF _text = '' OR private.cell_report_export_search_patterns(_text) IS DISTINCT FROM _patterns THEN
      _text := left(array_to_string(ARRAY(
                 SELECT regexp_replace(regexp_replace(p.x, '^%(.*)%$', '\1'), '\\(.)', '\1', 'g')
                   FROM unnest(_patterns) WITH ORDINALITY AS p(x, i) ORDER BY p.i), ' '), 100);
    END IF;
    _labels := _labels || ('Busca: “' || _text || '”');
  END IF;
  RETURN _labels;
END $$;

-- ===========================================================================
-- 3. Privilégios e pós-condições
-- ===========================================================================
ALTER FUNCTION private.cell_report_export_search_patterns(text) OWNER TO postgres;
ALTER FUNCTION private.cell_report_export_labels(uuid, uuid[], uuid[], text[], boolean, text[], text) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.cell_report_export_search_patterns(text),
  private.cell_report_export_labels(uuid, uuid[], uuid[], text[], boolean, text[], text)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.cell_reports_export(text[], text, uuid, uuid[], uuid[], date, date, text[], boolean) IS
  'E2.13: a planilha dos relatórios com os filtros da lista (as linhas em jsonb) e o evento "Exportação" numa transação. '
  '_search_label é só a apresentação do texto digitado: vale quando dá os mesmos padrões de _search (E2.16); '
  'senão, o texto da busca sai dos padrões aplicados. Ver o spec, "Contratos".';

DO $$
DECLARE
  _p regprocedure;
BEGIN
  FOREACH _p IN ARRAY ARRAY[
    'private.cell_report_export_search_patterns(text)'::regprocedure,
    'private.cell_report_export_labels(uuid, uuid[], uuid[], text[], boolean, text[], text)'::regprocedure] LOOP
    IF (SELECT prosecdef FROM pg_proc WHERE oid = _p)
       OR has_function_privilege('anon', _p, 'EXECUTE')
       OR has_function_privilege('authenticated', _p, 'EXECUTE')
       OR has_function_privilege('service_role', _p, 'EXECUTE') THEN
      RAISE EXCEPTION 'E2.16: modo de segurança ou privilégios diferentes do desenho (%).', _p;
    END IF;
  END LOOP;
  -- O espelho dá os padrões da tela nos casos de referência.
  IF private.cell_report_export_search_patterns('  Fé  (Ana) ana 123.456-78 50% a_b ') IS DISTINCT FROM
     ARRAY['%fe%', '%ana%', '%12345678%', '%50\%%', '%a\_b%'] THEN
    RAISE EXCEPTION 'E2.16: cell_report_export_search_patterns diferente de toSearchPatterns.';
  END IF;
END $$;
