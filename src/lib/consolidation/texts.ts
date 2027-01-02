// Os textos de "Em Consolidação" (T19, GER-07).

export const IN_CONSOLIDATION_LABEL = "Em Consolidação";

export const CONSOLIDATION_TEXTS = {
  title: IN_CONSOLIDATION_LABEL,
  subtitle: "Pessoas que chegaram por uma inscrição e ainda não são membros.",
  /** "Não foi possível carregar {…}." */
  what: "as pessoas em consolidação",
  search: "Buscar",
  searchPlaceholder: "Buscar pelo nome",
  source: "Origem",
  sourceChip: (label: string) => `Origem: ${label}`,
  count: ["pessoa", "pessoas"] as [string, string],
  empty: "Ninguém em consolidação.",
  emptyFiltered: "Nenhuma pessoa encontrada com estes filtros.",
  since: (date: string) => `Desde ${date}`,
  noContact: "Sem celular e sem e-mail",
  caption: "Pessoas em consolidação",
  columns: { name: "Nome", contact: "Contato", source: "Origem", since: "Desde", actions: "Ações" },
  actionsLabel: (name: string) => `Ações de ${name}`,
  actions: { edit: "Editar dados", schools: "Escolas", delete: "Excluir" },
  concludeLabel: (name: string) => `Concluir consolidação de ${name}`,
  unnamed: "Pessoa sem nome",
  conclude: {
    title: "Concluir consolidação",
    person: "Pessoa",
    leader: "Líder *",
    leaderPlaceholder: "Selecione o líder",
    noLeaders: "Nenhum membro encontrado",
    consequence:
      "O cadastro é o mesmo. Turmas, presenças e certificações continuam, e a pessoa passa a contar como membro, com conta de acesso.",
    leaderRequired: "Escolha o líder para concluir a consolidação.",
    submit: "Concluir consolidação",
    busy: "Concluindo…",
    done: "Consolidação concluída.",
  },
  edit: {
    title: "Editar dados",
    done: "Dados atualizados.",
    /** O mesmo texto do servidor (`consolidation_person_not_found`). */
    gone: "Esta pessoa não está mais em consolidação.",
    loadWhat: "os dados da pessoa",
    /** O grupo Identificação de quem não vê os dados sensíveis: sem o CPF. */
    contactHint: "A pessoa entra no sistema com o celular ou o e-mail.",
  },
  delete: {
    title: (name: string) => `Excluir o cadastro de ${name}?`,
    lines: ["A pessoa sai da lista Em Consolidação. Um administrador pode restaurar o cadastro depois."],
    confirm: "Excluir cadastro",
    busy: "Excluindo…",
    done: "Cadastro excluído.",
    blockedTitle: (name: string) => `Não é possível excluir ${name}`,
    blocked: "Há inscrição ativa ou matrícula em andamento em:",
    blockedHelp: "Cancele a inscrição, defina a situação ou remova a pessoa da turma antes.",
  },
} as const;
