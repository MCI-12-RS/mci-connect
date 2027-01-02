// Os textos do bloco "Inscrição" (T6, PAD-EE-A), o mesmo na turma e no evento, e do link público. Sem React.

import { formatCount, formatCurrency } from "@/lib/format";
import type { TargetState } from "@/lib/enrollment/target";
import type { RegistrationKind } from "@/lib/registrations/price-rule";

export const ENROLLMENT_TEXTS = {
  // --- O grupo da turma (T5) ---
  group: "Inscrição pelo app",
  /** No evento, a inscrição é sempre pelo app. */
  eventGroup: "Inscrição",
  receive: "Receber inscrições pelo app",
  existingContinue: "As inscrições já feitas continuam.",
  mode: "Matrícula",
  modes: { automatic: "Automática", approval: "Com aprovação" },

  // --- Quem pode se inscrever ---
  who: "Quem pode se inscrever",
  gender: "Sexo",
  genders: { all: "Todos", M: "Homens", F: "Mulheres" },
  minAge: "Idade mínima",
  maxAge: "Idade máxima",
  acceptsGuests: "Aceita convidados",
  acceptsGuestsHint: "Desligado, só membros da igreja se inscrevem.",
  capacity: "Vagas",
  noLimit: "Vazio: sem limite.",
  deadline: "Inscrições até",
  deadlineHint: {
    event: "Vazio: até o início do evento.",
    class: "Vazio: até o primeiro dia de aula.",
  } satisfies Record<RegistrationKind, string>,
  changesNotice: "Mudanças valem para as próximas inscrições. Quem já se inscreveu mantém o valor.",

  // --- Valores (INS-04) ---
  pricing: "Valor",
  pricingOptions: { free: "Gratuito", paid: "Pago" },
  prices: "Valores",
  priceGroup: (position: number) => `Valor ${position}`,
  amount: "Valor",
  until: "Até",
  untilHint: "O dia escolhido está incluído. Só o último valor pode ficar sem data.",
  alreadyPast: "Já passou",
  removePrice: (position: number) => `Retirar o valor ${position}`,
  addPrice: "Adicionar valor",
  priceCount: (count: number, max: number) => `${count} de ${max}`,
  preview: "A pessoa vê hoje:",
  free: "Gratuito",
  /** "R$ 120,00 até 10/04 · depois, R$ 150,00". */
  currentPrice: (amount: string, until: string | null, next: string | null) =>
    [until ? `${amount} até ${until}` : amount, next ? `depois, ${next}` : null].filter(Boolean).join(" · "),
  closedToday: "Inscrições encerradas.",
  endsEarly: (date: string) =>
    `Depois de ${date}, não haverá valor e as inscrições serão encerradas. Deixe o último valor sem data para ir até o prazo.`,
  paymentsNotReady: "Os pagamentos ainda não foram configurados. Fale com o Administrador.",

  // --- Meios, parcelas e taxa ---
  methods: "Meios de pagamento",
  methodOptions: { pix: "Pix", credit_card: "Cartão de crédito" },
  maxInstallments: "Máximo de parcelas",
  maxInstallmentsPlaceholder: "Selecione",
  installments: (count: number) => `${count}x`,
  installmentsAbove: "Parcelar só acima de",
  feeMode: "Taxa",
  feeModes: { add: "Somada ao valor", absorb: "Por conta da igreja" },

  errors: {
    mode: "Escolha como a matrícula acontece.",
    age: "Informe uma idade de 0 a 120 anos.",
    ageOrder: "A idade máxima não pode ser menor que a mínima.",
    capacity: "Informe de 1 a 100.000 vagas.",
    deadlineTooLate: {
      event: "O prazo não pode passar do início do evento.",
      class: "O prazo não pode passar do fim das aulas.",
    } satisfies Record<RegistrationKind, string>,
    amount: "Informe um valor de R$ 0,00 a R$ 99.999,99.",
    methods: "Escolha pelo menos um meio de pagamento.",
    maxInstallments: "Informe o máximo de parcelas, de 1 a 12.",
    installmentsAbove: "Informe a partir de que valor se pode parcelar.",
    feeMode: "Escolha quem paga a taxa.",
  },

  states: {
    open: "Inscrições abertas",
    sold_out: "Esgotado",
    closed: "Inscrições encerradas",
    cancelled: "Cancelado",
  } satisfies Record<TargetState, string>,
  untilDay: (date: string) => `Inscrições até ${date}`,
  inConsolidation: "Em Consolidação",

  // --- O cancelamento em lote (INS-15) ---
  bulkCancel: {
    irreversible: "Não dá para desfazer.",
    counting: "Contando as inscrições…",
    countFailed: "Não foi possível contar as inscrições. Feche e tente de novo.",
    toCancel: (count: number) =>
      count === 0
        ? "Nenhuma inscrição será cancelada."
        : count === 1
          ? "1 inscrição será cancelada."
          : `${formatCount(count)} inscrições serão canceladas.`,
    studentsRemoved: (count: number) => (count === 1 ? "1 aluno sai da turma." : `${formatCount(count)} alunos saem da turma.`),
    /** Pagas: a devolução vem antes. */
    paidKept: (count: number) =>
      count === 1
        ? "1 paga continua confirmada até você devolver o valor."
        : `${formatCount(count)} pagas continuam confirmadas até você devolver o valor.`,
    approvedKept: (count: number) =>
      count === 1 ? "1 inscrição de aluno aprovado continua." : `${formatCount(count)} inscrições de alunos aprovados continuam.`,
    busy: "Cancelando…",
  },

  // --- O resumo na turma (T7) ---
  summary: {
    what: "o resumo das inscrições",
    state: "Situação",
    price: "Valor",
    deadline: "Último dia",
    seats: "Vagas ocupadas",
    seatsOf: (occupied: number, capacity: number | null) =>
      capacity === null ? `${formatCount(occupied)} (sem limite)` : `${formatCount(occupied)} de ${formatCount(capacity)}`,
    registrations: "Inscrições",
    confirmed: (count: number) => `${formatCount(count)} ${count === 1 ? "confirmada" : "confirmadas"}`,
    pendingPayment: (count: number) => `${formatCount(count)} aguardando pagamento`,
    awaitingApproval: (count: number) => `${formatCount(count)} aguardando aprovação`,
    pendingEnrollment: (count: number) => `${formatCount(count)} com matrícula pendente`,
    noPrice: "Sem valor em vigor",
  },

  // --- O link público (T7 e T12) ---
  copyLink: "Copiar link de inscrição",
  linkCopied: "Link copiado.",
  copyFailedTitle: "Não foi possível copiar o link",
  copyFailed: "Copie o endereço abaixo.",
  link: "Link de inscrição",
  openPage: "Abrir página de inscrição",
  configWhat: "a configuração das inscrições",
  /** Na página da escola, o mesmo formato com a turma no nome acessível. */
  openPageLabel: (name: string) => `Abrir página de inscrição da turma ${name}`,
} as const;

/** "Gratuito" ou "R$ 50,00". */
export const amountText = (amount: number): string => (amount === 0 ? ENROLLMENT_TEXTS.free : formatCurrency(amount));
