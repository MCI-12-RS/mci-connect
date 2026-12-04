// Os textos da exportação dos relatórios para Excel (E2.13, "Textos de tela" do Negócio e
// "Experiência (UX) > Textos"). Os textos dos filtros são os dos chips da lista (`filter-texts.ts`),
// os mesmos que o servidor grava no evento (`private.cell_report_export_labels`, DT-08).

import { formatCount } from "@/lib/format";
import { formatIsoDateBr } from "@/lib/dates/sao-paulo";

/** "1 semana", "13 semanas". */
export const weeksCountText = (count: number) => (count === 1 ? "1 semana" : `${formatCount(count)} semanas`);

/** "1 linha", "19.500 linhas". */
export const rowsCountText = (count: number) => (count === 1 ? "1 linha" : `${formatCount(count)} linhas`);

/** "15/11/2026 a 21/11/2026 (1 semana)": o período da aba "Informações" e do painel da Auditoria. */
export const weekRangeText = (start: string, end: string, count: number) =>
  `${formatIsoDateBr(start)} a ${formatIsoDateBr(end)} (${weeksCountText(count)})`;

export const EXPORT_TEXTS = {
  /** A ação na lista (P120): o nome acessível é o texto visível (UXD-10). */
  action: "Exportar para Excel",
  actionDescription: "Gera a planilha dos relatórios com os filtros aplicados.",
  refusals: {
    export_period_required: "Para exportar, informe o período (De e Até) ou use um atalho de semana.",
    export_period_too_long: "A exportação aceita até 13 semanas. Diminua o período.",
    export_period_not_started: "O período escolhido ainda não começou. Escolha um período até esta semana.",
  },
  failed: "Não foi possível exportar a planilha. Verifique a conexão e tente de novo.",
  forbidden: "Você não tem permissão para esta ação.",
  dialog: {
    title: "Exportar a planilha?",
    /** "A planilha terá 2 semanas, de 15/11/2026 a 28/11/2026, com os filtros aplicados." */
    weeks: (count: number, start: string, end: string) =>
      `A planilha terá ${weeksCountText(count)}, de ${formatIsoDateBr(start)} a ${formatIsoDateBr(end)}, com os filtros aplicados.`,
    partialWeeks: "As semanas entram inteiras, de domingo a sábado.",
    futureWeeks: "As semanas que ainda não começaram não entram.",
    otherFilters: "Outros filtros",
    none: "Nenhum",
    dataWarning: "Os dados vão sair do sistema. Guarde a planilha com cuidado.",
    confirm: "Exportar planilha",
    cancel: "Cancelar",
    generating: "Gerando a planilha…",
    stillGenerating: "Ainda gerando a planilha. Isso pode levar alguns segundos.",
    tryAgain: "Tentar de novo",
    close: "Fechar",
  },
  result: {
    success: "Planilha exportada.",
    /** "Relatorios_2026-11-15_a_2026-11-21.xlsx · 5 linhas". */
    file: (fileName: string, rows: number) => `${fileName} · ${rowsCountText(rows)}`,
    hint: "Se o arquivo não abriu, procure nos arquivos baixados pelo navegador.",
    downloadAgain: "Baixar de novo",
    downloadAgainLabel: (fileName: string) => `Baixar de novo a planilha ${fileName}`,
    empty: "Nenhuma célula para exportar com estes filtros.",
  },
  /** "Busca: “fé”", sempre por último (PO-UX-2). */
  searchFilter: (text: string) => `Busca: “${text}”`,
  /** O texto digitado que vai para o evento (DT-08): até 100 caracteres. */
  searchLabelMaxLength: 100,
} as const;

/** A planilha (RN-06, RN-09; "Textos de tela"). */
export const SPREADSHEET_TEXTS = {
  /** `Relatorios_2026-11-15_a_2026-11-21.xlsx`: sem acento nem espaço (P123). */
  fileName: (start: string, end: string) => `Relatorios_${start}_a_${end}.xlsx`,
  reportsSheet: "Relatórios",
  infoSheet: "Informações",
  columns: [
    "Semana",
    "Célula #",
    "G12",
    "Líder",
    "Endereço",
    "Bairro",
    "Situação",
    "Data/Hora",
    "Oferta",
    "Nº de participantes",
    "Nº de visitantes",
    "Observações",
    "Célula excluída",
  ],
  /** "15/11/2026 a 21/11/2026". */
  week: (start: string, end: string) => `${formatIsoDateBr(start)} a ${formatIsoDateBr(end)}`,
  situations: {
    held: "Célula realizada",
    not_held: "Não houve célula",
    not_sent: "Relatório não enviado",
    not_yet: "Ainda não ocorreu",
  },
  pastors: "Pastores",
  noG12: "—",
  deleted: "Sim",
  /** "Rua das Flores, 100". */
  address: (street: string, number: string) => (number ? `${street}, ${number}` : street),
  /** "motivo · observações" (coluna 12 em "Não houve célula"). */
  observationsSeparator: " · ",
  info: {
    period: "Período",
    filters: "Filtros",
    none: "Nenhum",
    /** Rótulo e valor em duas colunas: "Gerada por" | "Rita Moraes". */
    generatedBy: "Gerada por",
    /** "Gerada em" | "24/11/2026 às 21:00 (horário de Brasília)". */
    generatedAt: "Gerada em",
    generatedAtValue: (date: string, time: string) => `${date} às ${time} (horário de Brasília)`,
    situation: "Situação",
    situationMeanings: {
      held: "Célula realizada: o relatório da semana foi enviado, e a célula se reuniu.",
      not_held: "Não houve célula: o relatório da semana foi enviado com \"Não houve célula\".",
      not_sent: "Relatório não enviado: a reunião da semana já passou, e o relatório não foi enviado.",
      not_yet: "Ainda não ocorreu: só na semana atual; a reunião ainda não aconteceu.",
    },
    scope: (name: string) => `A planilha tem só o que ${name} vê no sistema.`,
  },
} as const;
