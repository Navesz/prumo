import type { api } from '@/api.js'
import { quantasVezes } from '@/preco.js'

/**
 * O agrupamento e a ordenação do índice, sem uma linha de JSX.
 *
 * Estava dentro de um componente de 846 linhas, o que significa que a regra que
 * decide se o produto pode afirmar "2,0× mais caro" só era exercível montando
 * React. Aqui é função pura: entra `Entry[]`, sai `Grupo[]`.
 */

export type Entry = Awaited<ReturnType<typeof api.catalog.index>>['entries'][number]

export interface Grupo {
  readonly chave: string
  readonly titulo: string
  readonly maker: string | null
  readonly ofertas: Entry[]
  readonly maisBarata: Entry | null
  readonly provedores: number
  /** Vale abrir: mais de uma oferta, em mais de um provedor. */
  readonly agrupado: boolean
  /**
   * Nenhuma oferta aqui faz uma imagem: é granulação, desfoque, mapa de
   * profundidade. Custam US$ 1 o milhar e, misturadas, seriam os dez jeitos mais
   * baratos de "gerar". Ficam atrás de um filtro.
   */
  readonly ferramenta: boolean
  /** Por que não há preço no ranking. Null quando há. */
  readonly motivo: Motivo | null
  /**
   * Dá para comparar DE VERDADE: dois provedores com preço em dia para a mesma
   * coisa.
   *
   * Não é o mesmo que `agrupado`, e a diferença separa uma promessa cumprida de
   * uma quebrada. Um modelo pode estar em dois provedores com só um publicando
   * preço — abrir a linha é útil, prometer comparação de preço ali não é.
   */
  readonly comparavel: boolean
  /**
   * Quanto o provedor mais caro cobra em cima do mais barato, cada um no MELHOR
   * preço que ele publica, na mesma tarefa e no mesmo modo.
   *
   * A mesma tarefa importa porque a rota de edição cobra também a imagem que
   * entra: comparar a edição de um com a geração do outro é achar uma diferença
   * que não existe.
   *
   * Antes era a razão entre a oferta mais barata e a mais cara do grupo, sem
   * olhar de quem eram — e o fal publica o mesmo modelo em várias rotas com
   * preços diferentes. A tela dizia "2,2× mais caro" comparando fal com fal,
   * numa coluna intitulada "provedores".
   */
  readonly fator: number
}

/** `vencido` é da tela, não da API: há um preço, e ele passou dos trinta dias. */
export type Motivo = NonNullable<Entry['noCostReason']> | 'vencido'

/** Entra no ranking: tem preço, e o preço está em dia. */
export function emDia(o: Entry): boolean {
  return o.costNanoUsd !== null && o.fresh
}

export function motivoDe(o: Entry): Motivo | null {
  if (emDia(o)) return null
  return o.noCostReason ?? 'vencido'
}

/** Preços em dia, do menor para o maior; depois os vencidos; por último os sem preço. */
function porPreco(a: Entry, b: Entry): number {
  const classe = (o: Entry) => (o.costNanoUsd === null ? 2 : o.fresh ? 0 : 1)
  return classe(a) - classe(b) || Number(a.costNanoUsd) - Number(b.costNanoUsd)
}

/**
 * O melhor preço de cada provedor, entre ofertas que fazem a mesma coisa.
 *
 * Um preço por provedor: duas rotas do mesmo fal não são duas opções de compra,
 * são a mesma loja com duas prateleiras. Devolve a primeira tarefa que mais de um
 * provedor vende, começando pela geração.
 */
function melhoresDaMesmaCoisa(ofertas: readonly Entry[]): number[] {
  const porCoisa = new Map<string, Map<string, number>>()

  for (const o of ofertas.filter(emDia).sort(porPreco)) {
    for (const tarefa of o.tasks) {
      const coisa = `${tarefa} ${o.assumes?.mode ?? ''}`
      const precos = porCoisa.get(coisa) ?? new Map<string, number>()
      if (!precos.has(o.provider)) precos.set(o.provider, Number(o.costNanoUsd))
      porCoisa.set(coisa, precos)
    }
  }

  const disputadas = [...porCoisa].filter(([, precos]) => precos.size > 1)
  const escolhida = disputadas.find(([coisa]) => coisa.startsWith('text-to-image')) ?? disputadas[0]
  return escolhida ? [...escolhida[1].values()] : []
}

export type Coluna = 'modelo' | 'preco' | 'fator'
export interface Ordem {
  readonly coluna: Coluna
  readonly desc: boolean
}

/** Sem pontuação: buscar "flux 2" precisa achar `FLUX-2-pro`. */
export function semPontuacao(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

export function agrupar(entries: readonly Entry[]): Grupo[] {
  const mapa = new Map<string, Entry[]>()

  for (const entry of entries) {
    // Identidade não reconhecida fica sozinha. Fingir um grupo aí seria juntar
    // modelos que ninguém provou serem o mesmo.
    const chave = entry.matchedBy === 'known-family' ? entry.modelKey : `solo:${entry.modelId}`
    const lista = mapa.get(chave)
    if (lista) lista.push(entry)
    else mapa.set(chave, [entry])
  }

  const grupos: Grupo[] = []

  for (const [chave, ofertas] of mapa) {
    const ordenadas = ofertas.slice().sort(porPreco)
    const primeira = ordenadas[0]
    const maisBarata = primeira && emDia(primeira) ? primeira : null

    const melhores = melhoresDaMesmaCoisa(ofertas)
    const comparavel = melhores.length > 1
    const provedores = new Set(ofertas.map((o) => o.provider)).size

    grupos.push({
      chave,
      titulo:
        primeira?.matchedBy === 'known-family'
          ? (primeira.modelLabel ?? '')
          : (primeira?.name ?? ''),
      maker: primeira?.maker ?? null,
      ofertas: ordenadas,
      maisBarata,
      ferramenta: ofertas.every((o) => o.tasks.every((t) => t === 'image-tool')),
      motivo: primeira ? motivoDe(primeira) : null,
      provedores,
      agrupado: ofertas.length > 1 && provedores > 1,
      comparavel,
      fator: comparavel ? quantasVezes(Math.min(...melhores), Math.max(...melhores)) : 1,
    })
  }

  return grupos
}

/**
 * Ordena, e o sem-preço vai SEMPRE para o fim.
 *
 * Um grupo sem preço não é "o mais barato" nem "o mais caro" — é ausência de
 * dado, e deixar a ausência liderar um ranking de preço é a tabela mentindo por
 * ordenação. Vale para as duas direções.
 */
export function ordenar(grupos: readonly Grupo[], ordem: Ordem): Grupo[] {
  const sinal = ordem.desc ? -1 : 1

  return grupos.slice().sort((a, b) => {
    if (ordem.coluna === 'modelo') return sinal * a.titulo.localeCompare(b.titulo, 'pt-BR')

    if (ordem.coluna === 'fator') {
      if (a.comparavel !== b.comparavel) return a.comparavel ? -1 : 1
      return sinal * (a.fator - b.fator)
    }

    if (a.maisBarata === null || b.maisBarata === null) {
      if (a.maisBarata === b.maisBarata) return a.titulo.localeCompare(b.titulo, 'pt-BR')
      return a.maisBarata === null ? 1 : -1
    }
    return sinal * (Number(a.maisBarata.costNanoUsd) - Number(b.maisBarata.costNanoUsd))
  })
}

/** Aplica os filtros na ordem em que eles se limitam. */
export function filtrar(
  grupos: readonly Grupo[],
  f: {
    provedor: string
    busca: string
    soComparaveis: boolean
    mostrarSemPreco: boolean
    mostrarFerramentas: boolean
  },
): Grupo[] {
  const agulha = semPontuacao(f.busca.trim())

  return grupos.filter((g) => {
    if (f.soComparaveis && !g.comparavel) return false
    if (g.ferramenta && !f.mostrarFerramentas) return false
    if (f.provedor !== '' && !g.ofertas.some((o) => o.provider === f.provedor)) return false

    if (agulha !== '') {
      const palheiro = `${g.titulo} ${g.maker ?? ''} ${g.ofertas.map((o) => o.name).join(' ')}`
      if (!semPontuacao(palheiro).includes(agulha)) return false
    }

    if (g.maisBarata === null) return f.mostrarSemPreco
    return true
  })
}
