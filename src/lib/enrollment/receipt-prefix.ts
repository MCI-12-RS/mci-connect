// O prefixo do número do comprovante (INS-19), da escola e do evento. Sem React.

export const RECEIPT_PREFIX_TEXTS = {
  label: "Prefixo do comprovante",
  hint: "De 2 a 5 letras ou números. Vazio usa INS.",
  invalid: "Use de 2 a 5 letras sem acento ou números.",
} as const;

/** Vazio vale: o comprovante usa INS. */
export const receiptPrefixError = (value: string): string | undefined =>
  value.trim() === "" || /^[A-Z0-9]{2,5}$/i.test(value.trim()) ? undefined : RECEIPT_PREFIX_TEXTS.invalid;
