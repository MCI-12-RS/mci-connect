// O estado da lista "Em Consolidação" na URL (T19; P50): `source`, ao lado de `q`, `page` e `size`.

import type { FilterChip } from "@/lib/filters/chips";
import { oneOf, readListParam, setParam, writeList } from "@/lib/filters/url";
import { CONSOLIDATION_SOURCES, REGISTRATION_SOURCE_LABELS, type ConsolidationSource } from "./sources";
import { CONSOLIDATION_TEXTS as TEXTS } from "./texts";

export const CONSOLIDATION_PATH = "/consolidation";

const SOURCE_PARAM = "source";
const isSource = oneOf<ConsolidationSource>(CONSOLIDATION_SOURCES);

export const CONSOLIDATION_SOURCE_OPTIONS = CONSOLIDATION_SOURCES.map((value) => ({
  value,
  label: REGISTRATION_SOURCE_LABELS[value],
}));

/** As origens da URL, na ordem das opções; os valores inválidos não são aplicados. */
export function readConsolidationSources(params: URLSearchParams): ConsolidationSource[] {
  return readListParam(params, SOURCE_PARAM, isSource, CONSOLIDATION_SOURCES);
}

/** Grava as origens e volta para a página 1. */
export function writeConsolidationSources(params: URLSearchParams, sources: readonly ConsolidationSource[]): URLSearchParams {
  const next = new URLSearchParams(params);
  setParam(next, SOURCE_PARAM, writeList(CONSOLIDATION_SOURCES.filter((source) => sources.includes(source))));
  next.delete("page");
  return next;
}

/** Um chip por origem. */
export function consolidationSourceChips(sources: readonly ConsolidationSource[]): FilterChip<ConsolidationSource>[] {
  return sources.map((source) => ({ key: source, text: TEXTS.sourceChip(REGISTRATION_SOURCE_LABELS[source]) }));
}
