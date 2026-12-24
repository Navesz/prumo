#!/usr/bin/env node
// Opens the built site the way GitHub Pages serves it, and uses it.
//
//   node scripts/check-site.mjs                  after scripts/build-site.mjs
//   node scripts/check-site.mjs --photos <dir>   and keeps a picture of each page
//
// The files are served under /prumo/ and nowhere else, so an address that forgets where
// the site lives is a 404 here too. The browser is the Chrome of the machine, without a
// window: it is on the CI runners, and CHROME says where it is anywhere else.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const { values: options } = parseArgs({ options: { photos: { type: 'string' } } })
const site = fileURLToPath(new URL('../dist/site', import.meta.url))
if (options.photos) mkdirSync(options.photos, { recursive: true })

// --- the server ------------------------------------------------------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  const missing = () => {
    response.writeHead(404, { 'content-type': TYPES['.html'] })
    response.end(pathname.startsWith('/prumo/') ? readFileSync(join(site, '404.html')) : '')
  }
  if (!pathname.startsWith('/prumo/')) return missing()
  try {
    let file = join(site, normalize(decodeURIComponent(pathname.slice('/prumo/'.length))))
    if (statSync(file).isDirectory()) file = join(file, 'index.html')
    const body = readFileSync(file)
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' })
    response.end(body)
  } catch {
    missing()
  }
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
const home = `http://127.0.0.1:${server.address().port}/prumo/`

// --- the browser ------------------------------------------------------------------------

const chrome = spawn(
  process.env.CHROME ?? 'google-chrome',
  [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-sandbox',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'prumo-site-'))}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
)
const stop = (code) => {
  chrome.kill()
  server.close()
  process.exit(code)
}
setTimeout(() => {
  process.stderr.write('Gave up after two minutes.\n')
  stop(1)
}, 120_000).unref()

const address = await new Promise((found, failed) => {
  let log = ''
  chrome.on('error', failed)
  chrome.stderr.on('data', (chunk) => {
    log += chunk
    const url = /ws:\/\/\S+/.exec(log)?.[0]
    if (url) found(url)
  })
})
const socket = new WebSocket(address)
await new Promise((open) => socket.addEventListener('open', open, { once: true }))

let calls = 0
const waiting = new Map()
let complaints = []
socket.addEventListener('message', ({ data }) => {
  const { id, method, params, result, error } = JSON.parse(data)
  if (id !== undefined) {
    const { done, failed } = waiting.get(id)
    return error ? failed(new Error(error.message)) : done(result)
  }
  if (method === 'Runtime.exceptionThrown') {
    const { exception, text } = params.exceptionDetails
    complaints.push(exception?.description ?? text)
  }
  if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
    complaints.push(params.args.map((a) => a.value ?? a.description).join(' '))
  }
  if (method === 'Log.entryAdded' && params.entry.level === 'error') {
    complaints.push(`${params.entry.text} ${params.entry.url ?? ''}`)
  }
})
const call = (method, params = {}, sessionId = undefined) =>
  new Promise((done, failed) => {
    waiting.set(++calls, { done, failed })
    socket.send(JSON.stringify({ id: calls, method, params, sessionId }))
  })

const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
const tab = (method, params) => call(method, params, sessionId)
for (const domain of ['Runtime', 'Log', 'Page', 'Network']) await tab(`${domain}.enable`)

/** Runs in the page. What it returns comes back as JSON. */
async function run(script) {
  const { result, exceptionDetails } = await tab('Runtime.evaluate', {
    expression: `(async () => { ${script} })()`,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description)
  return result.value
}

async function until(what, script) {
  for (let i = 0; i < 100; i += 1) {
    if (await run(`return Boolean(${script})`)) return
    await new Promise((next) => setTimeout(next, 50))
  }
  throw new Error(`waited five seconds for ${what}`)
}

const press = async (key, code = key, keyCode = 0, text = undefined) => {
  const event = { key, code, windowsVirtualKeyCode: keyCode, text }
  await tab('Input.dispatchKeyEvent', { type: 'keyDown', ...event })
  await tab('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
}

/** Loads an address cold, and waits for the controls to work. */
async function open(path, { width = 1440, height = 900 } = {}) {
  complaints = []
  await tab('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 700,
  })
  await tab('Page.navigate', { url: `${home}${path}` })
  await until(
    'the page to come alive',
    `document.readyState === 'complete' && location.href.startsWith(${JSON.stringify(home)}) &&
     document.fonts.status === 'loaded' &&
     Object.keys(document.querySelector('.page') ?? {}).some((k) => k.startsWith('__react'))`,
  )
}

// --- the checks ------------------------------------------------------------------------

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

const photo = async (name) => {
  if (!options.photos) return
  const { data } = await tab('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(options.photos, `${name}.png`), Buffer.from(data, 'base64'))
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
        await photo(`${path === '' ? 'table' : 'model'}-${width}-${lang}`)
      }
    }
  }
  await run(`localStorage.clear()`)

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
  await press('ArrowRight', 'ArrowRight', 39)
  await until('the next size', `location.search.includes('size=1536x1536')`)
  check('an arrow key moves to the next size', true)

  await run(`document.querySelector('.search input').focus()`)
  // Out of the search field, over the two menus and the headers, into the first row.
  let steps = 0
  while (steps < 15 && !(await run(`return document.activeElement.matches('.model-name')`))) {
    await press('Tab', 'Tab', 9)
    steps += 1
  }
  check('Tab reaches the first model', steps < 15, `${steps} presses`)
  check(
    'and it is visible that it did',
    await run(`return getComputedStyle(document.activeElement).outlineStyle !== 'none'`),
    'no outline',
  )
  await press('Enter', 'Enter', 13, '\r')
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
