import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

type OpeningRead<Data> = { state: "loading" } | { state: "failed" } | { state: "ready"; data: NonNullable<Data> };

/**
 * A leitura que abre um formulário de edição: a gravação manda todos os campos, então os valores partem do
 * que está gravado agora, e não do cache da tela (que outra pessoa pode já ter mudado). A consulta precisa
 * ser relida ao montar (`fresh`). Uma vez pronta, não volta a carregar: uma releitura, ou a falha dela, não
 * desmonta o formulário nem perde o que a pessoa digitou.
 */
export function useOpeningRead<Data>({ data, isSuccess, isError, isFetching, isFetchedAfterMount }: UseQueryResult<Data>): OpeningRead<Data> {
  const [opened, setOpened] = useState(false);
  const found = data !== null && data !== undefined;
  const fresh = found && isSuccess && isFetchedAfterMount;
  if (fresh && !opened) setOpened(true);
  if (found && (opened || fresh)) return { state: "ready", data };
  // Excluído nesse meio-tempo, a própria tela passa a dizer que não o encontrou.
  return { state: !isFetching && (isError || data === null) ? "failed" : "loading" };
}
