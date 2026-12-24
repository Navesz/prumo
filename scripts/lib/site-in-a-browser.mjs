// The built site, served the way GitHub Pages serves it, open in a Chrome with no window.
//
// The files are under /prumo/ and nowhere else, so an address that forgets where the site
// lives is a 404 here too. Chrome is the one of the machine: the CI runners have it, and
// CHROME says where it is anywhere else. It is driven through its own debugging port,
// which Node speaks without a package.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

export const site = fileURLToPath(new URL('../../dist/site', import.meta.url))

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

async function serve() {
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
  return server
}

/** Starts both. `stop(code)` ends both, and the process. */
export async function openSite() {
  const server = await serve()
  const home = `http://127.0.0.1:${server.address().port}/prumo/`

  const chrome = spawn(
    process.env.CHROME ?? 'google-chrome',
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-sandbox',
      '--hide-scrollbars',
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
  /** What the browser complained about since the last page was opened. */
  const complaints = []
  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (id !== undefined) {
      const { done, failed } = waiting.get(id)
      waiting.delete(id)
      return error ? failed(new Error(error.message)) : done(result)
    }
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails
      complaints.push(exception?.description ?? text)
    }
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      complaints.push(params.args.map((a) => a.value ?? a.description).join(' '))
    }
    // A request that failed ends up here too.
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

  async function press(key, keyCode, text = undefined) {
    const event = { key, code: key, windowsVirtualKeyCode: keyCode, text }
    await tab('Input.dispatchKeyEvent', { type: 'keyDown', ...event })
    await tab('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
  }

  /** Loads an address cold, and waits for the controls to work. */
  async function open(path, { width = 1440, height = 900 } = {}) {
    complaints.length = 0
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
       !document.documentElement.classList.contains('is-waiting') &&
       Object.keys(document.querySelector('.page') ?? {}).some((k) => k.startsWith('__react'))`,
    )
  }

  async function photo() {
    const { data } = await tab('Page.captureScreenshot', { format: 'png' })
    return Buffer.from(data, 'base64')
  }

  return { tab, run, until, press, open, photo, complaints, stop }
}
