// Texto que o banco aceita guardar. Módulo puro (sem Deno nem import remoto),
// testado pelo Vitest.

// Caracteres que o Postgres não guarda num texto: U+0000 e as metades de par
// UTF-16 (*surrogates*) isoladas, que não têm UTF-8.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

/**
 * O texto chega ao banco como veio (E3, DA-1)? Falso com U+0000 ou com um
 * *surrogate* isolado: o banco não aceita o texto. Na `sign-in`, a função
 * responde como senha errada, sem contar nem registrar (o legado também não
 * calculava o MD5 dessa senha); na `registration-public`, como pedido inválido.
 */
export function isWellFormedText(value: string): boolean {
  return !value.includes('\u0000') && !LONE_SURROGATE.test(value)
}
