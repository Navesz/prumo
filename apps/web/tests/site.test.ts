import {
  historyFromLines,
  historyToLines,
  parseHistoryDocument,
  toDocument,
  toHistoryDocument,
  type Catalog,
} from '@prumo/catalog'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { takeSnapshot } from '../../server/src/collectors/snapshot.js'
import { recorded } from '../../server/tests/recorded-providers.js'
import { renderPages, type PageFile } from '../src/site/prerender.js'
import { Site } from '../src/site/site.js'

/**
 * The files of the public site, from the providers' recorded answers. What is checked is
 * what somebody gets with the script blocked, and what a search engine reads.
 */
describe('the public site as files', () => {
  let pages: Map<string, PageFile>
  let catalog: Catalog
  const text = (path: string) =>
    (pages.get(path)?.html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  beforeAll(async () => {
    ;({ catalog } = await takeSnapshot(null, {
      fetchImpl: recorded,
      now: () => new Date('2026-12-24T12:00:00Z'),
    }))
    const json: unknown = JSON.parse(JSON.stringify(toDocument(catalog)))
    pages = new Map([...renderPages(json, '/prumo/')].map((page) => [page.path, page]))
  })

  it('opens with an answer in numbers', () => {
    expect(text('')).toMatch(
      /FLUX\.\d[^$]* costs \$\s*[\d.]+ at (?:fal\.ai|DeepInfra) and \$\s*[\d.]+ at (?:fal\.ai|DeepInfra)/,
    )
  })

  it('has a page per model, with both prices, both formulas and both sources', () => {
    const dev = text('model/flux.1-schnell/')
    expect(dev).toContain('$0.0005 × 1 MP × 4 steps = $0.002 per image')
    expect(dev).toContain('fal-ai/flux/schnell')
    expect(dev).toContain('read on Dec 24, 2026')
    expect(pages.get('model/flux.1-schnell/')?.html).toContain(
      'href="https://deepinfra.com/black-forest-labs/FLUX-1-schnell"',
    )
  })

  it('gives each page its own title and description', () => {
    const page = pages.get('model/flux.1-schnell/')
    expect(page?.title).toBe('FLUX.1 [schnell]: price per image by provider')
    expect(page?.description).toContain('costs $0.002 at DeepInfra')
  })

  it('has a page for a model without a price too, with the reason', () => {
    const route = catalog.models.find((m) => m.unpriced?.reason === 'billed_by_time')
    expect(text(`model/${route?.provider}/${route?.endpoint}/`)).toContain('billed per second')
  })

  it('says when a provider is about to stop, in the table and on the page of the model', () => {
    // DeepInfra is the cheapest for this one, and turns it off in five weeks.
    expect(text('')).toContain('until Jan 31')
    expect(text('model/flux.1-schnell/')).toContain('DeepInfra stops serving this on Jan 31, 2027')
  })

  it('ranks nothing when nobody has read a price for thirty days', () => {
    // The workflow stopped and the page did not: the file is the same, the visitor is late.
    const render = (now: Date) =>
      renderToStaticMarkup(
        createElement(Site, {
          catalog,
          base: '/prumo/',
          path: '',
          search: '',
          locale: 'en',
          now,
        }),
      )
    const later = (days: number) => new Date(catalog.generatedAt.getTime() + days * 86_400_000)
    expect(render(later(30))).toContain('class="row')
    expect(render(later(31))).not.toContain('class="row')
    expect(render(later(31))).toContain('No price is less than 30 days old.')
    expect(render(later(31))).not.toContain('npm run')
  })

  it('stays under the address it is served at', () => {
    // On GitHub Pages the site is a folder of somebody else's domain.
    for (const [path, { html }] of pages) {
      const local = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1])
      expect(local.length, path).toBeGreaterThan(0)
      expect(
        local.filter((address) => !address?.startsWith('/prumo/')),
        path,
      ).toEqual([])
    }
  })

  it('links only to pages that exist', () => {
    const linked = [...(pages.get('')?.html ?? '').matchAll(/href="\/prumo\/(model\/[^"]*)"/g)]
    expect(linked.length).toBeGreaterThan(0)
    for (const [, path = ''] of linked) expect([...pages.keys()]).toContain(path)
  })
})

describe('the history the page reads', () => {
  it('is the lines of the data branch, grouped by route', async () => {
    const { changes } = await takeSnapshot(null, {
      fetchImpl: recorded,
      now: () => new Date('2026-12-24T12:00:00Z'),
    })
    const lines = historyFromLines(historyToLines(changes))
    const file = parseHistoryDocument(JSON.parse(JSON.stringify(toHistoryDocument(lines))))
    expect([...file.values()].flat()).toHaveLength(changes.length)
    expect(file.get('deepinfra:black-forest-labs/FLUX-1-dev')?.[0]?.price?.unitNano).toBe(
      9_000_000n,
    )
  })
})
