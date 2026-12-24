import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

/**
 * Compiles the real index.css, because the failure this guards has no symptom.
 *
 * Without styles/shadcn-tailwind.css the build still passes and the page still
 * looks right: Tailwind has its own `data-active:`, which matches the attribute
 * with any value. The first component to render `data-active="false"` would be
 * painted as active, and nothing would say so.
 */
const entry = fileURLToPath(new URL('../src/index.css', import.meta.url))
const require = createRequire(entry)

async function compileIndexCss(classes: string[]): Promise<string> {
  const compiler = await compile(await readFile(entry, 'utf8'), {
    base: dirname(entry),
    loadStylesheet: async (id, base) => {
      if (id === 'tailwindcss') {
        const path = require.resolve('tailwindcss/index.css')
        return { path, base: dirname(path), content: await readFile(path, 'utf8') }
      }
      // Fonts and tw-animate-css define no data-* variant. An empty sheet keeps
      // the test about the files of this repository.
      if (!id.startsWith('.')) return { path: id, base, content: '' }
      const path = resolve(base, id)
      return { path, base: dirname(path), content: await readFile(path, 'utf8') }
    },
  })
  return compiler.build(classes)
}

describe('the data-* variants the components use', () => {
  it('does not paint data-active="false" as active', async () => {
    const css = await compileIndexCss(['data-active:underline'])

    expect(css).toContain(`[data-active]:not([data-active='false'])`)
    expect(css).toContain(`[data-state='active']`)
  })

  it('reads the orientation from the attribute the primitives write', async () => {
    const css = await compileIndexCss(['data-vertical:underline', 'data-horizontal:underline'])

    expect(css).toContain(`[data-orientation='vertical']`)
    expect(css).toContain(`[data-orientation='horizontal']`)
  })
})
