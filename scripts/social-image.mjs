#!/usr/bin/env node
// The picture a chat or a social network shows next to a link to the index.
//
//   node scripts/social-image.mjs     after scripts/build-site.mjs
//
// It is a photograph of the page itself, larger and without the controls: the question,
// the answer and the widest gaps of the day. Drawn by hand it would be a second design to
// keep, with numbers that stop being true.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openSite, site } from './lib/site-in-a-browser.mjs'

const { run, open, photo, complaints, stop } = await openSite()

try {
  await open('?lang=en', { width: 1200, height: 630 })
  await run(`
    const style = document.createElement('style')
    style.textContent = \`
      html { font-size: 21px }
      .page { max-width: none; padding-inline: 2.5rem }
      .conditions, .filters, .masthead a[href]:not(.brand), .languages, .answer-quiet { display: none }
      .question { padding-block: 1.25rem 1rem }
      .question h1 { font-size: 2rem }
      .prices { --side: calc(var(--amount) + 4.75rem) }
      .prices { --columns: 10.5rem var(--side) 1fr var(--side) 3.5rem }
      .row:nth-child(n + 6) { visibility: hidden }
      .cell-toggle { display: none !important }
      .tick:not(.tick-major) { display: none }
    \`
    document.head.append(style)
    // Two frames: one to lay it out, one to paint it.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  `)
  const rows = await run(`return document.querySelectorAll('.row').length`)
  if (rows === 0) throw new Error('There is no row to photograph.')
  if (complaints.length > 0) throw new Error(complaints[0])

  writeFileSync(join(site, 'social.png'), await photo())
  process.stdout.write(`${join(site, 'social.png')}\n`)
  stop(0)
} catch (error) {
  process.stderr.write(`${error.stack}\n`)
  stop(1)
}
