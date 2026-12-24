import type { Locale } from '../price-index/money.js'

/**
 * The sentences that arrive already written: why a price is missing, what a price leaves
 * out, what to know about a provider. The collectors and the database keep them in
 * English, and there are few of them, so the English sentence is the key.
 *
 * One that is not here yet is shown in English and marked as English, so a screen reader
 * does not read it with a Portuguese voice. A test runs every sentence of the recorded
 * answers through this table.
 */
const PORTUGUESE: Readonly<Record<string, string>> = {
  // Why there is no price.
  'billed per second of GPU time, so the cost depends on how long a run takes':
    'cobrado por segundo de GPU, então o custo depende de quanto tempo a execução leva',
  'billed per second of computing, so the cost depends on how long a run takes':
    'cobrado por segundo de processamento, então o custo depende de quanto tempo a execução leva',
  'billed per generation, and one generation can return several images':
    'cobrado por geração, e uma geração pode devolver várias imagens',
  'billed per block of output megapixels, and the output size comes from the picture you send':
    'cobrado por bloco de megapixels de saída, e o tamanho da saída vem da imagem que você envia',
  'billed per processed megapixel, and the page does not say if your picture counts':
    'cobrado por megapixel processado, e a página não diz se a sua imagem conta',
  'the price depends on the size and number of the pictures you send':
    'o preço depende do tamanho e da quantidade de imagens que você envia',
  'billed per output token, and the tokens-per-image figure is not recorded yet':
    'cobrado por token de saída, e ainda não se sabe quantos tokens uma imagem gasta',
  'billed per token, and the page does not say how many tokens one image takes':
    'cobrado por token, e a página não diz quantos tokens uma imagem gasta',
  'billed per layer returned, not per image': 'cobrado por camada devolvida, não por imagem',
  'billed per SVG file, not per image': 'cobrado por arquivo SVG, não por imagem',
  'billed per member of an ensemble, which is chosen on each run':
    'cobrado por membro do conjunto, que é escolhido a cada execução',
  'the price is for a panorama or a long page, not for one image':
    'o preço é de um panorama ou de uma página longa, não de uma imagem',
  'the price depends on how many texture maps the run returns':
    'o preço depende de quantos mapas de textura a execução devolve',
  'there is a fee per request on top of the price per image':
    'há uma taxa por pedido além do preço por imagem',
  'the price is a sum of several parts': 'o preço é a soma de várias partes',
  'the amount is not one this index can store': 'o valor não cabe neste índice',
  'the price comes with a condition this index does not know how to read':
    'o preço vem com uma condição que este índice não sabe ler',
  'the price is written in words this index does not know how to read yet':
    'o preço está escrito de um jeito que este índice ainda não sabe ler',
  'the page says it is free for a limited time, and also shows a price':
    'a página diz que é grátis por tempo limitado, e também mostra um preço',
  'the price is quoted at a size this index has not seen before':
    'o preço é dado em um tamanho que este índice nunca viu',
  'the tokens and the dollars on the page do not give the same price':
    'os tokens e os dólares da página não dão o mesmo preço',
  'the price depends on the size, and the page no longer says how':
    'o preço depende do tamanho, e a página não diz mais como',
  'the model page has no price on it': 'a página do modelo não tem preço',
  'fal hides the price of this model': 'a fal esconde o preço deste modelo',
  'the list has no price for the images it makes':
    'a lista não tem preço para as imagens que ele faz',
  'no collection has recorded a price for this model':
    'nenhuma leitura registrou um preço deste modelo',
  'billed per step, and how many steps this model takes is not recorded':
    'cobrado por passo, e não se sabe quantos passos este modelo usa',
  'the last reading came from a version that misread some prices; collect again':
    'a última leitura veio de uma versão que lia alguns preços errado; leia de novo',

  // What a price leaves out.
  'the prompt is billed per token on top, and the total is rounded up to $0.0001':
    'o prompt é cobrado por token à parte, e o total é arredondado para cima em US$ 0,0001',
  'from the pricing section of the page, not from its headline; how a partial megapixel is billed is not said':
    'da seção de preços da página, não da manchete; ela não diz como cobra um megapixel incompleto',
  'the output image only; what goes in is billed per token on top':
    'só a imagem de saída; o que entra é cobrado por token à parte',
  'one run returns five texture maps': 'uma execução devolve cinco mapas de textura',
  'the provider calls this price tentative; pictures after the first cost extra':
    'o provedor chama este preço de provisório; imagens depois da primeira custam a mais',
  'the provider calls this price tentative': 'o provedor chama este preço de provisório',
  'the page does not say how a partial megapixel is billed':
    'a página não diz como cobra um megapixel incompleto',

  // What to know about a provider before storing a key.
  'Output URLs and the prediction record are deleted after one hour. No billing API: the ledger is an estimate for this provider, and the screen says so.':
    'As URLs de saída e o registro da execução são apagados depois de uma hora. Não há API de cobrança: o extrato deste provedor é uma estimativa, e a tela diz isso.',
  'Returns the exact cost per request when includeCost is set.':
    'Devolve o custo exato de cada pedido quando includeCost está ligado.',
  'Generated images expire after TEN MINUTES. A late worker loses an image that was already paid for.':
    'As imagens geradas expiram em DEZ MINUTOS. Um processo atrasado perde uma imagem que já foi paga.',
  'Image models may require organization verification with a government ID before a valid key is accepted.':
    'Os modelos de imagem podem exigir a verificação da organização com documento oficial antes de aceitar uma chave válida.',
  'Every generated image carries a SynthID watermark: invisible, not removable and not optional.':
    'Toda imagem gerada leva a marca SynthID: invisível, impossível de remover e obrigatória.',
  'A new account gets 2 concurrent tasks and 5 predictions per minute, which will queue a fan-out rather than run it.':
    'Uma conta nova tem 2 tarefas ao mesmo tempo e 5 execuções por minuto: um disparo em vários modelos entra em fila.',
  'Its CDN answers 403 to a blank User-Agent, which loses an image that was already paid for.':
    'A CDN responde 403 a um User-Agent vazio, e com isso se perde uma imagem que já foi paga.',
  'The only one with full OpenAI-compatible image endpoints, so it is the canonical adapter the others are described as deviations from.':
    'O único com rotas de imagem totalmente compatíveis com a OpenAI; os outros adaptadores são descritos a partir dele.',
  'Sending Authorization and x-api-key together returns 401.':
    'Mandar Authorization e x-api-key juntos devolve 401.',
  'DISCONTINUED. The changelog dated 2026-06-10 says image generation is deprecated. The HTTP route still answers 401, so a naive health check would call it healthy.':
    'DESCONTINUADO. O changelog de 10/06/2026 encerra a geração de imagem. A rota ainda responde 401, então uma checagem ingênua diria que está tudo bem.',
  'Prices are published per output token, not per image, so they are not directly comparable until a tokens-per-image figure is recorded for each model.':
    'Os preços são publicados por token de saída, não por imagem, e só dá para comparar quando se souber quantos tokens cada modelo gasta.',
}

/** The ones with a value inside. */
const PATTERNS: ReadonlyArray<readonly [RegExp, (...values: string[]) => string]> = [
  [
    /^billed in a unit the page does not explain \("(.+)"\)$/,
    (unit) => `cobrado em uma unidade que a página não explica ("${unit}")`,
  ],
  [
    /^a (\d+)% promotion is running, and the page does not say if the price already includes it$/,
    (percent) => `há uma promoção de ${percent}%, e a página não diz se o preço já a inclui`,
  ],
  [
    /^with style references it costs (\$[\d.]+)$/,
    (usd) => `com referências de estilo custa ${br(usd)}`,
  ],
  [/^with a prompt it costs (\$[\d.]+)$/, (usd) => `com um prompt custa ${br(usd)}`],
  [/^a vector style costs (\$[\d.]+)$/, (usd) => `um estilo vetorial custa ${br(usd)}`],
  [/^each input picture adds (\$[\d.]+)$/, (usd) => `cada imagem de entrada soma ${br(usd)}`],
  [
    /^each input picture after the first adds (\$[\d.]+)$/,
    (usd) => `cada imagem de entrada depois da primeira soma ${br(usd)}`,
  ],
]

/** $0.0092 is US$ 0,0092 in Portuguese. */
const br = (usd: string): string => usd.replaceAll('$', 'US$$\u00a0').replaceAll('.', ',')

export function translate(
  english: string,
  locale: Locale,
): { readonly text: string; readonly lang: Locale } {
  if (locale === 'en') return { text: english, lang: 'en' }

  const known = PORTUGUESE[english]
  if (known !== undefined) return { text: known, lang: 'pt-BR' }

  for (const [pattern, write] of PATTERNS) {
    const match = pattern.exec(english)
    if (match) return { text: write(...match.slice(1)), lang: 'pt-BR' }
  }
  return { text: english, lang: 'en' }
}
