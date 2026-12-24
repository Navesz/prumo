#!/usr/bin/env node
// Opens the built site in a browser and uses it.
//
//   node scripts/check-site.mjs                  after scripts/build-site.mjs
//   node scripts/check-site.mjs --photos <dir>   and keeps a picture of each page
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { openSite, site } from './lib/site-in-a-browser.mjs'

const { values: options } = parseArgs({ options: { photos: { type: 'string' } } })
if (options.photos) mkdirSync(options.photos, { recursive: true })

const { tab, run, until, press, open, photo, complaints, stop } = await openSite()

let failures = 0
function check(what, passed, seen = '') {
  if (!passed) failures += 1
  process.stdout.write(`  ${passed ? 'ok  ' : 'FAIL'} ${what}${passed ? '' : `: ${seen}`}\n`)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const table = () =>
  run(`return [...document.querySelectorAll('.row')].map((row) => ({
    model: row.querySelector('.model-name').textContent,
    lowest: row.querySelector('.cell-lowest .amount')?.textContent ?? null,
    gap: row.querySelector('.cell-gap').textContent,
  }))`)

const keep = async (name) => {
  if (options.photos) writeFileSync(join(options.photos, `${name}.png`), await photo())
}

try {
  const catalog = JSON.parse(readFileSync(join(site, 'catalog.json'), 'utf8'))
  const { model } = catalog.models.find((m) => m.model !== null && m.usdPerImage !== null)

  process.stdout.write('every page, every width, both languages\n')
  for (const path of ['', `model/${model}/`]) {
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
      [1920, 1080],
    ]) {
      for (const lang of ['en', 'pt']) {
        await open(`${path}?lang=${lang}`, { width, height })
        const seen = await run(`return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          prices: [...document.querySelectorAll('.amount')].filter((a) => {
            const box = a.getBoundingClientRect()
            return box.top >= 0 && box.bottom <= innerHeight && box.width > 0
          }).length,
          lang: document.documentElement.lang,
        }`)
        const name = `${path === '' ? 'table' : 'model'} ${width} ${lang}`
        check(`${name}: no error, no failed request`, complaints.length === 0, complaints[0])
        check(`${name}: nothing sticks out`, seen.overflow <= 0, `${seen.overflow} px`)
        check(`${name}: a price on the first screen`, seen.prices > 0, 'none')
        check(`${name}: says its language`, seen.lang.startsWith(lang), seen.lang)
        await keep(`${path === '' ? 'table' : 'model'}-${width}-${lang}`)
      }
    }
  }
  await run(`localStorage.clear()`)
  const picture = readFileSync(join(site, 'social.png'))
  check('there is a picture for a link', picture.readUInt32BE(16) === 1200, 'another width')

  process.stdout.write('the size, from the control and from the address\n')
  await open('?lang=en')
  const small = await table()
  await run(`document.querySelectorAll('input[name=size]')[3].click()`)
  await until('the address to follow', `location.search.includes('size=2048x2048')`)
  const large = await table()
  check('another size puts the rows in another order', !same(small, large), 'the same table')
  const four = small
    .filter((row) => row.lowest !== null)
    .map((row) => [row, large.find((other) => other.model === row.model)])
    .filter(([, after]) => after?.lowest)
    .map(([before, after]) => Number(after.lowest.slice(1)) / Number(before.lowest.slice(1)))
  check(
    'some prices are four times as much',
    four.some((n) => n === 4),
    four.join(' '),
  )
  check(
    'and the flat ones are the same',
    four.some((n) => n === 1),
    four.join(' '),
  )
  await open(await run(`return location.search`))
  check('the same address gives the same table, loaded cold', same(await table(), large), 'another')

  process.stdout.write('with the keyboard\n')
  await open('')
  await run(`document.querySelector('input[name=size]:checked').focus()`)
  await press('ArrowRight', 39)
  await until('the next size', `location.search.includes('size=1536x1536')`)
  check('an arrow key moves to the next size', true)

  await run(`document.querySelector('.search input').focus()`)
  // Out of the search field, over the two menus and the headers, into the first row.
  let steps = 0
  while (steps < 15 && !(await run(`return document.activeElement.matches('.model-name')`))) {
    await press('Tab', 9)
    steps += 1
  }
  check('Tab reaches the first model', steps < 15, `${steps} presses`)
  check(
    'and it is visible that it did',
    await run(`return getComputedStyle(document.activeElement).outlineStyle !== 'none'`),
    'no outline',
  )
  await press('Enter', 13, '\r')
  await until('the row to open', `document.querySelector('.detail')`)
  const detail = await run(`return {
    expanded: document.activeElement.getAttribute('aria-expanded'),
    formula: document.querySelector('.detail .formula')?.textContent ?? '',
    source: document.querySelector('.detail .offer-source a')?.href ?? '',
    date: document.querySelector('.detail .offer-source')?.textContent ?? '',
  }`)
  check('Enter opens it, and says so', detail.expanded === 'true', detail.expanded)
  check('with the formula', /\$[\d.]+/.test(detail.formula), detail.formula)
  check('the page it came from', detail.source.startsWith('https://'), detail.source)
  check('and the day', /\w{3} \d{1,2}, \d{4}/.test(detail.date), detail.date)

  process.stdout.write('without motion, and at an address that is not there\n')
  await tab('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  await open('')
  const slowest = await run(`return Math.max(...[...document.querySelectorAll('.mark, .span, svg')]
    .map((el) => parseFloat(getComputedStyle(el).transitionDuration)))`)
  check('nothing moves when the system asks for that', slowest <= 0.001, `${slowest} s`)

  await open('model/no-such-model/')
  const lost = await run(`return document.querySelector('h1')?.textContent`)
  check('a model that does not exist is told apart', lost === 'No model at this address.', lost)
} catch (error) {
  failures += 1
  process.stderr.write(`${error.stack}\n`)
}

process.stdout.write(failures === 0 ? '\nThe site works.\n' : `\n${failures} failed.\n`)
stop(failures === 0 ? 0 : 1)
