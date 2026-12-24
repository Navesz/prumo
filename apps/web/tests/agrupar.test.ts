import { describe, expect, it } from 'vitest'
import { agrupar, filtrar, ordenar, type Entry } from '../src/features/precos/agrupar.js'
import { contarMotivos, suposicoes } from '../src/features/precos/motivos.js'

/**
 * As regras que decidem o que a tela pode afirmar.
 *
 * "O mais caro custa 2,8×" é a frase mais forte do produto. Estes testes dizem quando
 * ela pode aparecer.
 */

function oferta(provider: string, endpoint: string, mais: Partial<Entry> = {}): Entry {
  return {
    modelId: `${provider}:${endpoint}`,
    modelKey: 'flux.2-pro',
    modelLabel: 'FLUX.2 [pro]',
    maker: 'Black Forest Labs',
    matchedBy: 'known-family',
    provider,
    providerName: provider,
    name: endpoint,
    family: null,
    tasks: ['text-to-image'],
    watermark: 'unknown',
    costNanoUsd: '30000000',
    explanation: '',
    basis: 'per_image',
    source: 'https://example.com',
    collectedAt: '2026-12-24T12:00:00.000Z',
    method: 'api',
    fresh: true,
    note: null,
    noCostReason: null,
    assumes: { steps: null, mode: null, inputImage: false },
    ...mais,
  }
}

const unico = (...ofertas: Entry[]) => {
  const grupos = agrupar(ofertas)
  expect(grupos).toHaveLength(1)
  return grupos[0]!
}

describe('o preço velho não compete', () => {
  it('não é o mais barato, nem entra na diferença', () => {
    // A linha dizia "acima de 30 dias, fora do ranking" e continuava em primeiro.
    const g = unico(
      oferta('fal', 'velho', { costNanoUsd: '1000000', fresh: false }),
      oferta('deepinfra', 'novo', { costNanoUsd: '9000000' }),
    )
    expect(g.maisBarata?.name).toBe('novo')
    expect(g.comparavel).toBe(false)
    expect(g.fator).toBe(1)
    expect(g.ofertas.map((o) => o.name)).toEqual(['novo', 'velho'])
  })

  it('sozinho, deixa o grupo sem preço e diz por quê', () => {
    const g = unico(oferta('fal', 'velho', { fresh: false }))
    expect(g.maisBarata).toBeNull()
    expect(g.motivo).toBe('vencido')
  })
})

describe('quando a tela pode dizer "custa N×"', () => {
  it('compara o melhor preço de cada provedor', () => {
    const g = unico(
      oferta('fal', 'a', { costNanoUsd: '5000000' }),
      oferta('fal', 'b', { costNanoUsd: '90000000' }),
      oferta('deepinfra', 'c', { costNanoUsd: '14000000' }),
    )
    expect(g.comparavel).toBe(true)
    expect(g.fator).toBeCloseTo(2.8)
  })

  it('não compara a edição de um com a geração do outro', () => {
    // A edição cobra também a imagem que entra. A diferença não é entre provedores.
    const g = unico(
      oferta('fal', 'edit', { costNanoUsd: '45000000', tasks: ['image-to-image'] }),
      oferta('deepinfra', 'gera', { costNanoUsd: '30000000' }),
    )
    expect(g.provedores).toBe(2)
    expect(g.comparavel).toBe(false)
  })

  it('não compara o modo rápido de um com o preço cheio do outro', () => {
    const g = unico(
      oferta('fal', 'turbo', { assumes: { steps: null, mode: 'TURBO', inputImage: false } }),
      oferta('deepinfra', 'cheio', { costNanoUsd: '60000000' }),
    )
    expect(g.comparavel).toBe(false)
  })

  it('não junta modelos que ninguém reconheceu', () => {
    const solto = { matchedBy: 'unresolved', modelKey: 'unresolved:wan' } as const
    expect(agrupar([oferta('fal', 'wan/a', solto), oferta('fal', 'wan/b', solto)])).toHaveLength(2)
  })
})

describe('o que fica de fora da primeira vista', () => {
  const grupos = agrupar([
    oferta('fal', 'gera'),
    oferta('fal', 'granulacao', {
      matchedBy: 'unresolved',
      tasks: ['image-tool'],
      costNanoUsd: '1000000',
    }),
    oferta('fal', 'por-token', {
      matchedBy: 'unresolved',
      costNanoUsd: null,
      assumes: null,
      fresh: false,
      noCostReason: 'billed_per_token',
    }),
  ])
  const filtro = {
    provedor: '',
    busca: '',
    soComparaveis: false,
    mostrarSemPreco: false,
    mostrarFerramentas: false,
  }
  const nomes = (mais: Partial<typeof filtro>) =>
    ordenar(filtrar(grupos, { ...filtro, ...mais }), { coluna: 'preco', desc: false }).map(
      (g) => g.ofertas[0]?.name,
    )

  it('não deixa um filtro de granulação ser a imagem mais barata', () => {
    expect(nomes({})).toEqual(['gera'])
    expect(nomes({ mostrarFerramentas: true })).toEqual(['granulacao', 'gera'])
  })

  it('mostra o modelo sem preço por último, com o motivo', () => {
    expect(nomes({ mostrarSemPreco: true })).toEqual(['gera', 'por-token'])
    expect(contarMotivos(grupos.map((g) => g.motivo))).toEqual([['billed_per_token', 1]])
  })
})

describe('o que o número supõe', () => {
  it('escreve passos, modo e imagem de entrada, e nada quando não há', () => {
    const com = (assumes: Entry['assumes']) => suposicoes(oferta('fal', 'x', { assumes }))
    expect(com({ steps: 4, mode: null, inputImage: false })).toEqual(['4 passos'])
    expect(com({ steps: 1, mode: 'TURBO', inputImage: true })).toEqual([
      '1 passo',
      'modo TURBO',
      'com 1 imagem de entrada',
    ])
    expect(com({ steps: null, mode: null, inputImage: false })).toEqual([])
    expect(com(null)).toEqual([])
  })
})
