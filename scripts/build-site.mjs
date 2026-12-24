#!/usr/bin/env node
// Builds the public price index into dist/site, ready for GitHub Pages.
//
//   node scripts/build-catalog.mjs      first: reads the providers into data/
//   node scripts/build-site.mjs         then: writes the site from it
//   node scripts/build-site.mjs --data <dir>
//
// Every page is a file with its numbers already in it: the table, and one page per model.
// They open with the script blocked, and a search engine reads the same thing a person
// does. The data goes out next to them, as catalog.json and history.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { build } from 'vite'
import { historyFromLines, toHistoryDocument } from '../packages/catalog/dist/index.js'

const { values: options } = parseArgs({
  options: { data: { type: 'string', default: 'data' } },
})

const root = fileURLToPath(new URL('..', import.meta.url))
const web = join(root, 'apps/web')
const out = join(root, 'dist/site')
const data = resolve(options.data)

const { homepage } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const origin = new URL(homepage).origin
const base = '/prumo/'

const catalog = JSON.parse(readFileSync(join(data, 'catalog.json'), 'utf8'))
const history = historyFromLines(readFileSync(join(data, 'history.jsonl'), 'utf8'))

const shared = {
  root: web,
  configFile: join(web, 'vite.config.ts'),
  mode: 'site',
  logLevel: 'warn',
}
await build(shared)
await build({
  ...shared,
  build: { ssr: 'src/site/prerender.tsx', outDir: join(root, 'dist/prerender'), emptyOutDir: true },
})
const { renderPages } = await import(pathToFileURL(join(root, 'dist/prerender/prerender.js')).href)

writeFileSync(join(out, 'catalog.json'), JSON.stringify(catalog))
writeFileSync(join(out, 'history.json'), JSON.stringify(toHistoryDocument(history)))

const template = readFileSync(join(out, 'site.html'), 'utf8')
const escape = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// The two typefaces of the first screen. Without this the browser finds them only after
// the stylesheet, and the numbers change width in front of the reader.
const fonts = readdirSync(join(out, 'assets')).filter((name) =>
  /^ibm-plex-(?:sans-latin-wght-normal|mono-latin-400-normal)-.*\.woff2$/.test(name),
)
const preload = [
  ...fonts.map(
    (name) =>
      `<link rel="preload" href="${base}assets/${name}" as="font" type="font/woff2" crossorigin />`,
  ),
  `<link rel="preload" href="${base}catalog.json" as="fetch" crossorigin />`,
]

/** Tells a dataset search what the file is, in the vocabulary of schema.org. */
const dataset = {
  '@context': 'https://schema.org',
  '@type': 'Dataset',
  name: 'Prumo price index of AI image models',
  description:
    'What each provider charges for one image in each AI image model, with the formula, the source page, the date and how it was read.',
  url: `${origin}${base}`,
  license: 'https://creativecommons.org/licenses/by/4.0/',
  dateModified: catalog.generatedAt,
  creator: { '@type': 'Organization', name: 'Prumo', url: `${origin}${base}` },
  isAccessibleForFree: true,
  distribution: [
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: `${origin}${base}catalog.json`,
    },
  ],
}

function head({ path, title, description }) {
  const url = `${origin}${base}${path}`
  return [
    `<meta name="description" content="${escape(description)}" />`,
    `<link rel="canonical" href="${escape(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Prumo" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    `<meta property="og:image" content="${origin}${base}social.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...preload,
    ...(path === ''
      ? [
          `<script type="application/ld+json">${JSON.stringify(dataset).replaceAll('<', '\\u003c')}</script>`,
        ]
      : []),
  ].join('\n    ')
}

const write = (file, page) => {
  const target = join(out, file)
  mkdirSync(dirname(target), { recursive: true })
  // Functions, because a price is a dollar sign and `$1` in a replacement is not text.
  writeFileSync(
    target,
    template
      .replace('<!--title-->', () => escape(page.title))
      .replace('<!--head-->', () => head(page))
      .replace('<!--page-->', () => page.html),
  )
}

const addresses = []
for (const page of renderPages(catalog, base)) {
  write(`${page.path}index.html`, page)
  addresses.push(`${origin}${base}${page.path}`)
}

// GitHub Pages answers an unknown address with this file. The script then finds no model
// there and says so, in the reader's language.
write('404.html', {
  path: '',
  title: 'Prumo',
  description: 'No page at this address.',
  html: '',
})

writeFileSync(
  join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses
    .map((url) => `<url><loc>${escape(url)}</loc></url>`)
    .join('\n')}\n</urlset>\n`,
)

process.stdout.write(`${addresses.length} pages in ${out}\n`)
