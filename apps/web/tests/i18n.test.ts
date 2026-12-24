import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { takeSnapshot } from '../../server/src/collectors/snapshot.js'
import { recorded } from '../../server/tests/recorded-providers.js'
import { en } from '../src/i18n/en.js'
import { chooseLocale } from '../src/i18n/locale.js'
import { ptBR } from '../src/i18n/pt-BR.js'
import { translate } from '../src/i18n/server-text.js'

describe('the language of the page', () => {
  const choose = (preferred: string[], stored: string | null = null, search = '') =>
    chooseLocale({ preferred, stored, search })

  it('is the first one of the browser that exists here', () => {
    expect(choose(['pt-PT', 'en'])).toBe('pt-BR')
    expect(choose(['de', 'en-GB', 'pt'])).toBe('en')
    expect(choose(['de', 'PT-br'])).toBe('pt-BR')
  })

  it('is English when none of them does', () => {
    expect(choose(['de', 'ja'])).toBe('en')
    expect(choose([])).toBe('en')
    // Starts with "pt" and is not Portuguese.
    expect(choose(['ptx'])).toBe('en')
  })

  it('is what this person chose, and before that what the address says', () => {
    expect(choose(['pt-BR'], 'en')).toBe('en')
    expect(choose(['en'], 'en', '?lang=pt')).toBe('pt-BR')
    expect(choose(['en'], 'pt-BR', '?lang=klingon')).toBe('pt-BR')
  })
})

type Tree = { readonly [key: string]: unknown }

function leaves(tree: Tree, path = ''): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]): Array<[string, string]> => {
    const at = path === '' ? key : `${path}.${key}`
    if (typeof value === 'string') return [[at, value]]
    // Called with enough arguments for any of them, to see what it writes.
    if (typeof value === 'function') return [[at, String(value('2', '3', false, '4'))]]
    return leaves(value as Tree, at)
  })
}

describe('the two tables', () => {
  const english = new Map(leaves(en))
  const portuguese = new Map(leaves(ptBR))

  it('have the same places to fill in', () => {
    // The compiler checks the keys. It cannot see that `{low}` was left out of a sentence,
    // and then the page says "FLUX.1 [dev] costs at DeepInfra".
    const places = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([place]) => place).sort()
    for (const [key, text] of english) {
      expect(places(portuguese.get(key) ?? ''), key).toEqual(places(text))
    }
  })

  it('have no sentence forgotten in English', () => {
    const same = [...english].filter(([key, text]) => portuguese.get(key) === text)
    // "E-mail", the names of three models, and two units.
    expect(same.map(([key]) => key).sort()).toEqual([
      'app.email',
      'filters.searchPlaceholder',
      'formula.megapixels',
      'formula.tokens',
    ])
  })
})

describe('the sentences the collectors write', () => {
  it('are all translated', async () => {
    const { catalog } = await takeSnapshot(null, {
      fetchImpl: recorded,
      now: () => new Date('2026-12-24T12:00:00Z'),
    })
    const sentences = new Set(
      catalog.models.flatMap((m) => [m.unpriced?.detail, m.note]).filter((s) => s != null),
    )
    expect(sentences.size).toBeGreaterThan(20)
    const left = [...sentences].filter((s) => translate(s, 'pt-BR').lang === 'en')
    expect(left).toEqual([])
  })

  it('keep the numbers in them, written the way the reader writes them', () => {
    expect(translate('with a prompt it costs $0.03', 'pt-BR').text).toBe(
      'com um prompt custa US$\u00a00,03',
    )
  })

  it('stay in English, and say so, when nobody translated them', () => {
    expect(translate('something new', 'pt-BR')).toEqual({ text: 'something new', lang: 'en' })
  })
})

/**
 * Text that a person reads and that is written in a component instead of in the tables.
 *
 * It would be on the screen in one language only, and nothing would fail.
 */
export function textInMarkup(name: string, source: string): string[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const read = new Set(['aria-label', 'title', 'placeholder', 'alt'])
  const found: string[] = []
  const word = /\p{L}{2,}/u

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node) && word.test(node.text)) found.push(node.text.trim())
    if (ts.isJsxAttribute(node) && read.has(node.name.getText(file))) {
      const value = node.initializer
      if (value && ts.isStringLiteral(value) && word.test(value.text)) found.push(value.text)
    }
    // The name of a file or of a command is the same in every language.
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(file) === 'code') return
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('no sentence is written in a component', () => {
  it('finds one when it is there', () => {
    const page = `const a = <p title="Fechar">Nenhum modelo <code>npm run x</code> {m.ok}</p>`
    expect(textInMarkup('a.tsx', page)).toEqual(['Fechar', 'Nenhum modelo'])
  })

  it('finds none in this app', () => {
    const src = fileURLToPath(new URL('../src/', import.meta.url))
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.tsx'),
    )
    const found = files.flatMap((file) =>
      textInMarkup(file, readFileSync(join(src, file), 'utf8')).map(
        (text) => `${relative('.', file).replaceAll('\\', '/')}: ${text}`,
      ),
    )
    // Names, which nobody translates.
    expect(found.sort()).toEqual([
      'masthead.tsx: Prumo',
      'price-index/about.tsx: catalog.json',
      'price-index/about.tsx: history.json',
      'site/site.tsx: GitHub',
      'site/site.tsx: catalog.json',
    ])
  })
})
