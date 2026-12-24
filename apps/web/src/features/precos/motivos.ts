import type { Entry, Motivo } from './agrupar.js'

/**
 * As palavras para o que falta ao lado de um preço, e para o que ele supõe.
 *
 * A tela tinha uma só: "não publicado". Ela estava em 481 modelos do fal que tinham
 * preço publicado, só que por token, por segundo de GPU ou numa frase que ninguém
 * daqui lia. Dizer que o outro esconde o preço quando fomos nós que não lemos é a
 * pior mentira que um índice de preço pode contar.
 */

/** Na célula, onde estaria o número. */
export const NO_LUGAR_DO_PRECO: Record<Motivo, string> = {
  not_published: 'não publicado',
  published_not_parsed: 'não cobra por imagem',
  billed_per_token: 'cobra por token',
  billed_by_time: 'cobra por segundo',
  not_verified: 'não verificado',
  size_not_offered: 'não faz este tamanho',
  vencido: 'preço vencido',
}

/** Depois de uma contagem: "31 cobram por token". */
export const COM_CONTAGEM: Record<Motivo, string> = {
  not_published: 'não têm preço publicado',
  published_not_parsed: 'cobram por outra coisa: por camada, por lote, por bloco de megapixels',
  billed_per_token: 'cobram por token, e o provedor não diz quantos uma imagem gasta',
  billed_by_time: 'cobram por segundo de GPU',
  not_verified: 'têm um preço que a própria página põe em dúvida',
  size_not_offered: 'não têm preço para este tamanho',
  vencido: 'têm um preço lido há mais de 30 dias',
}

/**
 * O que está dentro do número além do tamanho.
 *
 * `4 passos`, `modo TURBO`, `com 1 imagem de entrada`. Sem isto, US$ 2 do FLUX.1
 * [schnell] e US$ 9 do [dev] parecem o mesmo trabalho por dois preços.
 */
export function suposicoes(o: Entry): string[] {
  const { steps = null, mode = null, inputImage = false } = o.assumes ?? {}
  return [
    ...(steps === null ? [] : [steps === 1 ? '1 passo' : `${steps} passos`]),
    ...(mode === null ? [] : [`modo ${mode}`]),
    ...(inputImage ? ['com 1 imagem de entrada'] : []),
  ]
}

/** Quantos modelos ficam fora do ranking por cada motivo, do mais comum ao mais raro. */
export function contarMotivos(motivos: Iterable<Motivo | null>): Array<[Motivo, number]> {
  const contagem = new Map<Motivo, number>()
  for (const motivo of motivos) {
    if (motivo !== null) contagem.set(motivo, (contagem.get(motivo) ?? 0) + 1)
  }
  return [...contagem].sort(([, a], [, b]) => b - a)
}
